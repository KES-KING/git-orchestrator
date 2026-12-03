import {
  runTests,
  resolveCliPathFromVSCodeExecutablePath,
  downloadAndUnzipVSCode,
} from '@vscode/test-electron';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import vsce from '@vscode/vsce';

// Run after publication against the public, immutable release. All installs use a temporary profile.
delete process.env.ELECTRON_RUN_AS_NODE;
delete process.env.VSCODE_IPC_HOOK_CLI;
const root = process.cwd(),
  exec = promisify(execFile),
  temp = await fs.mkdtemp(path.join(process.platform === 'darwin' ? '/tmp' : os.tmpdir(), 'go-update-'));
const binary =
  process.env.GO_VSCODE_BIN ||
  (process.env.GO_VSCODE_VERSION
    ? await downloadAndUnzipVSCode({ version: process.env.GO_VSCODE_VERSION })
    : process.platform === 'linux' && (await fs.stat('/usr/share/code/code').catch(() => false))
      ? '/usr/share/code/code'
      : await downloadAndUnzipVSCode({ version: 'stable' }));
const cli = resolveCliPathFromVSCodeExecutablePath(binary),
  profile = path.join(temp, 'user'),
  exts = path.join(temp, 'extensions'),
  workspace = path.join(temp, 'work'),
  seed = path.join(temp, 'seed');
const args = ['--user-data-dir', profile, '--extensions-dir', exts];
const manifest = JSON.parse(await fs.readFile('package.json', 'utf8'));
const candidate = process.argv.includes('--candidate');
const url = 'https://api.github.com/repos/KES-KING/git-orchestrator/releases/latest';
let record,
  fixtureFeed = '';
