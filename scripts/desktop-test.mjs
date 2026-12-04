import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
async function until(fn, ms = 25000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const value = await fn().catch(() => undefined);
    if (value) return value;
    await delay(140);
  }
  throw Error('Desktop interaction timed out');
}
async function desktop(
  { sandbox, binary, extensions, workspace, env },
  restricted,
  visit,
  theme = 'Default Dark Modern',
  language = 'en',
) {
  const profile = path.join(sandbox, restricted ? 'restricted-profile' : 'desktop-profile'),
    probe = path.join(sandbox, 'git-probe'),
    record = path.join(sandbox, 'probe-used');
  await fs.mkdir(path.join(profile, 'User'), { recursive: true });
  if (restricted)
    await fs.writeFile(probe, '#!/bin/sh\nprintf "called\\n" >> "$GO_TEST_PROBE"\nexec git "$@"\n', {
      mode: 0o755,
    });
  await fs.writeFile(
    path.join(profile, 'User', 'settings.json'),
    JSON.stringify({
      'gitOrchestrator.language': language,
      'gitOrchestrator.gitPath': restricted ? probe : '',
      'security.workspace.trust.enabled': restricted,
      'security.workspace.trust.startupPrompt': 'never',
      'security.workspace.trust.banner': 'never',
      'workbench.startupEditor': 'none',
      'window.dialogStyle': 'custom',
      'files.simpleDialog.enable': true,
      'telemetry.telemetryLevel': 'off',
      'workbench.colorTheme': theme,
      'workbench.iconTheme': 'vs-seti',
      'editor.accessibilitySupport': 'on',
      'window.autoDetectHighContrast': false,
      'window.zoomLevel': theme === 'Default High Contrast' ? 1 : 0,
      'update.mode': 'none',
      'extensions.autoUpdate': false,
      'extensions.autoCheckUpdates': false,
      'git.enabled': false,
      'chat.disableAIFeatures': true,
    }),
  );
  const portFile = path.join(profile, 'DevToolsActivePort');
  await fs.rm(portFile, { force: true });
  const proc = spawn(
    binary,
    [
      workspace,
      '--user-data-dir',
      profile,
      '--extensions-dir',
      extensions,
      '--remote-debugging-port=0',
      '--no-sandbox',
      '--disable-gpu',
      ...(process.env.GO_TEST_ATSPI === '1'
        ? ['--password-store=basic', '--force-renderer-accessibility']
        : []),
      '--skip-welcome',
      '--skip-release-notes',
      '--disable-extension',
      'vscode.git',
    ],
    { env: { ...env, GO_TEST_PROBE: record }, stdio: 'ignore' },
  );
  const exit = new Promise((r) => proc.once('exit', r));
  let browser;
  try {
    const port = await until(async () => (await fs.readFile(portFile, 'utf8')).split('\n')[0]);
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
    const page = await until(async () =>
      browser
        .contexts()[0]
        .pages()
        .find((p) => p.url().includes('workbench')),
    );
    await page.locator('.monaco-workbench').waitFor();
    const palette = async (title) => {
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+p' : 'Control+Shift+p');
      const input = page.locator('.quick-input-widget .monaco-inputbox input:visible').first();
      await input.fill('>' + title);
      await page
        .locator('.quick-input-widget .monaco-list-row')
        .filter({ hasText: title.split(': ').at(-1) })
        .first()
        .waitFor({ timeout: 15000 });
      await input.press('Enter');
    };
    const activity = page
      .locator('.activitybar .action-item')
      .filter({ has: page.locator('[aria-label^="Git Orchestrator"]') })
      .first();
    const tab = activity.locator('[aria-label^="Git Orchestrator"]').first();
    const visible = await tab.waitFor({ state: 'visible', timeout: 20000 }).then(
      () => true,
      () => false,
    );
    if (visible) {
      if (
        (await tab.getAttribute('aria-checked')) !== 'true' &&
        !(await activity.getAttribute('class')).includes('checked')
      )
        await tab.click();
    } else await palette('Git Orchestrator: Open Git Orchestrator');
    const frame = await until(async () => {
      for (const f of page.frames()) if (await f.locator('#root > main > h1.sr-only').count()) return f;
    });
    try {
      await visit({ page, frame, palette, record });
    } catch (error) {
      console.error(
        (
          await frame
            .locator('main')
            .ariaSnapshot()
            .catch(() => '')
        ).slice(0, 4200),
      );
      throw error;
    }
    await page.keyboard.press('Control+Shift+w').catch(() => {});
    await Promise.race([exit, delay(1800)]);
  } finally {
    if (browser?.isConnected()) {
      const cdp = await browser.newBrowserCDPSession().catch(() => undefined);
      await cdp?.send('Browser.close').catch(() => {});
    }
    proc.kill();
    await Promise.race([exit, delay(1500)]);
  }
}
async function fileIconWorkflow(frame, options) {
  const profile = path.join(options.sandbox, 'desktop-profile', 'User', 'settings.json');
  const settings = JSON.parse(await fs.readFile(profile, 'utf8'));
  const changeTheme = (id) =>
    fs.writeFile(profile, JSON.stringify({ ...settings, 'workbench.iconTheme': id }));
  const dir = path.join(options.workspace, 'api');
  const files = ['icon-sample.ts', 'icon-sample.json'];
  const buttons = files.map((name) => frame.getByRole('button', { name, exact: true }));
  try {
    for (const file of files) await fs.writeFile(path.join(dir, file), '{}\n');
    for (const button of buttons) await button.locator('.themed-file-icon.glyph').waitFor();
    const glyphs = await Promise.all(buttons.map((b) => b.locator('.glyph').textContent()));
    assert.notEqual(glyphs[0], glyphs[1]);
    await until(() =>
      frame.evaluate(() =>
        [...document.fonts].some((font) => font.family.startsWith('go-file-') && font.status === 'loaded'),
      ),
    );
    await changeTheme('vs-minimal');
    for (const button of buttons)
      await until(() =>
        button.locator('img.themed-file-icon').evaluate((image) => image.complete && image.naturalWidth > 0),
      );
    const modern = path.join(
      path.dirname(options.binary),
      'resources',
      'app',
      'extensions',
      'theme-modern-icons',
    );
    if (await fs.stat(modern).catch(() => false)) {
      await changeTheme('vscode-modern-icons');
      const masks = [];
      for (const button of buttons) {
        const mask = button.locator('.themed-file-icon.masked');
        await mask.waitFor();
        masks.push(await mask.evaluate((node) => getComputedStyle(node).maskImage));
      }
      assert.ok(masks.every((m) => m.startsWith('url(')));
      assert.notEqual(masks[0], masks[1]);
    }
    await changeTheme(null);
    for (const button of buttons) {
      await button.waitFor();
      await button.locator('.themed-file-icon').waitFor({ state: 'detached' });
    }
    console.log('VSCODE_FILE_ICON_THEME_SWITCH_OK');
  } finally {
    await fs.writeFile(profile, JSON.stringify(settings));
    for (const file of files) await fs.rm(path.join(dir, file), { force: true });
  }
  for (const button of buttons) await button.waitFor({ state: 'detached' });
}
const idle = (frame) =>
  until(async () => (await frame.locator('main > .sr-only[role="status"]').textContent()) === '');

