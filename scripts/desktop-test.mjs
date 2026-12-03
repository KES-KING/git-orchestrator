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
      'telemetry.telemetryLevel': 'off',
      'workbench.colorTheme': theme,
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
    if (await activity.count()) {
      const tab = activity.locator('[aria-label^="Git Orchestrator"]').first();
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
  const confirm = () =>
    page
      .getByRole('button', { name: /Execute reviewed plan/i })
      .first()
      .click();
  await confirm();
  await frame.getByRole('region', { name: 'Staged changes', exact: true }).waitFor();
  const message = frame.getByLabel('Commit message', { exact: true });
  await message.fill('Sidebar commit ' + theme);
  await message.press('Control+Enter');
  await confirm();
  await until(
    async () =>
      (
        await promisify(execFile)('git', ['log', '-1', '--format=%s'], { cwd: web, env: options.env })
      ).stdout.trim() ===
      'Sidebar commit ' + theme,
  );
  await frame.getByText('Working tree clean', { exact: true }).waitFor();
  await until(async () => (await message.inputValue()) === '');
  await frame.getByRole('button', { name: 'api', exact: true }).press('Enter');
  await frame.getByRole('button', { name: 'Initial api', exact: true }).waitFor();
  console.log('SIDEBAR_KEYBOARD_COMMIT_OK ' + theme);
}
export async function desktopChecks(options) {
  await desktop(options, false, async ({ page, frame }) => {
    await frame.getByRole('button', { name: 'api', exact: true }).click();
    await frame.getByLabel('Commit message', { exact: true }).fill('persist after closing VS Code');
    const review = () =>
      page
        .getByRole('button', { name: /Execute reviewed plan/i })
        .first()
        .click({ timeout: 12000 });
    const stage = frame.locator('.file').getByRole('button', { name: 'Stage files', exact: true });
    if (process.env.GO_TEST_ATSPI === '1') {
      await stage.focus();
      await delay(1200);
    }
    await frame.locator('.file-link').first().hover();
    await stage.click();
    await review();
    const staged = frame.getByRole('region', { name: 'Staged changes', exact: true });
    await staged.locator('.file-link').hover();
    await staged.getByRole('button', { name: 'Unstage files', exact: true }).click();
    await review();
    await frame.getByRole('region', { name: 'Unstaged changes', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Change actions' }).click();
    await frame.getByRole('menuitem', { name: 'Operations' }).click();
    await frame
      .locator('summary')
      .filter({ hasText: /Stage files · Succeeded/ })
      .waitFor();
    await frame.getByRole('button', { name: 'Close', exact: true }).click();
    console.log('DESKTOP_NATIVE_REVIEW_STAGE_UNSTAGE_OK');
    await keyboardWorkflow(page, frame, options, 'dark');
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
          await side.screenshot({ path: path.join(process.env.GO_QA_DIR, 'sidebar-wide.png') });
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
