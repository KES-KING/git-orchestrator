import { chromium } from 'playwright-core';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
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
    page.setDefaultTimeout(12000);
    await frame.getByRole('button', { name: 'api', exact: true }).click();
    const calendar = frame.getByRole('grid', { name: 'Daily commit activity' });
    await calendar.waitFor();
    const { stdout: dates } = await promisify(execFile)('git', ['log', '--format=%as', 'HEAD', '--'], {
      cwd: path.join(sandbox, 'workspace', 'api'),
      env: options.extensionTestsEnv,
    });
    const committedDays = dates.trim().split(/\s+/).sort();
    await frame
      .locator('.activity-calendar strong')
      .getByText(committedDays.length + ' commits', { exact: true })
      .waitFor();
    const last = committedDays.at(-1),
      lastOrdinal = Date.parse(last + 'T00:00:00Z') / 86400000;
    const lastCell = calendar.locator('[data-day="' + lastOrdinal + '"]');
    assert.equal(
      Number(await lastCell.getAttribute('data-count')),
      committedDays.filter((d) => d === last).length,
    );
    console.log('INSTALLED_COMMIT_CALENDAR_MATCHES_GIT');
    await lastCell.click();
    await waitFor(
      async () =>
        (await frame.locator('.commit-row').count()) === committedDays.filter((day) => day === last).length,
    );
    const clear = frame.getByRole('button', { name: /Clear filters/ });
    await clear.click();
    console.log('INSTALLED_DAY_FILTER_OK');
    await frame.getByRole('button', { name: /Incoming commits · origin\/main/ }).click();
    await frame.getByRole('button', { name: 'Remote deployment note', exact: true }).waitFor();
    await frame.getByRole('button', { name: /Outgoing commits · origin\/main/ }).click();
    await frame.getByRole('button', { name: 'Update the service configuration', exact: true }).waitFor();
    assert.equal(await frame.locator('.commit-row').count(), 1);
    await clear.click();
    console.log('INSTALLED_TRACKING_RANGES_OK');
    await frame.getByRole('button', { name: 'Initial api', exact: true }).click({ button: 'right' });
    await frame.getByRole('menuitem', { name: 'Select for comparison' }).click();
    await frame
      .getByRole('button', { name: 'Update the service configuration', exact: true })
      .press('Shift+F10');
    await frame.getByRole('menuitem', { name: 'Compare with selected commit' }).click();
    const comparison = frame.getByRole('complementary', { name: 'Commit comparison' });
    await comparison.getByText('Initial api', { exact: true }).waitFor();
    await comparison.getByText('Update the service configuration', { exact: true }).waitFor();
    await comparison.getByText('src/config.ts', { exact: true }).waitFor();
    await comparison.getByRole('button', { name: 'Close' }).click();
    console.log('INSTALLED_TWO_COMMIT_COMPARISON_OK');
    const repoMenu = frame.getByRole('button', { name: 'Repository actions' });
    await repoMenu.click();
    await frame.getByRole('menuitem', { name: 'Save a branch task…' }).click();
    const widget = page.locator('.quick-input-widget:visible');
    const box = widget.locator('.monaco-inputbox input:visible').first();
    await box.fill('Session rollout');
    await box.press('Enter');
    for (const name of ['api', 'web']) {
      const row = widget.locator('.monaco-list-row').filter({ has: page.getByText(name, { exact: true }) });
      await row.locator('input[type="checkbox"],.monaco-checkbox').first().click();
    }
    await box.press('Enter');
    const branches = new Map([
      ['api', 'feature/session'],
      ['web', 'main'],
    ]);
    while (branches.size) {
      const repo = await waitFor(async () => {
        const prompt = await widget.innerText();
        return [...branches.keys()].find((name) => prompt.includes('Select the branch to track · ' + name));
      });
      const name = branches.get(repo);
      await box.fill(name);
      const choice = widget
        .locator('.monaco-list-row')
        .filter({ has: page.getByText(name, { exact: true }) });
      await choice.click();
      branches.delete(repo);
    }
    await frame.getByRole('button', { name: 'Session rollout' }).waitFor();
    const trackedApi = frame.locator('.task-member').filter({ hasText: 'feature/session' });
    await trackedApi.getByText('Branch is not checked out', { exact: false }).waitFor();
    await frame.locator('.task-member').getByText('main', { exact: true }).waitFor();
    await trackedApi.click();
    await frame.getByRole('button', { name: 'Add session validation', exact: true }).waitFor();
    assert.equal(
      (
        await promisify(execFile)('git', ['branch', '--show-current'], {
          cwd: path.join(sandbox, 'workspace', 'api'),
        })
      ).stdout.trim(),
      'main',
    );
    await capture(page, 'installed-branch-task');
    await frame.getByRole('button', { name: 'Session rollout' }).click();
    await widget.locator('.monaco-list-row').filter({ hasText: 'All repositories' }).click();
    await frame.locator('.task-heading').waitFor({ state: 'detached' });
    await clear.click();
    console.log('INSTALLED_DAY_SYNC_COMPARE_AND_BRANCH_TASK_OK');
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
  } catch (error) {
    console.error('INSTALLED_UI_FAILURE', error);
    await fs.writeFile(path.join(gate, 'failed'), String(error));
    const p = browser
      ?.contexts()[0]
      ?.pages()
      .find((page) => page.url().includes('workbench'));
    if (p) {
      console.error(
        'Quick input',
        await p
          .locator('.quick-input-widget:visible')
          .allTextContents()
          .catch(() => []),
      );
      await capture(p, 'installed-failure').catch(() => {});
    }
    throw error;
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
    behind: 2,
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
    historyId: repo,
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
        const oid = (index) => (index + 1).toString(16).padStart(8, '0').padEnd(40, '0');
        const rows = Array.from({ length: 200 }, (_, i) => ({
          oid: oid(i),
          parents: [oid(i + 1)],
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
        const fetches = new Map();
        window.qaFinishFetch = (repo) => reply({ type: 'done', requestId: fetches.get(repo) });
        let refreshRequest,
          refreshCount = 0,
          historyReads = 0,
          activityReads = 0;
        window.qaGraphReads = () => ({ refreshCount, historyReads, activityReads });
        window.qaFinishRefresh = (fail = false) => {
          if (!fail) holdActivity = true;
          reply({
            type: fail ? 'error' : 'graphRefreshed',
            requestId: refreshRequest.id,
            repo: refreshRequest.repo,
            ...(fail && { message: 'Fixture refresh error' }),
          });
        };
        const lastDay = Math.floor(Date.UTC(2026, 11, 3) / 86400000);
        let span = 365,
          holdActivity = false,
          delayedActivity,
          historyVersion = 0;
        window.qaCalendar = (length, hold = false) => {
          span = length;
          holdActivity = hold;
          model.historyId = (++historyVersion).toString(16).padStart(64, '0');
          reply({ ...model, revision: ++model.revision });
        };
        window.qaReleaseActivity = () => {
          holdActivity = false;
          if (delayedActivity) reply(delayedActivity);
        };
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
              model.historyId = m.repo;
              span = m.repo === base.repo ? 365 : 1;
              holdActivity = false;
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
            if (m.type === 'act' && m.action === 'fetch') {
              fetches.set(m.repo, m.id);
              return;
            }
            if (m.type === 'refreshGraph') {
              refreshCount++;
              refreshRequest = m;
              return;
            }
            if (m.type === 'activity') {
              activityReads++;
              const days = [];
              let total = 0;
              for (let i = 0; i < span; i++) {
                const n = i === span - 1 ? 9 : i === 0 ? 1 : (i * 13) % 17 < 8 ? 0 : ((i * 11) % 9) + 1;
                if (n) {
                  days.push([lastDay - span + 1 + i, n]);
                  total += n;
                }
              }
              const result = { ...response, historyId: m.historyId, activity: { days, total } };
              if (holdActivity) delayedActivity = result;
              else reply(result);
              return;
            }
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
            if (m.type === 'pullRequest') {
              reply({
                ...response,
                pull: {
                  state: 'open',
                  number: 42,
                  title: 'Payment workflow',
                  checks: [
                    { name: 'Linux integration', state: 'failed' },
                    { name: 'TypeScript', state: 'passed' },
                  ],
                },
              });
              return;
            }
            if (m.type === 'comparePair') {
              reply({
                ...response,
                comparison: {
                  from: m.parent,
                  to: m.ref,
                  added: 4,
                  deleted: 2,
                  files: [{ id: 'a'.repeat(64), label: 'src/payment.ts', added: 4, deleted: 2, status: 'M' }],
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
              historyReads++;
              reply({
                type: 'history',
                requestId: m.id,
                repo: m.repo,
                snapshot: m.snapshot,
                generation: m.generation,
                offset: m.offset,
                rows: m.offset
                  ? []
                  : m.query.direction
                    ? rows.slice(
                        m.query.direction === 'incoming' ? 2 : 0,
                        m.query.direction === 'incoming' ? 4 : 1,
                      )
                    : m.query.day
                      ? rows.slice(0, m.query.day === '2026-12-02' ? 0 : 3)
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
    const calendar = page.getByRole('grid', { name: 'Daily commit activity' }),
      figure = page.locator('figure.activity-calendar');
    await calendar.waitFor();
    const refresh = page.getByRole('button', { name: 'Refresh commit graph', exact: true });
    const refreshing = page.getByRole('button', { name: 'Refreshing commit graph…', exact: true });
    assert.ok(await refresh.evaluate((el) => el.nextElementSibling.matches('.branch-trigger')));
    const before = await page.evaluate(() => window.qaGraphReads());
    await refresh.press('Enter');
    await refreshing.waitFor();
    await refreshing.press('Enter');
    const animation = () =>
      refreshing.locator('.codicon').evaluate((el) => getComputedStyle(el).animationName);
    assert.equal(await animation(), 'action-spin');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await animation(), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => document.body.classList.add('vscode-reduce-motion'));
    assert.equal(await animation(), 'none');
    await page.evaluate(() => {
      document.body.classList.remove('vscode-reduce-motion');
      window.qaFinishRefresh();
    });
    await waitFor(
      async () => (await page.evaluate(() => window.qaGraphReads())).activityReads > before.activityReads,
    );
    assert.ok(await figure.isVisible());
    assert.equal(await refreshing.getAttribute('aria-busy'), 'true');
    await page.evaluate(() => window.qaReleaseActivity());
    await refresh.waitFor();
    await calendar.waitFor();
    assert.deepEqual(await page.evaluate(() => window.qaGraphReads()), {
      refreshCount: before.refreshCount + 1,
      historyReads: before.historyReads + 1,
      activityReads: before.activityReads + 1,
    });
    await refresh.click();
    await page.evaluate(() => window.qaFinishRefresh(true));
    await page.getByRole('alert').getByText('Fixture refresh error').waitFor();
    await refresh.waitFor();
    await page.getByRole('alert').getByRole('button', { name: 'Close' }).click();
    console.log('GRAPH_REFRESH_RETRY_KEYBOARD_AND_REDUCED_MOTION_OK');
    const latest = Math.floor(Date.UTC(2026, 11, 3) / 86400000);
    const cell = (day) => calendar.locator('[data-day="' + day + '"]');
    const resizeCalendar = async (span) => {
      await page.evaluate((n) => window.qaCalendar(n), span);
      await calendar.waitFor();
    };
    await cell(latest).waitFor();
    assert.equal(await calendar.getAttribute('aria-colcount'), '53');
    await capture(page, 'calendar-year');
    await resizeCalendar(1);
    await figure.locator('.activity-single-day').waitFor();
    assert.equal(await calendar.getByRole('gridcell').count(), 1);
    assert.equal(await calendar.locator('time').getAttribute('datetime'), '2026-12-03');
    await resizeCalendar(7);
    await page.waitForFunction(
      () => document.querySelector('.activity-short [role=grid]')?.getAttribute('aria-colcount') === '7',
    );
    assert.equal(await calendar.getByRole('gridcell').count(), 7);
    await cell(latest - 5).click();
    assert.equal(await cell(latest - 5).getAttribute('aria-selected'), 'true');
    await page.waitForFunction(() => document.querySelectorAll('.commit-row').length === 3);
    await calendar.press('ArrowRight');
    assert.equal(await cell(latest - 4).getAttribute('aria-selected'), 'true');
    await resizeCalendar(30);
    await page.waitForFunction(() => document.querySelectorAll('.activity-day').length === 30);
    assert.equal(await cell(latest - 1).getAttribute('data-count'), '0');
    await cell(latest - 1).hover();
    await figure
      .locator('.activity-detail')
      .getByText(/0 commits/)
      .waitFor();
    await cell(latest - 1).click();
    await page.waitForFunction(() => !document.querySelector('.commit-row'));
    await page.getByRole('button', { name: /Clear filters/ }).click();
    await page.evaluate(() => window.qaCalendar(3650, true));
    await figure.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'web-client', exact: true }).click();
    await figure.locator('.activity-single-day').waitFor();
    await page.evaluate(() => window.qaReleaseActivity());
    assert.equal(await calendar.getByRole('gridcell').count(), 1);
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    await resizeCalendar(3650);
    await page.waitForFunction(
      () => Number(document.querySelector('.activity-scroll')?.getAttribute('aria-colcount')) > 500,
    );
    const longStart = latest - 3649;
    await calendar.press('Home');
    assert.equal(await cell(longStart).getAttribute('aria-selected'), 'true');
    await calendar.press('ArrowRight');
    assert.equal(await cell(longStart + 7).getAttribute('aria-selected'), 'true');
    await calendar.press('ArrowDown');
    assert.equal(await cell(longStart + 8).getAttribute('aria-selected'), 'true');
    await calendar.press('End');
    assert.equal(await cell(latest).getAttribute('aria-selected'), 'true');
    assert.ok((await calendar.getByRole('gridcell').count()) < 700);
    await page.evaluate(() => window.qaCalendar(0));
    await page.getByText('Daily commit activity · No commits yet', { exact: true }).waitFor();
    await resizeCalendar(365);
    // Restore initial repository disclosure state for the existing repository tests.
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    await page.getByRole('button', { name: 'Search repositories' }).click();
    await page.getByRole('searchbox').fill('web-client');
    assert.equal(await page.locator('.repo-row').count(), 1);
    await page.getByRole('button', { name: 'Search repositories' }).click();
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    const draft = page.getByLabel('Commit message', { exact: true });
    const details = page.getByRole('region', { name: 'Repository details' });
    await details.getByText('Organization', { exact: true }).waitFor();
    await details.getByRole('button', { name: /PR #42/ }).click();
    await details.getByText('Linux integration', { exact: true }).waitFor();
    await capture(page, 'pull-request-checks');
    await details.getByRole('button', { name: 'Refresh checks' }).click();
    assert.deepEqual(await details.locator('time').evaluateAll((dates) => dates.map((d) => d.dateTime)), [
      '2022-06-07T12:00:00Z',
      '2026-12-01T12:00:00Z',
    ]);
    const repoButton = page.getByRole('button', { name: 'control-plane', exact: true });
    await repoButton.click();
    await details.waitFor({ state: 'hidden' });
    const firstRepo = page
      .locator('.repo-entry')
      .filter({ has: page.getByRole('button', { name: 'control-plane', exact: true }) });
    await firstRepo.getByRole('button', { name: /Incoming commits/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('.commit-row').length === 2);
    await page.getByRole('button', { name: 'Change 2', exact: true }).waitFor();
    await firstRepo.getByRole('button', { name: /Outgoing commits/ }).click();
    await page.waitForFunction(() => document.querySelectorAll('.commit-row').length === 1);
    await page.getByRole('button', { name: /Clear filters/ }).click();
    await page.getByRole('button', { name: 'Change 0', exact: true }).click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Select for comparison' }).click();
    await page.getByRole('button', { name: 'Change 1', exact: true }).press('Shift+F10');
    await page.getByRole('menuitem', { name: 'Compare with selected commit' }).click();
    const comparison = page.getByRole('complementary', { name: 'Commit comparison' });
    await comparison.getByText('Change 0', { exact: true }).waitFor();
    await comparison.getByText('Change 1', { exact: true }).waitFor();
    await comparison.getByText('1 changed file', { exact: false }).waitFor();
    await comparison.getByText('src/payment.ts', { exact: true }).waitFor();
    await capture(page, 'commit-comparison');
    await comparison.getByRole('button', { name: 'Close' }).click();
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
    await page.keyboard.press('End');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Change 199');
    await page.keyboard.press('Home');
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Change 0');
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
    const fetchButton = page.getByRole('button', { name: 'Fetch', exact: true });
    const fetching = page.getByRole('button', { name: 'Fetching…', exact: true });
    await page.getByRole('button', { name: 'control-plane', exact: true }).click();
    await fetchButton.click();
    await fetching.waitFor();
    await page.getByRole('button', { name: 'web-client', exact: true }).click();
    await fetchButton.click();
    await fetching.waitFor();
    await page.evaluate((id) => window.qaFinishFetch(id), repo);
    assert.equal(await fetching.getAttribute('aria-busy'), 'true');
    await page.evaluate((id) => window.qaFinishFetch(id), second);
    await fetchButton.waitFor();
    assert.deepEqual(errors, []);
    console.log('WEBVIEW_RENDER_KEYBOARD_I18N_OK ' + screenshots);
  } finally {
    await browser?.close();
    await new Promise((r) => server.close(r));
  }
}
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url)
  await standalone();
