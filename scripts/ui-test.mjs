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
    await frame.getByRole('button', { name: 'web', exact: true }).click();
    await frame.getByRole('button', { name: 'Initial web', exact: true }).waitFor();
    assert.equal(await frame.getByLabel('Commit message', { exact: true }).inputValue(), '');
    await frame.getByRole('button', { name: 'api', exact: true }).click();
    await frame.getByRole('button', { name: 'Merge session authentication', exact: true }).click();
    const details = frame.getByRole('complementary', { name: 'Commit details' });
    await details.getByText('Commits brought by this merge', { exact: true }).waitFor();
    await details.getByText('Add session validation', { exact: true }).waitFor();
    assert.equal(await frame.getByLabel('Commit message', { exact: true }).inputValue(), 'worktree draft');
    await fs.writeFile(path.join(gate, 'reviewed'), '');
    await waitFor(() => fs.stat(path.join(gate, 'tabs-ok')));
    await details.getByLabel('Compare with parent').selectOption({ index: 1 });
    await details.getByRole('button', { name: /src\/service.ts/ }).click();
    await fs.writeFile(path.join(gate, 'historical'), '');
    await waitFor(() => fs.stat(path.join(gate, 'historical-ok')));
    await frame.getByRole('button', { name: 'readme.txt', exact: true }).click();
    await fs.writeFile(path.join(gate, 'working'), '');
    await waitFor(() => fs.stat(path.join(gate, 'working-ok')));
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
    host: 'local@linux',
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
    draft: '',
    jobs: [],
  };
  const js = await fs.readFile('dist/webview.js'),
    css = await fs.readFile('dist/webview.css'),
    font = await fs.readFile('dist/codicon.ttf');
  const server = createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    if (pathname === '/app.js') {
      res.writeHead(200, { 'content-type': 'text/javascript' });
      res.end(js);
    } else if (pathname === '/codicon.ttf') {
      res.writeHead(200, { 'content-type': 'font/ttf' });
      res.end(font);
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
          authorTime: '2026-01-01T10:00:00Z',
          time: '2026-01-01T10:00:00Z',
          refs: [],
          subject: 'Change ' + i,
        }));
        let delayDetail = false,
          held;
        window.qaDelayDetail = () => {
          delayDetail = true;
        };
        window.qaReleaseDetail = () => {
          if (held) reply(held);
        };
        let pendingGeneration;
        window.qaReleaseGeneration = () => {
          if (pendingGeneration) reply(pendingGeneration);
        };
        window.qaStaged = (staged) => {
          model.repos.find((r) => r.id === model.repo).counts[0] = staged ? 1 : 0;
          reply({ ...model, revision: ++model.revision });
        };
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
            if (m.type === 'draft') {
              drafts[m.repo] = m.text;
              model.draft = m.text;
            }
            const response = {
              type: m.type,
              requestId: m.id,
              repo: m.repo,
              snapshot: m.snapshot,
              generation: m.generation,
            };
            if (m.type === 'repoInfo') {
              reply({
                ...response,
                info: {
                  owner: 'Fixture Org',
                  ownerType: 'Organization',
                  source: 'github',
                  start: '2022-06-07T12:00:00Z',
                  end: '2026-12-01T12:00:00Z',
                },
              });
              return;
            }
            if (m.type === 'branches') {
              reply({
                ...response,
                branches: ['main', 'feat/sidebar'].map((name) => ({
                  ref: 'refs/heads/' + name,
                  name,
                  remote: false,
                })),
              });
              return;
            }
            if (m.type === 'generateMessage') {
              pendingGeneration = { ...response, text: 'Update staged API paths', local: false };
              return;
            }
            if (m.type === 'commitDetail') {
              const row = rows.find((c) => c.oid === m.ref);
              const detail = {
                ...row,
                message: 'Detail ' + row.subject,
                email: 'dev@example.invalid',
                committer: 'Fixture',
                committerEmail: 'dev@example.invalid',
                branches: [],
                refs: [],
                files: [],
                parents: [],
                boundary: false,
              };
              const response = {
                type: 'commitDetail',
                requestId: m.id,
                repo: m.repo,
                snapshot: m.snapshot,
                generation: m.generation,
                detail,
              };
              if (delayDetail) {
                held = response;
                delayDetail = false;
              } else reply(response);
              return;
            }
            if (m.type === 'history') {
              reply({
                type: 'history',
                requestId: m.id,
                repo: m.repo,
                snapshot: m.snapshot,
                generation: m.generation,
                offset: m.offset,
                rows: m.offset
                  ? []
                  : m.query.message
                    ? rows.filter((r) => r.subject.includes(m.query.message))
                    : rows,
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
    await page.getByRole('button', { name: 'Search repositories' }).click();
    await page.getByRole('searchbox').fill('web-client');
    assert.equal(await page.locator('.repo-row').count(), 1);
    await page.getByRole('button', { name: 'Search repositories' }).click();
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    const draft = page.getByLabel('Commit message', { exact: true });
    const details = page.getByRole('region', { name: 'Repository details' });
    await details.getByText('Organization', { exact: true }).waitFor();
    assert.deepEqual(await details.locator('time').evaluateAll((dates) => dates.map((d) => d.dateTime)), [
      '2022-06-07T12:00:00Z',
      '2026-12-01T12:00:00Z',
    ]);
    const repoButton = page.getByRole('button', { name: 'control-plane', exact: true });
    await repoButton.click();
    await details.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Switch branch · main' }).press('ArrowDown');
    const branch = page.getByRole('menuitemradio', { name: 'main', exact: true });
    await branch.waitFor();
    await branch.press('ArrowDown');
    await page.getByRole('menuitemradio', { name: 'feat/sidebar' }).press('Escape');
    const generate = page.getByRole('button', { name: 'Generate commit message' });
    assert.ok(await generate.isDisabled());
    await page.evaluate(() => window.qaStaged(true));
    await generate.click();
    await draft.fill('keep my edit');
    await page.evaluate(() => window.qaReleaseGeneration());
    assert.equal(await draft.inputValue(), 'keep my edit');
    await generate.click();
    await page.evaluate(() => window.qaReleaseGeneration());
    await page.waitForFunction(
      () => document.querySelector('.composer textarea').value === 'Update staged API paths',
    );
    await page.evaluate(() => window.qaStaged(false));
    await draft.fill('worktree draft');
    const clearCommittedDraft = (previous) =>
      page.evaluate(
        (data) => {
          window.dispatchEvent(new MessageEvent('message', { data }));
        },
        { type: 'draftCleared', repo, previous },
      );
    await clearCommittedDraft('older message');
    assert.equal(await draft.inputValue(), 'worktree draft');
    await clearCommittedDraft('worktree draft');
    await page.waitForFunction(() => document.querySelector('.composer textarea').value === '');
    await draft.fill('worktree draft');
    await page.getByRole('button', { name: 'Change 0', exact: true }).focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Change 1');
    await page.evaluate(() => window.qaDelayDetail());
    await page.getByRole('button', { name: 'Change 0', exact: true }).click();
    await page.getByRole('button', { name: 'Change 1', exact: true }).click();
    await page.getByText('Detail Change 1', { exact: true }).waitFor();
    await page.evaluate(() => window.qaReleaseDetail());
    assert.equal(await page.locator('.inspector header strong').innerText(), 'Detail Change 1');
    await page.locator('.inspector').getByRole('button', { name: 'Close' }).click();
    assert.ok((await page.locator('.commit-row').count()) < 48);
    await page.getByRole('button', { name: 'Filter history' }).click();
    await page.getByLabel('Message', { exact: true }).fill('Change 195');
    await page.getByRole('button', { name: 'Apply filters' }).click();
    await page.locator('.graph-list').getByRole('button', { name: 'Change 195', exact: true }).waitFor();
    assert.equal(await page.locator('.commit-row').count(), 1);
    await page.locator('.graph-list').getByRole('button', { name: 'Change 195', exact: true }).focus();
    assert.equal(await page.getByLabel('Commit message', { exact: true }).inputValue(), 'worktree draft');
    const timings = await page.evaluate(async () => {
      const waits = [],
        switches = [];
      const frame = () => new Promise((r) => requestAnimationFrame(r));
      for (let i = 0; i < 40; i++) {
        const start = performance.now();
        document.querySelectorAll('.repo-row')[(i + 1) % 10].click();
        await frame();
        await frame();
        switches.push(performance.now() - start);
        const next = performance.now();
        document.querySelector('.repos h2 button').click();
        await frame();
        await frame();
        waits.push(performance.now() - next);
      }
      const p95 = (xs) => xs.sort((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1];
      return { interactionP95Ms: p95(waits), switchP95Ms: p95(switches) };
    });
    console.log('BROWSER_TIMING ' + JSON.stringify(timings));
    assert.ok(timings.interactionP95Ms < 100 && timings.switchP95Ms < 300);
    await page.evaluate(() => window.qaLanguage('tr', 'vscode-high-contrast-light'));
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    for (const width of [320, 375, 760, 1000]) {
      await page.setViewportSize({ width, height: 740 });
      await page.getByLabel('Commit mesajı', { exact: true }).waitFor();
      const bounds = await page.locator('.pane').evaluateAll((els) =>
        els.map((el) => {
          const { x, y } = el.getBoundingClientRect();
          return { x, y };
        }),
      );
      assert.equal(bounds.length, 3);
      if (width < 760) assert.ok(bounds[0].y < bounds[1].y && bounds[1].y < bounds[2].y);
      else assert.ok(bounds[0].x < bounds[1].x && bounds[1].x < bounds[2].x);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.locator('.file-link').first().focus();
    await page.keyboard.press('Shift+F10');
    await page.getByRole('menuitem', { name: 'Blok veya satır hazırla' }).waitFor();
    await page.keyboard.press('Escape');
    await capture(page, 'layout-tr');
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
