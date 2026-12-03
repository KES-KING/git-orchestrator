import { spawn } from 'node:child_process';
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
    await palette('Git Orchestrator: Open Git Orchestrator');
    const frame = await until(async () => {
      for (const f of page.frames())
        if (await f.getByRole('heading', { name: 'Git Orchestrator', exact: true }).count()) return f;
    });
    await visit({ page, frame, palette, record });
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
    await stage.click();
    await review();
    await frame
      .locator('section')
      .filter({ has: frame.getByRole('heading', { name: 'Staged 1', exact: true }) })
      .getByRole('button', { name: 'Unstage files', exact: true })
      .click();
    await review();
    await frame.getByRole('heading', { name: 'Unstaged 1', exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Operations', exact: true }).click();
    await frame
      .locator('summary')
      .filter({ hasText: /Stage files · Succeeded/ })
      .waitFor();
    console.log('DESKTOP_NATIVE_REVIEW_STAGE_UNSTAGE_OK');
  });
  await desktop(
    options,
    false,
    async ({ page, frame }) => {
      await frame.getByRole('button', { name: 'Changes', exact: true }).click();
      assert.equal(
        await frame.getByLabel('Commit message', { exact: true }).inputValue(),
        'persist after closing VS Code',
      );
      assert.ok((await frame.locator('body').getAttribute('class')).includes('vscode-light'));
      if (process.env.GO_QA_DIR)
        await page.screenshot({ path: path.join(process.env.GO_QA_DIR, 'installed-light.png') });
      console.log('NORMAL_PROFILE_DRAFT_REOPEN_OK');
    },
    'Default Light Modern',
  );
  await desktop(
    options,
    false,
    async ({ page, frame }) => {
      await frame.getByRole('button', { name: 'History', exact: true }).focus();
      await page.keyboard.press('Enter');
      const commit = frame.getByRole('button', { name: 'Initial api', exact: true });
      await commit.focus();
      assert.ok(await commit.evaluate((element) => document.activeElement === element));
      if (process.env.GO_TEST_ATSPI === '1') await delay(1200);
      assert.ok((await frame.locator('body').getAttribute('class')).includes('vscode-high-contrast'));
      assert.match(await frame.locator('main').ariaSnapshot(), /Parents/);
      if (process.env.GO_QA_DIR)
        await page.screenshot({ path: path.join(process.env.GO_QA_DIR, 'installed-high-contrast.png') });
      console.log('DESKTOP_HIGH_CONTRAST_KEYBOARD_OK');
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
