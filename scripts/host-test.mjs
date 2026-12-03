import {
  runTests,
  resolveCliPathFromVSCodeExecutablePath,
  downloadAndUnzipVSCode,
} from '@vscode/test-electron';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import assert from 'node:assert/strict';
delete process.env.ELECTRON_RUN_AS_NODE;
delete process.env.VSCODE_IPC_HOOK_CLI;
const exec = promisify(execFile),
  root = process.cwd();
// macOS limits the full pathname of VS Code's profile socket to 103 bytes.
const tempRoot = process.platform === 'darwin' ? '/tmp' : os.tmpdir();
const sandbox = await fs.realpath(await fs.mkdtemp(path.join(tempRoot, 'git-orchestrator-host-')));
const binary =
  process.env.GO_VSCODE_BIN ||
  (process.env.GO_VSCODE_VERSION
    ? await downloadAndUnzipVSCode({ version: process.env.GO_VSCODE_VERSION })
    : undefined) ||
  (process.platform === 'linux' && (await fs.stat('/usr/share/code/code').catch(() => false))
    ? '/usr/share/code/code'
    : await downloadAndUnzipVSCode({ version: 'stable' }));
const cli = resolveCliPathFromVSCodeExecutablePath(binary),
  pkg = JSON.parse(await fs.readFile('package.json', 'utf8'));
const profile = path.join(sandbox, 'profile'),
  extensions = path.join(sandbox, 'extensions'),
  workspace = path.join(sandbox, 'workspace');
const args = ['--user-data-dir', profile, '--extensions-dir', extensions];
const env = {
  ...process.env,
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_CONFIG_GLOBAL: path.join(sandbox, 'global.gitconfig'),
  GIT_ATTR_NOSYSTEM: '1',
  GO_EXPECT_VERSION: pkg.version,
  GO_EXTENSIONS: extensions,
};
delete env.VSCODE_IPC_HOOK_CLI;
delete env.ELECTRON_RUN_AS_NODE;
const runCli = (extra, profileArgs = args) =>
  exec(cli, [...profileArgs, ...extra], { env, timeout: 90000, shell: process.platform === 'win32' });
try {
  await fs.mkdir(path.join(profile, 'User'), { recursive: true });
  await fs.writeFile(
    path.join(profile, 'User', 'settings.json'),
    JSON.stringify({
      'workbench.startupEditor': 'none',
      'window.dialogStyle': 'custom',
      'chat.disableAIFeatures': true,
      'telemetry.telemetryLevel': 'off',
      'update.mode': 'none',
      'extensions.autoUpdate': false,
      'git.autofetch': false,
      'gitOrchestrator.language': 'en',
      'workbench.activityBar.location': 'default',
    }),
  );
  for (const name of ['api', 'web']) {
    const dir = path.join(workspace, name);
    await fs.mkdir(dir, { recursive: true });
    const git = (...args) => exec('git', args, { cwd: dir, env });
    await git('init', '-b', 'main');
    await fs.writeFile(path.join(dir, 'readme.txt'), 'base\n');
    await git('add', 'readme.txt');
    await git('-c', 'user.name=QA', '-c', 'user.email=qa@example.invalid', 'commit', '-m', 'Initial ' + name);
    if (name === 'api') await fs.appendFile(path.join(dir, 'readme.txt'), 'edit\n');
  }
  const vsix = path.resolve(process.env.GO_VSIX || 'artifacts/git-orchestrator.vsix');
  await runCli(['--install-extension', vsix]);
  assert.match(
    (await runCli(['--list-extensions', '--show-versions'])).stdout,
    new RegExp(pkg.publisher + '\\.' + pkg.name + '@' + pkg.version),
  );
  const options = {
    vscodeExecutablePath: binary,
    extensionDevelopmentPath: path.join(root, 'tests', 'driver'),
    extensionTestsPath: path.join(root, 'tests', 'host.cjs'),
    extensionTestsEnv: env,
    launchArgs: [workspace, ...args, '--disable-gpu', '--disable-telemetry'],
  };
  const readerSession = process.env.GO_TEST_ATSPI === '1';
  if (!readerSession) {
    if (process.env.GO_HOST_UI === '1') {
      const { runInstalledUI } = await import('./ui-test.mjs');
      await runInstalledUI(options, sandbox, runTests);
    } else await runTests(options);
    // Reopen the same profile and installed package to exercise persisted data and discovery.
    await runTests(options);
  }
  if (process.env.GO_HOST_UI === '1' && process.platform !== 'win32') {
    const { desktopChecks } = await import('./desktop-test.mjs');
    await desktopChecks({ sandbox, binary, extensions, workspace, env });
  }
  await runCli(['--uninstall-extension', pkg.publisher + '.' + pkg.name]);
  assert.ok(!(await runCli(['--list-extensions'])).stdout.includes(pkg.publisher + '.' + pkg.name));
  console.log('INSTALL_REOPEN_UNINSTALL_OK');
  if (!readerSession) {
    const { checkUpgrade } = await import('./upgrade-test.mjs');
    await checkUpgrade({ sandbox, runCli, options, runTests, pkg, vsix });
  }
} finally {
  if (process.env.GO_KEEP_FIXTURE) console.log('QA fixture ' + sandbox);
  else await fs.rm(sandbox, { force: true, recursive: true, maxRetries: 5, retryDelay: 250 });
}
