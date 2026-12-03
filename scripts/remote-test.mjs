// Attach VS Code to a disposable Linux workspace with no host workspace or credential mounts.
import { promises as fs } from 'node:fs';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
const exec = promisify(execFile),
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'orchestrator-remote-'));
const liveUpdate = process.env.GO_TEST_GITHUB_UPDATE === '1';
const name = 'git-orchestrator-test-' + randomUUID(),
  binary = process.env.GO_VSCODE_BIN ?? '/usr/share/code/code',
  plugins = process.env.GO_REMOTE_PLUGINS;
if (!plugins)
  throw Error(
    'GO_REMOTE_PLUGINS must point to an isolated extensions directory containing the Remote SSH and/or Dev Containers extensions',
  );
const protocols = (process.env.GO_REMOTE_MODES ?? 'container,ssh').split(','),
  remotePath = '/home/ubuntu/workspace';
const env = { ...process.env };
for (const key of ['VSCODE_IPC_HOOK_CLI', 'ELECTRON_RUN_AS_NODE', 'SSH_AUTH_SOCK', 'GIT_ASKPASS'])
  delete env[key];
const docker = (...args) => exec('docker', args, { env, timeout: 240000, maxBuffer: 4 * 1024 * 1024 });
let containerId = '';
async function wait(fn, seconds = 90) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const v = await fn().catch(() => undefined);
    if (v) return v;
    await delay(180);
  }
  throw Error('Remote host timed out');
}
async function verifyGitTransport(key, port) {
  await docker('exec', containerId, 'git', 'init', '--bare', '-b', 'main', '/home/ubuntu/network.git');
  const config = path.join(dir, 'ssh.agent.config');
  const keyCopy = path.join(dir, 'client-public-key');
  await fs.copyFile(key + '.pub', keyCopy);
  await fs.writeFile(
    config,
    [
      'Host git-orchestrator-agent',
      ' HostName 127.0.0.1',
      ' User ubuntu',
      ' Port ' + port,
      ' IdentityFile ' + keyCopy,
      ' IdentitiesOnly yes',
      ' BatchMode yes',
      ' StrictHostKeyChecking yes',
      ' UserKnownHostsFile ' + path.join(dir, 'known_hosts'),
    ].join('\n') + '\n',
  );
  const socket = path.join(dir, 'agent.sock');
  const scoped = { ...env, SSH_AUTH_SOCK: socket, GO_AGENT_CONFIG: config };
  const agent = spawn('ssh-agent', ['-D', '-a', socket], { env: scoped, stdio: 'ignore' });
  try {
    await wait(() => fs.stat(socket), 10);
    await exec('ssh-add', [key], { env: scoped, timeout: 10000 });
    await exec(process.execPath, ['node_modules/tsx/dist/cli.mjs', '--test', 'tests/ssh-transport.ts'], {
      env: scoped,
      timeout: 30000,
    });
    console.log('GIT_SSH_AGENT_PUSH_FETCH_OK');
  } finally {
    agent.kill();
  }
}
async function visit(protocol) {
  const user = path.join(dir, protocol + '-profile');
  await fs.mkdir(path.join(user, 'User'), { recursive: true });
  const options = {
    'security.workspace.trust.enabled': false,
    'workbench.startupEditor': 'none',
    'workbench.iconTheme': 'vs-seti',
    'window.dialogStyle': 'custom',
    'chat.disableAIFeatures': true,
    'telemetry.telemetryLevel': 'off',
    'update.mode': 'none',
    'extensions.autoCheckUpdates': liveUpdate,
    'extensions.autoUpdate': liveUpdate,
    'gitOrchestrator.githubUpdates': liveUpdate ? 'auto' : 'off',
    'git.autofetch': false,
    'remote.SSH.configFile': path.join(dir, 'ssh.config'),
    'remote.SSH.remotePlatform': { 'git-orchestrator-fixture': 'linux' },
    'remote.SSH.useExecServer': false,
    'remote.SSH.enableDynamicForwarding': true,
    'dev.containers.copyGitConfig': false,
    'dev.containers.gitCredentialHelperConfigLocation': 'none',
    'dev.containers.dockerCredentialHelper': false,
    'dev.containers.mountWaylandSocket': false,
  };
  await fs.writeFile(path.join(user, 'User', 'settings.json'), JSON.stringify(options));
  const authority =
    protocol === 'ssh'
      ? 'ssh-remote+git-orchestrator-fixture'
      : 'attached-container+' + Buffer.from(JSON.stringify({ containerName: '/' + name })).toString('hex');
  const cp = spawn(
    binary,
    [
      '--new-window',
      '--user-data-dir',
      user,
      '--extensions-dir',
      plugins,
      '--disable-gpu',
      '--no-sandbox',
      '--skip-welcome',
      '--skip-release-notes',
      '--remote-debugging-port=0',
      '--folder-uri',
      'vscode-remote://' + authority + remotePath,
    ],
    { env, stdio: 'ignore' },
  );
  const exited = new Promise((r) => cp.once('exit', r));
  let page, browser;
  try {
    const port = await wait(
      async () => (await fs.readFile(path.join(user, 'DevToolsActivePort'), 'utf8')).split('\n')[0],
    );
    browser = await chromium.connectOverCDP('http://127.0.0.1:' + port);
    page = await wait(async () =>
      browser
        .contexts()[0]
        .pages()
        .find((p) => p.url().includes('workbench')),
    );
    await page.locator('.monaco-workbench').waitFor();
    if (protocol === 'container') {
      const dialog = page
        .getByRole('dialog')
        .filter({ hasText: 'Attaching to a container may execute arbitrary code.' });
      await dialog.getByRole('button', { name: 'Got It', exact: true }).click({ timeout: 25000 });
    }
    // The explorer sees this file only after the connection to the remote workspace is ready.
    await page.getByText('fixture.txt', { exact: true }).first().waitFor({ timeout: 90000 });
    await page.keyboard.press('Control+Shift+p');
    const input = page.locator('.quick-input-widget .monaco-inputbox input:visible').first();
    await input.fill('>Git Orchestrator: Open Git Orchestrator');
    await page
      .locator('.quick-input-widget .monaco-list-row')
      .filter({ hasText: 'Open Git Orchestrator' })
      .first()
      .waitFor();
    await input.press('Enter');
    const frame = await wait(async () => {
      for (const f of page.frames())
        if (await f.getByRole('button', { name: 'workspace', exact: true }).count()) return f;
    });
    await frame.getByRole('button', { name: 'workspace', exact: true }).click();
    await frame.getByRole('heading', { name: 'Unstaged changes 1', exact: true }).waitFor();
    if (liveUpdate) {
      const record = JSON.parse(await fs.readFile('artifacts/build-record.json', 'utf8'));
      const bundle = record.files.find((f) => f.name === 'extension/dist/extension.cjs');
      const target =
        '/home/ubuntu/.vscode-server/extensions/' +
        record.extension +
        '-' +
        record.version +
        '/dist/extension.cjs';
      await wait(
        async () =>
          (await docker('exec', containerId, 'sha256sum', target)).stdout.split(' ')[0] === bundle.sha256,
        120,
      );
      console.log('REMOTE_GITHUB_RELEASE_INSTALLED', protocol, record.version);
    }
    const count = (
      await docker(
        'exec',
        '-w',
        remotePath,
        containerId,
        'git',
        'rev-list',
        '--count',
        '--branches',
        '--remotes',
        '--tags',
        'HEAD',
      )
    ).stdout.trim();
    await frame
      .locator('.activity-calendar strong')
      .getByText(count + ' commits', { exact: true })
      .waitFor();
    console.log('REMOTE_COMMIT_CALENDAR_MATCHES_GIT ' + protocol);
    await frame.locator('.file-link .themed-file-icon.glyph').first().waitFor();
    await wait(() =>
      frame.evaluate(() =>
        [...document.fonts].some((font) => font.family.startsWith('go-file-') && font.status === 'loaded'),
      ),
    );
    console.log('REMOTE_FILE_ICON_FONT_OK ' + protocol);
    const host = await frame.locator('.remote-host').innerText();
    assert.match(host, protocol === 'ssh' ? /ssh-remote@/ : /(attached-container|dev-container)@/);
    await page.keyboard.press('Control+Shift+p');
    await input.fill('>Git Orchestrator: Open Repository Terminal');
    await page
      .locator('.quick-input-widget .monaco-list-row')
      .filter({ hasText: 'Repository Terminal' })
      .first()
      .waitFor();
    await input.press('Enter');
    const terminal = page.locator('.terminal-wrapper .xterm').last();
    await terminal.waitFor({ state: 'visible' });
    await terminal.click();
    const marker = '/tmp/' + name + '-' + protocol + '-terminal';
    await page.keyboard.type('git rev-parse --show-toplevel > ' + marker);
    await page.keyboard.press('Enter');
    await wait(
      async () => (await docker('exec', containerId, 'cat', marker)).stdout.trim() === remotePath,
      25,
    );
    await page.keyboard.type('exit');
    await page.keyboard.press('Enter');
    console.log('REMOTE_TERMINAL_CWD_OK ' + protocol);
    await frame.locator('.file-link').first().hover();
    await frame.locator('.file').getByRole('button', { name: 'Stage files', exact: true }).click();
    await page
      .getByRole('button', { name: /Execute reviewed plan/i })
      .first()
      .click();
    await frame.getByRole('heading', { name: 'Staged changes 1', exact: true }).waitFor();
    assert.equal(
      (
        await docker('exec', '-w', remotePath, containerId, 'git', 'diff', '--cached', '--name-only')
      ).stdout.trim(),
      'fixture.txt',
    );
    await frame.locator('.file-link').first().hover();
    await frame.locator('.file').getByRole('button', { name: 'Unstage files', exact: true }).click();
    await page
      .getByRole('button', { name: /Execute reviewed plan/i })
      .first()
      .click();
    await frame.getByRole('heading', { name: 'Unstaged changes 1', exact: true }).waitFor();
    await docker('exec', '-w', remotePath, containerId, 'git', 'stash', 'push', '-m', 'remote-test');
    await page.keyboard.press('Control+Shift+p');
    await input.fill('>Git Orchestrator: Refresh Repositories');
    await input.press('Enter');
    await frame.getByText('Working tree clean', { exact: true }).waitFor();
    await frame.getByRole('button', { name: 'Graph actions', exact: true }).click();
    await frame.getByRole('menuitem', { name: 'Interactive rebase', exact: true }).click();
    const field = async (title, value) => {
      const widget = page.locator('.quick-input-widget').filter({ hasText: title });
      const control = widget.locator('input').first();
      await control.fill(value);
      await control.press('Enter');
    };
    await field('Old base (excluded)', 'HEAD~1');
    await field('New base', 'HEAD~1');
    await page
      .locator('.quick-input-widget')
      .filter({ hasText: 'Preserve merge structure' })
      .locator('.monaco-list-row')
      .filter({ hasText: /^No$/ })
      .click();
    await page
      .getByRole('button', { name: /Execute reviewed plan/i })
      .first()
      .click();
    const todo = frame.getByRole('dialog').filter({ hasText: 'Edit the Git rebase todo' });
    await todo.getByRole('combobox').selectOption('reword');
    await todo.getByRole('button', { name: 'Confirm', exact: true }).click();
    const editor = frame.getByRole('dialog').filter({ hasText: 'Edit Git message' });
    await editor.getByRole('textbox').fill('reviewed in ' + protocol);
    await editor.getByRole('button', { name: 'Confirm', exact: true }).click();
    await wait(
      async () =>
        (
          await docker('exec', '-w', remotePath, containerId, 'git', 'log', '-1', '--format=%s')
        ).stdout.trim() ===
        'reviewed in ' + protocol,
    );
    await wait(
      async () =>
        !(
          await docker('exec', '-w', remotePath, containerId, 'git', 'status', '--porcelain=v2', '--branch')
        ).stdout.includes('detached'),
    );
    await docker('exec', '-w', remotePath, containerId, 'git', 'stash', 'pop');
    console.log('REMOTE_REBASE_HELPER_OK ' + protocol);
    if (process.env.GO_TEST_DISCONNECT === '1') {
      await docker('pause', containerId);
      try {
        await frame
          .getByText(/workspace host is not responding/i)
          .waitFor({ state: 'attached', timeout: 40000 });
      } finally {
        await docker('unpause', containerId);
      }
      await frame
        .getByText(/workspace host is not responding/i)
        .waitFor({ state: 'detached', timeout: 60000 });
      await frame.getByRole('heading', { name: 'Unstaged changes 1', exact: true }).waitFor();
      assert.equal(await frame.getByText(/STALE_PLAN|WRONG_TARGET/).count(), 0);
      console.log('REMOTE_RECONNECT_OK ' + protocol);
    }
    if (process.env.GO_QA_DIR)
      await page.screenshot({ path: path.join(process.env.GO_QA_DIR, protocol + '-workspace.png') });
    console.log('REMOTE_WORKSPACE_OK ' + protocol + ' ' + host.replace(/\s+/g, ' '));
  } catch (e) {
    if (page)
      console.log(
        (
          await page
            .locator('body')
            .ariaSnapshot()
            .catch(() => '')
        )
          .split('\n')
          .filter((l) => /error|connection|container|SSH|workspace|trust|install/i.test(l))
          .slice(-20)
          .join('\n')
          .slice(0, 2200),
      );
    throw e;
  } finally {
    if (browser?.isConnected())
      await (await browser.newBrowserCDPSession()).send('Browser.close').catch(() => {});
    cp.kill();
    await Promise.race([exited, delay(1500)]);
  }
}
try {
  containerId = (
    await docker(
      'run',
      '-d',
      '--rm',
      '--name',
      name,
      '--user',
      'ubuntu',
      '-p',
      '127.0.0.1::22',
      'ubuntu:24.04',
      'sleep',
      'infinity',
    )
  ).stdout.trim();
  await docker(
    'exec',
    '-u',
    '0',
    containerId,
    'sh',
    '-ec',
    'apt-get -qq update && DEBIAN_FRONTEND=noninteractive apt-get -qq install -y --no-install-recommends git git-lfs ca-certificates unzip curl procps openssh-server libatomic1 >/tmp/packages.log && mkdir -p /run/sshd && ssh-keygen -A && /usr/sbin/sshd -o PasswordAuthentication=no -o PermitRootLogin=no',
  );
  await docker('cp', path.resolve('artifacts/git-orchestrator.vsix'), containerId + ':/tmp/package.vsix');
  assert.equal(
    (await docker('exec', containerId, 'sh', '-c', 'command -v node || echo absent')).stdout.trim(),
    'absent',
  );
  const pkg = JSON.parse(await fs.readFile('package.json', 'utf8')),
    extension = pkg.publisher + '.' + pkg.name + '-' + (liveUpdate ? '0.0.1' : pkg.version);
  await docker(
    'exec',
    containerId,
    'sh',
    '-ec',
    'mkdir -p /home/ubuntu/.vscode-server/extensions /home/ubuntu/.ssh && chmod 700 /home/ubuntu/.ssh && cd /tmp && unzip -q package.vsix && mv extension "/home/ubuntu/.vscode-server/extensions/$1" && git init -b main /home/ubuntu/workspace && cd /home/ubuntu/workspace && printf "base\\n" > fixture.txt && git add fixture.txt && git config user.name Fixture && git config user.email test@example.invalid && git commit -m base && printf "history\\n" > history.txt && git add history.txt && git commit -m second && printf "change\\n" >> fixture.txt',
    'fixture',
    extension,
  );
  if (liveUpdate) {
    assert.equal(
      protocols.length,
      1,
      'Each live update test starts with one independent remote extension store',
    );
    const seed = path.join(dir, 'seed-package.json');
    await fs.writeFile(seed, JSON.stringify({ ...pkg, version: '0.0.1' }));
    await docker(
      'cp',
      seed,
      containerId + ':/home/ubuntu/.vscode-server/extensions/' + extension + '/package.json',
    );
  }
  if (process.env.GO_SERVER_ARCHIVE && process.env.GO_SERVER_COMMIT) {
    assert.match(process.env.GO_SERVER_COMMIT, /^[a-f0-9]{40}$/);
    await docker('cp', process.env.GO_SERVER_ARCHIVE, containerId + ':/tmp/server.tgz');
    await docker(
      'exec',
      containerId,
      'sh',
      '-ec',
      'dest=/home/ubuntu/.vscode-server/bin/$1; mkdir -p "$dest"; tar xzf /tmp/server.tgz --strip-components=1 -C "$dest"; mkdir -p "/home/ubuntu/.vscode-server/cli/servers/Stable-$1"; ln -s "$dest" "/home/ubuntu/.vscode-server/cli/servers/Stable-$1/server"',
      'fixture',
      process.env.GO_SERVER_COMMIT,
    );
  }
  const key = path.join(dir, 'identity');
  await exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
  await docker('cp', key + '.pub', containerId + ':/tmp/client.pub');
  await docker(
    'exec',
    containerId,
    'sh',
    '-ec',
    'install -m 600 /tmp/client.pub /home/ubuntu/.ssh/authorized_keys',
  );
  const port = (await docker('port', containerId, '22/tcp')).stdout.trim().split(':').at(-1);
  assert.match(port, /^\d+$/);
  const publicHost = (
    await docker('exec', containerId, 'cat', '/etc/ssh/ssh_host_ed25519_key.pub')
  ).stdout.trim();
  await fs.writeFile(path.join(dir, 'known_hosts'), '[127.0.0.1]:' + port + ' ' + publicHost + '\n');
  await fs.writeFile(
    path.join(dir, 'ssh.config'),
    'Host git-orchestrator-fixture\n HostName 127.0.0.1\n User ubuntu\n Port ' +
      port +
      '\n IdentityFile ' +
      key +
      '\n IdentitiesOnly yes\n UserKnownHostsFile ' +
      path.join(dir, 'known_hosts') +
      '\n StrictHostKeyChecking yes\n',
  );
  if (protocols.includes('ssh')) {
    await verifyGitTransport(key, port);
    await exec('ssh', ['-F', path.join(dir, 'ssh.config'), 'git-orchestrator-fixture', 'git', '--version'], {
      env,
      timeout: 12000,
    });
  }
  const results = [];
  for (const protocol of protocols) {
    try {
      await visit(protocol);
    } catch (e) {
      results.push(protocol + ': ' + e.message);
    }
  }
  if (results.length) throw Error(results.join('\n'));
} finally {
  if (containerId) await docker('stop', '--time', '2', containerId).catch(() => {});
  if (process.env.GO_KEEP_FIXTURE) console.log('Remote QA fixture ' + dir);
  else await fs.rm(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 });
}
