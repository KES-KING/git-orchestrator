import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fixture } from './fixture';

// The remote smoke test supplies an isolated agent, a public identity and a pinned loopback SSH host.
test('SSH-agent authentication performs an inspected push and fetch to the fixture server', async (t) => {
  const config = process.env.GO_AGENT_CONFIG;
  assert.ok(config && path.isAbsolute(config));
  const f = await fixture(t);
  const head = await f.commit('ssh.txt', 'transport', 'SSH transfer');
  await f.run('config', 'core.sshCommand', "ssh -F '" + config.replace(/'/g, "'\\''") + "'");
  const url = 'ssh://git-orchestrator-agent/home/ubuntu/network.git';
  await f.run('remote', 'add', 'team', url);
  const denied = await f.g.run(f.root, ['ls-remote', '--', url], {
    network: true,
    env: { SSH_AUTH_SOCK: path.join(f.dir, 'no-agent') },
  });
  assert.notEqual(denied.code, 0);
  assert.match(denied.err.toString(), /Permission denied \(publickey/);
  assert.equal(
    (await f.act('push', { remote: 'team', source: 'main', target: 'shared' })).outcome,
    'succeeded',
  );
  assert.equal((await f.act('fetch', { remote: 'team' })).outcome, 'succeeded');
  assert.equal(await f.run('rev-parse', 'refs/remotes/team/shared'), head);
});
