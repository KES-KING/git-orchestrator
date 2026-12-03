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
      'gitOrchestrator.githubUpdates': 'off',
      'git.autofetch': false,
      'gitOrchestrator.language': 'en',
      'workbench.activityBar.location': 'default',
    }),
  );
  for (const name of ['api', 'web']) {
    const dir = path.join(workspace, name);
    await fs.mkdir(dir, { recursive: true });
    let commitTime = Date.now() - 5 * 3600000;
    const git = (...args) => {
      if (args.includes('commit') || args[0] === 'merge') commitTime += 32 * 60000;
      const stamp = new Date(commitTime).toISOString();
      return exec('git', args, {
        cwd: dir,
        env: { ...env, GIT_AUTHOR_DATE: stamp, GIT_COMMITTER_DATE: stamp },
      });
    };
    await git('init', '-b', 'main');
    await fs.writeFile(path.join(dir, 'readme.txt'), 'base\n');
    await git('add', 'readme.txt');
    await git('-c', 'user.name=QA', '-c', 'user.email=qa@example.invalid', 'commit', '-m', 'Initial ' + name);
    // A real divergent history keeps graph, comparisons and commit attribution testable in the installed VSIX.
    await git('config', 'user.name', 'Deniz Kaya');
    await git('config', 'user.email', 'deniz@example.invalid');
    if (name === 'api') {
      await fs.mkdir(path.join(dir, 'src'));
      const change = async (file, contents, subject) => {
        await fs.writeFile(path.join(dir, file), contents);
        await git('add', '--', file);
        await git('commit', '-m', subject);
      };
      await change('src/config.ts', 'export const port = 3000;\n', 'Configure the API service');
      await git('switch', '-c', 'feature/session');
      await git('config', 'user.name', 'Ada Demir');
      await git('config', 'user.email', 'ada@example.invalid');
      await change('src/session.ts', 'export const session = true;\n', 'Add session validation');
      await change('src/auth.ts', 'export const auth = true;\n', 'Handle the authentication response');
      await git('switch', 'main');
      await git('config', 'user.name', 'Deniz Kaya');
      await git('config', 'user.email', 'deniz@example.invalid');
      await change('src/service.ts', 'export const service = true;\n', 'Add service health checks');
      await git('merge', '--no-ff', 'feature/session', '-m', 'Merge session authentication');
      await change('src/config.ts', 'export const port = 4200;\n', 'Update the service configuration');
      const tracking = path.join(sandbox, 'api-tracking.git');
      await git('init', '--bare', '-b', 'main', tracking);
      await git('remote', 'add', 'origin', tracking);
      const remoteTip = (
        await git('commit-tree', 'HEAD^{tree}', '-p', 'HEAD~1', '-m', 'Remote deployment note')
      ).stdout.trim();
      await git('push', 'origin', remoteTip + ':refs/heads/main');
      await git('fetch', 'origin');
      await git('branch', '--set-upstream-to=origin/main', 'main');
      await fs.appendFile(path.join(dir, 'readme.txt'), 'edit\n');
    } else {
      const remote = path.join(sandbox, 'toolbar-remote.git');
      await git('init', '--bare', '-b', 'main', remote);
      await git('remote', 'add', 'origin', remote);
      await git('switch', '-c', 'demo/topic');
      await git('commit', '--allow-empty', '-m', 'Branch-only change');
      await git('push', 'origin', 'demo/topic');
      await git('switch', 'main');
      await git('push', '-u', 'origin', 'main');
    }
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