async function changeListWorkflow(page, frame, options) {
  await frame.getByRole('button', { name: 'web', exact: true }).click();
  await frame.getByText('Working tree clean', { exact: true }).waitFor();
  const root = path.join(options.workspace, 'web'),
    tracked = path.join(root, 'readme.txt');
  const git = async (...args) =>
    (await promisify(execFile)('git', args, { cwd: root, env: options.env })).stdout.trim();
  const hooks = path.join(await git('rev-parse', '--absolute-git-dir'), 'hooks');
  const checkProgress = async (hook, button, label, animation, result) => {
    const target = path.join(hooks, hook);
    await fs.writeFile(
      target,
      [
        '#!/bin/sh',
        ': > "$0.started"',
        'i=0',
        'while [ ! -f "$0.release" ] && [ "$i" -lt 400 ]; do sleep 0.1; i=$((i+1)); done',
        '[ -f "$0.release" ] || exit 1',
        'exit "$(cat "$0.release")"',
        '',
      ].join('\n'),
      { mode: 0o755, flag: 'wx' },
    );
    try {
      await button.click();
      await until(() => fs.stat(target + '.started'));
      const working = frame.locator('.commit-split').getByRole('button', { name: label, exact: true });
      assert.equal(await working.getAttribute('aria-busy'), 'true');
      assert.ok(await working.isDisabled());
      assert.equal(
        await working.locator('.codicon').evaluate((icon) => getComputedStyle(icon).animationName),
        animation,
      );
      if (process.env.GO_QA_DIR && result === 0)
        await page
          .locator('.part.sidebar')
          .screenshot({ path: path.join(process.env.GO_QA_DIR, hook + '-progress.png') });
      await fs.writeFile(target + '.release', String(result));
      await working.waitFor({ state: 'detached' });
      await idle(frame);
    } finally {
      await fs.writeFile(target + '.release', '1', { flag: 'wx' }).catch(() => {});
      await Promise.all(
        ['', '.started', '.release'].map((suffix) => fs.rm(target + suffix, { force: true })),
      );
    }
  };
  const working = frame.getByRole('region', { name: 'Unstaged changes', exact: true }),
    staged = frame.getByRole('region', { name: 'Staged changes', exact: true });
  const row = (group, name) =>
    group.locator('.file').filter({ has: frame.getByRole('button', { name, exact: true }) });
  const restore = async (group) => {
    const item = row(group, 'readme.txt');
    await item.hover();
    await item.getByRole('button', { name: 'Restore deleted file', exact: true }).click();
    await idle(frame);
  };
  const original = await fs.readFile(tracked);
  await fs.writeFile(tracked, 'previously staged\n');
  await git('add', 'readme.txt');
  await fs.unlink(tracked);
  await restore(working);
  assert.equal(await fs.readFile(tracked, 'utf8'), 'previously staged\n');
  assert.equal(await git('show', ':readme.txt'), 'previously staged');
  await git('rm', '-f', '--', 'readme.txt');
  await restore(staged);
  assert.deepEqual(await fs.readFile(tracked), original);
  await frame.getByText('Working tree clean', { exact: true }).waitFor();
  console.log('INSTALLED_RESTORE_INDEX_AND_HEAD_OK');

  const names = Array.from('abcdef', (c) => 'select-' + c + '.txt');
  await Promise.all(names.map((name) => fs.writeFile(path.join(root, name), name)));
  const link = (name) => working.getByRole('button', { name, exact: true });
  await link(names[5]).waitFor();
  const tabs = page.locator('.tabs-container .tab'),
    before = await tabs.count();
  const toggle = process.platform === 'darwin' ? 'Meta' : 'Control';
  await link(names[0]).click({ modifiers: [toggle] });
  await link(names[2]).click({ modifiers: [toggle] });
  await link(names[2]).click({ modifiers: [toggle] });
  assert.equal(await link(names[2]).getAttribute('aria-pressed'), 'false');
  await link(names[2]).click({ modifiers: [toggle] });
  await link(names[4]).click({ modifiers: [toggle, 'Shift'] });
  assert.equal(await working.locator('.file-link[aria-pressed="true"]').count(), 4);
  await link(names[4]).click({ modifiers: ['Shift'] });
  assert.equal(await working.locator('.file-link[aria-pressed="true"]').count(), 3);
  assert.equal(await tabs.count(), before);
  if (process.env.GO_QA_DIR)
    await page
      .locator('.part.sidebar')
      .screenshot({ path: path.join(process.env.GO_QA_DIR, 'changes-selection.png') });
  await working.locator('.file-group-header').getByRole('button', { name: 'Stage 3 selected files' }).click();
  await until(async () => (await git('diff', '--cached', '--name-only')) === names.slice(2, 5).join('\n'));
  await staged.getByRole('button', { name: names[2], exact: true }).click({ modifiers: [toggle] });
  await staged.getByRole('button', { name: names[4], exact: true }).click({ modifiers: [toggle] });
  await row(staged, names[4]).getByRole('button', { name: names[4], exact: true }).click({ button: 'right' });
  await frame.getByRole('menuitem', { name: 'Unstage 2 selected files' }).click();
  await until(async () => (await git('diff', '--cached', '--name-only')) === names[3]);
  await idle(frame);
  const message = frame.getByRole('textbox', { name: 'Commit message' });
  const commit = frame.locator('.commit-split').getByRole('button', { name: 'Commit', exact: true });
  await message.fill('Partial delivery');
  await checkProgress('pre-commit', commit, 'Committing…', 'action-spin', 0);
  await until(async () => (await git('log', '-1', '--format=%s')) === 'Partial delivery');
  await until(async () => (await message.inputValue()) === '');
  await idle(frame);
  assert.equal(await frame.locator('.changes button[aria-label="Push"], .push-primary').count(), 0);
  await working.getByRole('button', { name: 'Stage All Changes', exact: true }).click();
  await working.waitFor({ state: 'detached' });
  await idle(frame);
  assert.equal(await frame.locator('.push-primary').count(), 0);
  await message.fill('Finish delivery');
  await commit.click();
  const push = frame.getByRole('button', { name: 'Push (2)', exact: true });
  await push.waitFor();
  await idle(frame);
  if (process.env.GO_QA_DIR)
    await page
      .locator('.part.sidebar')
      .screenshot({ path: path.join(process.env.GO_QA_DIR, 'changes-push-count.png') });
  await checkProgress('pre-push', push, 'Pushing…', 'transfer-arrow', 1);
  assert.equal(await git('rev-list', '--count', '@{u}..HEAD'), '2');
  await checkProgress('pre-push', push, 'Pushing…', 'transfer-arrow', 0);
  await commit.waitFor();
  assert.equal(await git('rev-list', '--count', '@{u}..HEAD'), '0');
  const server = await promisify(execFile)('git', ['rev-parse', 'main'], {
    cwd: path.join(options.sandbox, 'toolbar-remote.git'),
    env: options.env,
  });
  assert.equal(server.stdout.trim(), await git('rev-parse', 'HEAD'));
  assert.equal(await page.getByRole('button', { name: /Execute reviewed plan/i }).count(), 0);
  console.log('INSTALLED_CTRL_SHIFT_STAGE_ALL_PARTIAL_COMMIT_PUSH_TWO_OK');
  console.log('INSTALLED_COMMIT_PUSH_PROGRESS_FAILURE_AND_RETRY_OK');
}
async function toolbarWorkflow(page, frame, options, git) {
  const selected = (name) => frame.getByRole('button', { name: 'Switch branch · ' + name, exact: true });
  const switchBranch = async (from, to) => {
    await selected(from).click();
    await frame.getByRole('menuitemradio', { name: to, exact: true }).click();
    await selected(to).waitFor();
    assert.equal((await git('branch', '--show-current')).stdout.trim(), to);
  };
  const subject = (name) => frame.locator('.graph-list').getByRole('button', { name, exact: true });
  const graphMenu = frame.getByRole('button', { name: 'Graph actions' });
  await switchBranch('main', 'demo/topic');
  await subject('Branch-only change').waitFor();
  assert.equal(await subject('Sidebar commit dark').count(), 0);
  await switchBranch('demo/topic', 'main');
  await subject('Sidebar commit dark').waitFor();
  assert.equal(await subject('Branch-only change').count(), 0);
  await graphMenu.click();
  await frame.getByRole('menuitem', { name: 'Show all branches' }).click();
  await subject('Branch-only change').waitFor();
  await frame.getByRole('button', { name: 'All branches', exact: true }).click();
  await subject('Sidebar commit dark').waitFor();
  assert.equal(await subject('Branch-only change').count(), 0);
  await selected('main').click();
  await frame.getByRole('menuitem', { name: 'Create and switch to a new branch…' }).click();
  const input = page.locator('.quick-input-widget .monaco-inputbox input:visible').first();
  await input.fill('test');
  await input.press('Enter');
  await selected('test').waitFor();
  assert.equal((await git('branch', '--show-current')).stdout.trim(), 'test');
  await frame.getByRole('button', { name: 'Filter history' }).click();
  const graphFilter = frame.getByRole('dialog', { name: 'Filter history' });
  await graphFilter.getByRole('textbox', { name: 'Message', exact: true }).fill('Only on test');
  await graphFilter.getByRole('button', { name: 'Apply filters' }).click();
  const draft = frame.getByRole('textbox', { name: 'Commit message', exact: true });
  await draft.fill('Keep my draft while refreshing');
  await git('commit', '--allow-empty', '-m', 'Only on test');
  const testTip = (await git('rev-parse', 'HEAD')).stdout.trim();
  const refresh = frame.getByRole('button', { name: 'Refresh commit graph', exact: true });
  await refresh.press('Enter');
  await subject('Only on test').waitFor();
  await refresh.waitFor();
  assert.equal(await draft.inputValue(), 'Keep my draft while refreshing');
  assert.equal(await frame.locator('.commit-row').count(), 1);
  const total = (await git('rev-list', '--count', 'HEAD')).stdout.trim();
  await frame
    .locator('.activity-calendar strong')
    .getByText(total + ' commits', { exact: true })
    .waitFor();
  await frame.getByRole('button', { name: 'Clear filters · Only on test' }).click();
  await draft.fill('');
  console.log('INSTALLED_SCOPED_GRAPH_REFRESH_PRESERVES_FILTER_AND_DRAFT_OK');
  if (process.env.GO_QA_DIR)
    await page
      .locator('.part.sidebar')
      .screenshot({ path: path.join(process.env.GO_QA_DIR, 'test-history.png') });
  await switchBranch('test', 'main');
  await subject('Sidebar commit dark').waitFor();
  assert.equal(await subject('Only on test').count(), 0);
  const askDelete = async (name) => {
    await selected('main').click();
    await frame.getByRole('menuitemradio', { name, exact: true }).hover();
    await frame.getByRole('menuitem', { name: 'Delete local branch ' + name, exact: true }).click();
    const dialog = page
      .locator('.monaco-dialog-box')
      .filter({ hasText: 'Delete local branch “' + name + '”?' });
    await dialog.waitFor();
    return dialog;
  };
  let dialog = await askDelete('test');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  assert.equal((await git('rev-parse', 'refs/heads/test')).stdout.trim(), testTip);
  dialog = await askDelete('test');
  if (process.env.GO_QA_DIR)
    await dialog.screenshot({ path: path.join(process.env.GO_QA_DIR, 'delete-confirm.png') });
  await dialog.getByRole('button', { name: 'Back up and delete', exact: true }).click();
  await until(async () => !(await git('branch', '--list', 'test')).stdout.trim());
  assert.ok(
    (await git('for-each-ref', '--format=%(objectname)', 'refs/git-orchestrator/recovery')).stdout.includes(
      testTip,
    ),
  );
  await git('branch', 'merged');
  await idle(frame);
  dialog = await askDelete('merged');
  await dialog.getByRole('button', { name: 'Delete branch', exact: true }).click();
  await until(async () => !(await git('branch', '--list', 'merged')).stdout.trim());
  console.log('INSTALLED_BRANCH_HISTORY_CREATE_CANCEL_AND_DELETE_OK');
  const head = (await git('rev-parse', 'HEAD')).stdout.trim();
  const remote = path.join(options.sandbox, 'toolbar-remote.git');
  const server = (...args) => promisify(execFile)('git', args, { cwd: remote, env: options.env });
  const matches = async () => (await server('rev-parse', 'main')).stdout.trim() === head;
  await frame.getByRole('button', { name: 'Push (1)', exact: true }).click();
  await until(matches);
  await idle(frame);
  await frame.getByRole('button', { name: 'Fetch', exact: true }).click();
  await idle(frame);
  await frame.getByRole('button', { name: 'Pull', exact: true }).click();
  await page.locator('.quick-input-widget .monaco-list-row').filter({ hasText: 'ff-only' }).first().click();
  await idle(frame);
  await server('update-ref', 'refs/heads/main', 'refs/heads/demo/topic');
  assert.equal(await matches(), false);
  await frame.getByRole('button', { name: 'Change actions' }).click();
  await frame.getByRole('menuitem', { name: 'Force push with lease…' }).click();
  await until(matches);
  console.log('SIDEBAR_BRANCH_GRAPH_FETCH_PULL_PUSH_LEASE_OK');
}
async function keyboardWorkflow(page, frame, options, theme) {
  await frame.getByRole('button', { name: 'web', exact: true }).press('Enter');
  const rootCommit = frame.getByRole('button', { name: 'Initial web', exact: true });
  await rootCommit.press('Enter');
  await frame.getByText('Root commit', { exact: true }).waitFor();
  const web = path.join(options.workspace, 'web');
  await fs.writeFile(path.join(web, 'keyboard-' + theme + '.txt'), 'reviewed commit\n');
  const file = frame.getByRole('button', { name: 'keyboard-' + theme + '.txt', exact: true });
  await file.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await frame.getByRole('region', { name: 'Staged changes', exact: true }).waitFor();
  const message = frame.getByLabel('Commit message', { exact: true });
  await frame.getByRole('button', { name: 'Generate commit message' }).click();
  await until(async () => (await message.inputValue()) === 'Add keyboard-' + theme + '.txt');
  await message.fill('Sidebar commit ' + theme);
  await message.press('Control+Enter');
  await until(
    async () =>
      (
        await promisify(execFile)('git', ['log', '-1', '--format=%s'], { cwd: web, env: options.env })
      ).stdout.trim() ===
      'Sidebar commit ' + theme,
  );
  await frame.getByText('Working tree clean', { exact: true }).waitFor();
  await until(async () => (await message.inputValue()) === '');
  if (theme === 'dark') {
    const git = (...args) => promisify(execFile)('git', args, { cwd: web, env: options.env });
    await toolbarWorkflow(page, frame, options, git);
  }
  await frame.getByRole('button', { name: 'api', exact: true }).press('Enter');
  await frame.getByRole('button', { name: 'Initial api', exact: true }).waitFor();
  console.log('SIDEBAR_KEYBOARD_COMMIT_OK ' + theme);
}
export async function desktopChecks(options) {
  await desktop(options, false, async ({ page, frame }) => {
    await frame.getByRole('button', { name: 'api', exact: true }).click();
    await frame.getByLabel('Commit message', { exact: true }).fill('persist after closing VS Code');
    if (process.env.GO_TEST_ATSPI !== '1') await fileIconWorkflow(frame, options);
    const stage = frame.locator('.file').getByRole('button', { name: 'Stage files', exact: true });
    if (process.env.GO_TEST_ATSPI === '1') {
      await stage.focus();
      await delay(1200);
    }
    await frame.locator('.file-link').first().hover();
    await stage.click();
    const staged = frame.getByRole('region', { name: 'Staged changes', exact: true });
    await staged.locator('.file-link').hover();
    await staged.getByRole('button', { name: 'Unstage files', exact: true }).click();
    await frame.getByRole('region', { name: 'Unstaged changes', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Change actions' }).click();
    await frame.getByRole('menuitem', { name: 'Operations' }).click();
    await frame
      .locator('summary')
      .filter({ hasText: /Stage files · Succeeded/ })
      .waitFor();
    await frame.getByRole('button', { name: 'Close', exact: true }).click();
    console.log('DESKTOP_DIRECT_STAGE_UNSTAGE_OK');
    await changeListWorkflow(page, frame, options);
    await keyboardWorkflow(page, frame, options, 'dark');
    const web = frame.getByRole('button', { name: 'web', exact: true });
    await web.click();
    await frame.getByRole('button', { name: 'Switch branch · main', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Repository actions' }).click();
    await frame.getByRole('menuitem', { name: 'Remove repository from list' }).click();
    await web.waitFor({ state: 'detached' });
    assert.ok((await fs.stat(path.join(options.workspace, 'web', '.git'))).isDirectory());
    await frame.getByLabel('Commit message', { exact: true }).waitFor();
    await until(
      async () =>
        (await frame.getByLabel('Commit message', { exact: true }).inputValue()) ===
        'persist after closing VS Code',
    );
  });
  if (process.env.GO_QA_DIR && process.env.GO_TEST_ATSPI !== '1') {
    await desktop(
      options,
      false,
      async ({ page, frame }) => {
        await frame.getByRole('button', { name: 'api', exact: true }).click();
        const draft = frame.getByLabel('Commit mesajı', { exact: true });
        await draft.fill('');
        const repo = path.join(options.workspace, 'api'),
          file = path.join(repo, 'src', 'auth.ts');
        const original = await fs.readFile(file);
        const git = (...args) => promisify(execFile)('git', args, { cwd: repo, env: options.env });
        try {
          await fs.appendFile(file, '// Refresh authentication state.\n');
          await git('add', '--', 'src/auth.ts');
          await frame.getByRole('region', { name: 'Hazırlananlar', exact: true }).waitFor();
          await sidebarWidth(page, frame, 910);
          await frame.getByRole('button', { name: 'Merge session authentication', exact: true }).click();
          await frame.getByText('Bu merge ile gelen commit’ler', { exact: true }).waitFor();
          const side = page.locator('.part.sidebar');
          await frame.getByRole('button', { name: 'Commit mesajı üret' }).click();
          await until(async () => (await draft.inputValue()).includes('auth.ts'));
          await frame.getByRole('button', { name: 'Branch değiştir · main', exact: true }).click();
          await frame.getByRole('menuitemradio', { name: 'feature/session', exact: true }).waitFor();
          await side.screenshot({ path: path.join(process.env.GO_QA_DIR, 'sidebar-wide.png') });
          await frame.getByRole('menuitemradio', { name: 'feature/session', exact: true }).press('Escape');
          await frame.locator('.inspector').getByRole('button', { name: 'Kapat' }).click();
          await sidebarWidth(page, frame, 340);
          await side.screenshot({ path: path.join(process.env.GO_QA_DIR, 'sidebar-narrow.png') });
        } finally {
          await git('restore', '--staged', '--', 'src/auth.ts');
          await fs.writeFile(file, original);
          await draft.fill('persist after closing VS Code');
        }
      },
      'Default Dark Modern',
      'tr',
    );
  }
  await desktop(
    options,
    false,
    async ({ page, frame }) => {
      await frame.getByLabel('Commit message', { exact: true }).waitFor();
      assert.equal(
        await frame.getByLabel('Commit message', { exact: true }).inputValue(),
        'persist after closing VS Code',
      );
      assert.ok((await frame.locator('body').getAttribute('class')).includes('vscode-light'));
      const web = frame.getByRole('button', { name: 'web', exact: true });
      assert.equal(await web.count(), 0);
      const addFolder = async (dir) => {
        await frame.getByRole('button', { name: 'Repository actions' }).click();
        await frame.getByRole('menuitem', { name: 'Add repository' }).click();
        const folder = page.locator('.quick-input-widget:visible input:visible').first();
        await folder.fill(dir + path.sep);
        await folder.press('Enter');
        await frame.getByRole('button', { name: path.basename(dir), exact: true, pressed: true }).waitFor();
      };
      const external = path.join(options.sandbox, 'manual-only');
      await promisify(execFile)('git', ['init', '-b', 'main', external], { env: options.env });
      const sentinel = path.join(external, 'local-draft.txt');
      await fs.writeFile(sentinel, 'unsaved work in the repository');
      await addFolder(external);
      await frame.getByRole('button', { name: 'local-draft.txt', exact: true }).waitFor();
      await frame.getByRole('button', { name: 'Repository actions' }).click();
      await frame.getByRole('menuitem', { name: 'Remove repository from list' }).click();
      await frame.getByRole('button', { name: 'manual-only', exact: true }).waitFor({ state: 'detached' });
      assert.equal(await fs.readFile(sentinel, 'utf8'), 'unsaved work in the repository');
      assert.ok((await fs.stat(path.join(external, '.git'))).isDirectory());
      await addFolder(path.join(options.workspace, 'web'));
      await web.waitFor();
      const selections = await frame.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const seen = [];
            const timer = setTimeout(() => {
              window.removeEventListener('message', receive);
              reject(Error('Missing repository selection'));
            }, 10000);
            function receive({ data }) {
              if (data.type !== 'state' || !data.requestId) return;
              seen.push(data.repos.find((r) => r.id === data.repo)?.name);
              if (seen.length === 2) {
                clearTimeout(timer);
                window.removeEventListener('message', receive);
                resolve(seen);
              }
            }
            window.addEventListener('message', receive);
            for (const name of ['api', 'web'])
              document.querySelector('.repo-row[aria-label="' + name + '"]').click();
          }),
      );
      assert.deepEqual(selections, ['api', 'web']);
      await frame.getByRole('button', { name: 'api', exact: true }).click();
      await frame.getByRole('button', { name: 'api', exact: true, pressed: true }).waitFor();
      await frame.getByRole('button', { name: 'Initial api', exact: true }).waitFor();
      console.log('INSTALLED_REMOVE_RESTART_READD_REPOSITORY_OK');
      if (process.env.GO_QA_DIR)
        await page.screenshot({ path: path.join(process.env.GO_QA_DIR, 'installed-light.png') });
      console.log('NORMAL_PROFILE_DRAFT_REOPEN_OK');
      await keyboardWorkflow(page, frame, options, 'light');
    },
    'Default Light Modern',
  );
  await desktop(
    options,
    false,
    async ({ page, frame }) => {
      const commit = frame.getByRole('button', { name: 'Initial api', exact: true });
      await commit.focus();
      assert.ok(await commit.evaluate((element) => document.activeElement === element));
      if (process.env.GO_TEST_ATSPI === '1') await delay(1200);
      assert.ok((await frame.locator('body').getAttribute('class')).includes('vscode-high-contrast'));
      await commit.press('Enter');
      await frame.getByText('Parents', { exact: true }).waitFor();
      if (process.env.GO_QA_DIR)
        await page.screenshot({ path: path.join(process.env.GO_QA_DIR, 'installed-high-contrast.png') });
      console.log('DESKTOP_HIGH_CONTRAST_KEYBOARD_OK');
      await keyboardWorkflow(page, frame, options, 'contrast');
    },
    'Default High Contrast',
  );
  await desktop(options, true, async ({ page, frame, palette, record }) => {
    await frame.getByText('Trust this workspace to use Git Orchestrator.', { exact: true }).waitFor();
    await palette('Git Orchestrator: Refresh Repositories');
    await until(() => page.getByText(/WORKSPACE_UNTRUSTED|CONTEXT ·/).count());
    await assert.rejects(fs.stat(record), { code: 'ENOENT' });
    console.log('RESTRICTED_HOST_OK no Git process');
  });
}

async function sidebarWidth(page, frame, target) {
  await page.setViewportSize({ width: 1440, height: 960 });
  const side = page.locator('.part.sidebar');
  for (let i = 0; i < 4; i++) {
    const w = await frame.evaluate(() => innerWidth);
    if (Math.abs(target - w) < 5) break;
    const box = await side.boundingBox();
    const sash = await page.locator('.monaco-sash.vertical').evaluateAll((els, right) => {
      const handles = els
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.height > 100 && Math.abs(r.left + r.width / 2 - right) < 8);
      return handles.length
        ? { x: handles[0].left + handles[0].width / 2, y: handles[0].top + handles[0].height / 2 }
        : null;
    }, box.x + box.width);
    assert.ok(sash, 'VS Code sidebar resize handle');
    await page.mouse.move(sash.x, sash.y);
    await page.mouse.down();
    await page.mouse.move(sash.x + target - w, sash.y, { steps: 10 });
    await page.mouse.up();
    await delay(160);
  }
  assert.ok(Math.abs(target - (await frame.evaluate(() => innerWidth))) < 8, 'Sidebar width ' + target);
}
