import { chromium } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
const screenshots = process.env.GO_QA_DIR || path.join(os.tmpdir(), 'git-orchestrator-ui');
async function capture(page, name) {
  await fs.mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: path.join(screenshots, name + '.png') });
}
async function waitFor(fn, ms = 30000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const result = await fn().catch(() => undefined);
    if (result) return result;
    await delay(120);
  }
  throw Error('UI timeout');
}
export async function runInstalledUI(options, sandbox, runTests) {
  const gate = path.join(sandbox, 'ui');
  await fs.mkdir(gate);
  const portFile = path.join(sandbox, 'profile', 'DevToolsActivePort');
  const launched = runTests({
    ...options,
    launchArgs: ['--remote-debugging-port=0', ...options.launchArgs],
    extensionTestsEnv: { ...options.extensionTestsEnv, GO_UI_GATE: gate },
  });
  // Observe failures promptly while driving the workbench.
  launched.catch(() => {});
  let browser;
  try {
    await waitFor(() => fs.stat(path.join(gate, 'ready')), 50000);
    const port = (await fs.readFile(portFile, 'utf8')).split('\n')[0];
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
    await fs.writeFile(path.join(gate, 'connected'), '');
    const frame = await waitFor(async () => {
      for (const p of browser.contexts()[0].pages())
        for (const f of p.frames())
          if (
            (await f
              .locator('main h1')
              .textContent({ timeout: 60 })
              .catch(() => null)) === 'Git Orchestrator'
          )
            return f;
    });
    const page = frame.page();
    await frame.getByRole('button', { name: 'api', exact: true }).click();
    await frame.getByRole('heading', { name: 'Changes', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'readme.txt', exact: true }).waitFor();
    await frame.getByLabel('Commit message', { exact: true }).fill('worktree draft');
    await frame.getByRole('button', { name: 'History', exact: true }).click();
    await frame.getByRole('button', { name: 'Initial api', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Changes', exact: true }).click();
    assert.equal(await frame.getByLabel('Commit message', { exact: true }).inputValue(), 'worktree draft');
    await capture(page, 'installed-changes');
    console.log('INSTALLED_WEBVIEW_OK');
  } finally {
    await fs.writeFile(path.join(gate, 'done'), '');
    await launched;
  }
}
async function standalone() {
  const repo = 'a'.repeat(64),
    snapshot = 'b'.repeat(64),
    second = 'c'.repeat(64),
    file = 'd'.repeat(64);
  const repos = Array.from({ length: 10 }, (_, i) => ({
    id: i === 0 ? repo : i === 1 ? second : String(i).repeat(64),
    name: i === 0 ? 'control-plane' : i === 1 ? 'web-client' : 'library-' + i,
    path: '/workspace/' + (i === 0 ? 'control-plane' : i === 1 ? 'web-client' : 'library-' + i),
    host: 'linux',
    kind: 'repository',
    branch: 'main',
    head: 'e'.repeat(40),
    count: i ? 0 : 1,
    counts: i ? [0, 0, 0, 0] : [0, 1, 0, 0],
    op: 'none',
    at: 1700000000000,
    upstream: 'origin/main',
    ahead: 1,
    behind: 0,
    fetchAt: 1700000000000,
    pin: i === 0,
  }));
  const base = {
    session: 'original-host',
    revision: 1,
    type: 'state',
    trusted: true,
    language: 'en',
    repo,
    snapshot,
    generation: 1,
    repos,
    files: [{ id: file, label: 'src/app.ts', xy: '.M', sub: 'N...', unstaged: true }],
    total: 1,
    refs: [],
    refTotal: 0,
    draft: '',
    jobs: [],
  };
  const js = await fs.readFile('dist/webview.js'),
    css = await fs.readFile('dist/webview.css');
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/app.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(js);
    } else if (pathname === '/style.css') {
      res.writeHead(200, { 'content-type': 'text/css' });
      res.end(css);
    } else {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(
        '<!doctype html><html><head><title>Git Orchestrator</title><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>',
      );
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const options = { headless: true };
  if (process.env.GO_CHROME_BIN) options.executablePath = process.env.GO_CHROME_BIN;
  else if (process.platform === 'linux' && (await fs.stat('/usr/bin/google-chrome').catch(() => false)))
    options.channel = 'chrome';
  let browser;
  try {
    browser = await chromium.launch(options);
    const page = await browser.newPage({ viewport: { width: 1152, height: 800 } }),
      errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (['error', 'warning'].includes(m.type())) errors.push(m.text());
    });
    await page.addInitScript(
      ({ base }) => {
        let model = structuredClone(base),
          state = {},
          drafts = {};
        const reply = (m) => queueMicrotask(() => dispatchEvent(new MessageEvent('message', { data: m })));
        const rows = Array.from({ length: 200 }, (_, i) => ({
          oid: i.toString(16).padStart(40, '0'),
          parents: [(i + 1).toString(16).padStart(40, '0')],
          author: 'Fixture',
          time: '2026-01-01T10:00:00Z',
          refs: [],
          subject: 'Change ' + i,
        }));
        window.acquireVsCodeApi = () => ({
          getState: () => state,
          setState: (x) => {
            state = x;
          },
          postMessage: (m) => {
            if (m.type === 'select') {
              model.repo = m.repo;
              model.draft = drafts[m.repo] ?? '';
            }
            if (m.type === 'draft') drafts[model.repo] = m.text;
            if (m.type === 'history') {
              reply({
                type: 'history',
                requestId: m.id,
                repo: m.repo,
                snapshot: m.snapshot,
                generation: m.generation,
                offset: m.offset,
                rows: m.query.message ? rows.filter((r) => r.subject.includes(m.query.message)) : rows,
              });
              return;
            }
            if (m.type !== 'draft') reply({ ...model, revision: ++model.revision });
          },
        });
        window.qaLanguage = (language, theme) => {
          model.language = language;
          document.body.className = theme;
          reply({ ...model, revision: ++model.revision });
        };
        window.qaRestartHost = () => {
          model.session = 'restarted-host';
          model.revision = 0;
          model.language = 'en';
          reply({ ...model });
        };
      },
      { base },
    );
    const url = 'http://127.0.0.1:' + server.address().port;
    await page.goto(url);
    assert.equal(await page.title(), 'Git Orchestrator');
    assert.equal(new URL(page.url()).origin, url);
    await page.getByRole('heading', { name: 'Repositories', exact: true }).waitFor();
    await page.getByRole('searchbox').fill('web-client');
    assert.equal(await page.locator('article').count(), 1);
    await page.getByRole('searchbox').fill('');
    await capture(page, 'repositories');
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    await page.getByRole('heading', { name: 'Changes', exact: true }).waitFor();
    await page.getByLabel('Commit message', { exact: true }).fill('worktree draft');
    await page.getByRole('button', { name: 'History', exact: true }).focus();
    await page.keyboard.press('Enter');
    await page.getByRole('button', { name: 'Change 0', exact: true }).waitFor();
    assert.ok((await page.locator('.commit').count()) <= 20);
    await page.getByLabel('Message', { exact: true }).fill('Change 195');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await page.getByRole('button', { name: 'Change 195', exact: true }).waitFor();
    assert.equal(await page.locator('.commit').count(), 1);
    await page.getByRole('button', { name: 'Repositories', exact: true }).click();
    const timings = await page.evaluate(async () => {
      const delays = [],
        switches = [];
      const next = () => new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 40; i++) {
        const picker = document.querySelector('.section-title select'),
          start = performance.now();
        picker.selectedIndex = (i + 1) % 10;
        picker.dispatchEvent(new Event('change', { bubbles: true }));
        await next();
        await next();
        switches.push(performance.now() - start);
        const s = performance.now();
        document.querySelector('header button').click();
        await next();
        await next();
        delays.push(performance.now() - s);
      }
      const p95 = (xs) => xs.sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
      return { interactionP95Ms: p95(delays), switchP95Ms: p95(switches) };
    });
    console.log('BROWSER_TIMING ' + JSON.stringify(timings));
    assert.ok(timings.interactionP95Ms < 100 && timings.switchP95Ms < 300);
    await page.setViewportSize({ width: 375, height: 812 });
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await page.evaluate(() => window.qaLanguage('tr', 'vscode-high-contrast-light'));
    await page.getByRole('heading', { name: 'Depolar', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Değişiklikler', exact: true }).click();
    await page
      .getByLabel('Commit mesajı', { exact: true })
      .waitFor({ timeout: 4000 })
      .catch(async (e) => {
        console.log(await page.locator('main').ariaSnapshot());
        throw e;
      });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    const ax = await page.locator('main').ariaSnapshot();
    assert.match(ax, /Commit mesajı/);
    assert.match(ax, /Değişiklikler/);
    await capture(page, 'narrow-tr');
    await page.evaluate(() => window.qaRestartHost());
    await page.getByLabel('Commit message', { exact: true }).waitFor();
    assert.deepEqual(errors, []);
    console.log('WEBVIEW_RENDER_KEYBOARD_I18N_OK ' + screenshots);
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url)
  await standalone();