if (candidate) {
  record = JSON.parse(await fs.readFile('artifacts/build-record.json', 'utf8'));
  const vsix = path.resolve('artifacts/git-orchestrator.vsix');
  const asset = {
    name: 'git-orchestrator.vsix',
    size: (await fs.stat(vsix)).size,
    digest: 'sha256:' + record.sha256,
    browser_download_url:
      'https://github.com/KES-KING/git-orchestrator/releases/download/v' +
      manifest.version +
      '/git-orchestrator.vsix',
  };
  const metadata = { tag_name: 'v' + manifest.version, prerelease: false, draft: false, assets: [asset] };
  fixtureFeed =
    'const originalFetch=globalThis.fetch;globalThis.fetch=(u,o)=>u===' +
    JSON.stringify(url) +
    '?Promise.resolve(Response.json(' +
    JSON.stringify(metadata) +
    ')):u===' +
    JSON.stringify(asset.browser_download_url) +
    "?require('node:fs/promises').readFile(" +
    JSON.stringify(vsix) +
    ').then(b=>new Response(b)):originalFetch(u,o);';
} else {
  const response = await fetch(url, { headers: { 'User-Agent': 'Git-Orchestrator-release-test' } });
  assert.equal(response.status, 200, 'Publish the release before running the live update test');
  const release = await response.json();
  assert.equal(release.tag_name, 'v' + manifest.version);
  const stamp = release.assets.find((a) => a.name === 'build-record.json');
  const recordBytes = Buffer.from(await (await fetch(stamp.browser_download_url)).arrayBuffer());
  assert.equal('sha256:' + createHash('sha256').update(recordBytes).digest('hex'), stamp.digest);
  record = JSON.parse(recordBytes);
}
const bundle = record.files.find((f) => f.name === 'extension/dist/extension.cjs').sha256;
const target = path.join(temp, 'host-update.cjs');
try {
  for (const dir of [seed, workspace, path.join(profile, 'User')]) await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(
    path.join(profile, 'User', 'settings.json'),
    JSON.stringify({
      'security.workspace.trust.enabled': false,
      'workbench.startupEditor': 'none',
      'telemetry.telemetryLevel': 'off',
      'extensions.autoUpdate': true,
      'extensions.autoCheckUpdates': true,
      'update.mode': 'none',
      'gitOrchestrator.githubUpdates': 'auto',
    }),
  );
  const testPackage = {
    name: manifest.name,
    publisher: manifest.publisher,
    displayName: manifest.displayName,
    description: 'GitHub update integration fixture',
    version: '0.0.1',
    engines: manifest.engines,
    license: manifest.license,
    repository: manifest.repository,
    main: './seed.cjs',
    extensionKind: ['workspace'],
    activationEvents: ['onStartupFinished'],
    contributes: {
      configuration: manifest.contributes.configuration,
      commands: manifest.contributes.commands.filter((c) => c.command === 'gitOrchestrator.checkUpdates'),
    },
  };
  await fs.writeFile(path.join(seed, 'package.json'), JSON.stringify(testPackage));
  for (const f of ['LICENSE', 'package.nls.json', 'package.nls.tr.json'])
    await fs.copyFile(f, path.join(seed, f));
  await build({
    stdin: {
      contents:
        "import {registerUpdates} from './src/updater'; import {translator} from './src/strings'; export function activate(ctx){" +
        fixtureFeed +
        "registerUpdates(ctx,translator('en'));}",
      resolveDir: root,
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    external: ['vscode'],
    outfile: path.join(seed, 'seed.cjs'),
  });
  const seedVsix = path.join(temp, 'seed.vsix');
  await vsce.createVSIX({ cwd: seed, packagePath: seedVsix, dependencies: false });
  await exec(cli, [...args, '--install-extension', seedVsix, '--force'], {
    shell: process.platform === 'win32',
  });
  await fs.writeFile(
    target,
    [
      "const v=require('vscode'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');",
      "exports.run=async()=>{const id='local-preview.git-orchestrator',ext=v.extensions.getExtension(id);assert.ok(ext); await ext.activate();",
      "if(process.env.GO_UPDATE_PHASE==='restart'){assert.equal(ext.packageJSON.version,process.env.GO_EXPECT_VERSION);console.log('RELEASED_EXTENSION_ACTIVATED',ext.packageJSON.version);return;}",
      "assert.equal(ext.packageJSON.version,'0.0.1');const end=Date.now()+110000;",
      "while(Date.now()<end){for(const folder of await fs.readdir(process.env.GO_UPDATE_EXTENSIONS)){if(!folder.startsWith(id+'-'+process.env.GO_EXPECT_VERSION))continue;",
      "const bytes=await fs.readFile(path.join(process.env.GO_UPDATE_EXTENSIONS,folder,'dist','extension.cjs')).catch(()=>null);if(bytes&&crypto.createHash('sha256').update(bytes).digest('hex')===process.env.GO_UPDATE_HASH){console.log('GITHUB_AUTOMATIC_VSIX_INSTALL_OK',folder);return;}}await new Promise(r=>setTimeout(r,250));} throw Error('GitHub update did not install the expected release bundle');};",
    ].join('\n'),
  );
  for (const phase of ['update', 'restart']) {
    await runTests({
      vscodeExecutablePath: binary,
      extensionDevelopmentPath: path.join(root, 'tests', 'driver'),
      extensionTestsPath: target,
      launchArgs: [workspace, ...args, '--disable-gpu', '--disable-telemetry', '--skip-welcome'],
      extensionTestsEnv: {
        GO_UPDATE_PHASE: phase,
        GO_EXPECT_VERSION: manifest.version,
        GO_UPDATE_EXTENSIONS: exts,
        GO_UPDATE_HASH: bundle,
      },
    });
  }
  const list = await exec(cli, [...args, '--list-extensions', '--show-versions'], {
    shell: process.platform === 'win32',
  });
  assert.ok(list.stdout.includes('local-preview.git-orchestrator@' + manifest.version));
} finally {
  if (process.env.GO_KEEP_FIXTURE) console.log('Update test profile ' + temp);
  else await fs.rm(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
