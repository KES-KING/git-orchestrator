import path from 'node:path';
import { promises as fs } from 'node:fs';
import assert from 'node:assert/strict';
import vsce from '@vscode/vsce';
export async function checkUpgrade({ sandbox, runCli, options, runTests, pkg, vsix }) {
  const dir = path.join(sandbox, 'legacy-package'),
    artifact = path.join(sandbox, 'legacy.vsix');
  await fs.mkdir(dir);
  await fs.writeFile(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: pkg.name,
      publisher: pkg.publisher,
      version: '0.8.0',
      displayName: 'Storage migration fixture',
      description: 'Isolated storage migration fixture',
      engines: pkg.engines,
      repository: pkg.repository,
      license: pkg.license,
      main: './extension.cjs',
      activationEvents: ['onStartupFinished'],
    }),
  );
  await fs.copyFile('tests/legacy.cjs', path.join(dir, 'extension.cjs'));
  await fs.copyFile('LICENSE', path.join(dir, 'LICENSE'));
  await vsce.createVSIX({ cwd: dir, packagePath: artifact, dependencies: false });
  const user = path.join(sandbox, 'upgrade-profile'),
    extensions = path.join(sandbox, 'upgrade-extensions');
  const args = ['--user-data-dir', user, '--extensions-dir', extensions];
  await fs.mkdir(path.join(user, 'User'), { recursive: true });
  await fs.copyFile(
    path.join(sandbox, 'profile', 'User', 'settings.json'),
    path.join(user, 'User', 'settings.json'),
  );
  const launch = (stage, version) =>
    runTests({
      ...options,
      extensionTestsEnv: {
        ...options.extensionTestsEnv,
        GO_EXTENSIONS: extensions,
        GO_EXPECT_VERSION: version,
        GO_UPGRADE_STAGE: stage,
      },
      launchArgs: [path.join(sandbox, 'workspace'), ...args, '--disable-gpu'],
    });
  await runCli(['--install-extension', artifact], args);
  await launch('seed', '0.8.0');
  await runCli(['--install-extension', vsix], args);
  await launch('verify', pkg.version);
  assert.match(
    (await runCli(['--list-extensions', '--show-versions'], args)).stdout,
    new RegExp(pkg.name + '@' + pkg.version),
  );
  console.log('FIXTURE_UPGRADE_OK 0.8.0 → ' + pkg.version);
}
