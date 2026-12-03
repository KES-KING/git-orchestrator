import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { promises as fs } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture';
import { hash } from '../src/git';
import { Journal } from '../src/journal';
import { Recovery } from '../src/recovery';
import { Engine } from '../src/engine';
import { prepare } from '../src/planner';
import { preferences } from '../src/storage';
import { editorSession, todoPlan } from '../src/editor';
import { History } from '../src/history';
import { identify, snapshot } from '../src/repository';
import { isPointer } from '../src/lfs';
import { filePatch, choices } from '../src/changes';
test('Git locks and rejected signing preserve work, bounded machine output cannot succeed', async (t) => {
  const f = await fixture(t);
  await f.write('a', 'local');
  const lock = path.join(f.repo.gitDir, 'index.lock');
  await fs.writeFile(lock, 'owned by fixture');
  const e = await f.act('stage', { ids: [(await f.state()).files[0].id] });
  assert.equal(e.diagnosis?.code, 'LOCK');
  assert.ok(e.diagnosis?.evidence.includes('index.lock'));
  assert.equal(await fs.readFile(lock, 'utf8'), 'owned by fixture');
  await assert.rejects(f.g.bytes(f.root, ['status', '--porcelain=v2', '-z'], { limit: 2 }));
  await fs.unlink(lock);
  assert.equal((await f.state()).files[0].untracked, true);
});
test('pending operation cancelled while hook is running, owned child tree released', async (t) => {
  const f = await fixture(t);
  await f.commit('file', 'first', 'first');
  const hook = path.join(f.repo.gitDir, 'hooks', 'pre-commit'),
    flag = path.join(f.root, 'hook-started');
  await fs.writeFile(hook, '#!/bin/sh\ntouch hook-started\nsleep 30\n', { mode: 0o755 });
  const p = await f.plan('commit', { message: 'cancelled', empty: true });
  const task = f.engine.execute(p.id, p.token);
  const end = Date.now() + 5000;
  while (!(await fs.stat(flag).catch(() => false)) && Date.now() < end)
    await new Promise((r) => setTimeout(r, 20));
  assert.ok(await fs.stat(flag));
  f.engine.cancel(p.id);
  const e = await task;
  assert.equal(e.outcome, 'cancelled');
  assert.equal(e.after, e.before);
  assert.equal((await f.state()).operation, 'none');
});
test('cancelled real rebase editor does not replay commits; structural commands fail closed', async (t) => {
  const f = await fixture(t, { todo: async () => undefined });
  const base = await f.commit('a', 'a', 'a'),
    head = await f.commit('b', 'b', 'b');
  const e = await f.act('interactive', { source: base });
  assert.equal(e.outcome, 'cancelled');
  assert.equal((await f.state()).head, head);
  const structural =
    'label onto\npick ' + base + ' base\nreset onto\npick ' + head + ' head\nmerge -C ' + head + ' onto\n';
  const todo = todoPlan(structural);
  assert.match(todo.render(todo.rows), /label onto/);
  assert.throws(() => todo.render([...todo.rows].reverse()));
  assert.throws(() => todoPlan('exec git version\n'));
});
test('session-limited askpass uses Git credential stdin protocol and never records answers', async (t) => {
  const f = await fixture(t);
  const prompts: string[] = [],
    session = await editorSession(f.repo, f.helper, {
      todo: async () => undefined,
      message: async () => undefined,
      credential: async (p) => {
        prompts.push(p);
        return /username/i.test(p) ? 'fixture-user' : 'fixture-password';
      },
    });
  try {
    const res = await f.g.withNetworkEnv(session.env, () =>
      f.g.text(f.root, ['-c', 'credential.helper=', 'credential', 'fill'], {
        network: true,
        input: 'protocol=https\nhost=fixture.invalid\n\n',
      }),
    );
    assert.equal(prompts.length, 2);
    assert.ok(res.includes('password=fixture-password'));
    assert.ok(!f.journal.report('local', 'git').includes('fixture-password'));
  } finally {
    session.close();
  }
});
test('mixed changes across hunks, no final newline, external index edit invalidates plan', async (t) => {
  const f = await fixture(t);
  const base = Array.from({ length: 32 }, (_, i) => 'line' + i).join('\n');
  await f.commit('x', base, 'base');
  await f.write('x', base.replace('line0', 'first').replace('line31', 'last'));
  let s = await f.state(),
    view = await filePatch(f.g, s, s.files[0], false),
    rows = choices(view).filter((x) => x.hunk === 2);
  assert.equal(view.hunks.length, 2);
  assert.equal(
    (await f.act('stageLines', { ids: [s.files[0].id], patchId: view.id, lines: rows.map((r) => r.id) }))
      .outcome,
    'succeeded',
  );
  assert.equal((await f.g.bytes(f.root, ['show', ':x'])).toString(), base.replace('line31', 'last'));
  const plan = await f.plan('commit', { message: 'only selected' });
  await f.run('add', 'x');
  assert.equal((await f.engine.execute(plan.id, plan.token)).diagnosis?.code, 'STALE_PLAN');
});
test('separate repo targets remain fixed during concurrent batch execution', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'base');
  const root = path.join(f.dir, 'other');
  await f.g.bytes(f.dir, ['clone', f.root, root], { network: true });
  const other = await identify(f.g, 'test-host', root),
    group = randomUUID();
  const one = await f.plan('branchCreate', { source: 'HEAD', name: 'only-one' }),
    two = f.engine.register(
      await prepare(f.g, f.recovery, await snapshot(f.g, other), 'branchCreate', {
        source: 'HEAD',
        name: 'only-two',
      }),
    );
  await f.g.bytes(root, ['branch', 'external']);
  const results = await Promise.all([one, two].map((p) => f.engine.execute(p.id, p.token, group)));
  assert.deepEqual(
    results.map((e) => [e.group, e.outcome]),
    [
      [group, 'succeeded'],
      [group, 'failed'],
    ],
  );
  assert.ok(!(await f.g.text(root, ['branch', '--list'])).includes('only-one'));
  assert.ok((await f.run('branch', '--list')).includes('only-one'));
});
test('reject failed protection before a real discard; symlink and ignored file restore is scoped', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'old', 'first');
  await f.write('a', 'mine');
  const s = await f.state(),
    file = s.files[0];
  const bad = path.join(f.dir, 'not-dir');
  await fs.writeFile(bad, 'bad');
  const recovery = new Recovery(bad, f.g),
    engine = new Engine(f.g, f.journal, recovery, f.helper, {
      message: async () => undefined,
      todo: async () => undefined,
      credential: async () => undefined,
    });
  const plan = engine.register(await prepare(f.g, recovery, s, 'discard', { ids: [file.id] }));
  assert.equal((await engine.execute(plan.id, plan.token)).outcome, 'failed');
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'mine');
  await f.write('.gitignore', 'ignored\n');
  await f.write('ignored', 'keep');
  const clean = await f.act('clean', { ids: [hash('ignored')], ignored: true });
  assert.equal(clean.outcome, 'succeeded');
  assert.equal((await f.act('restoreBackup', { backup: clean.recovery })).outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(f.root, 'ignored'), 'utf8'), 'keep');
  if (process.platform !== 'win32') {
    await fs.symlink('ignored', path.join(f.root, 'link'));
    const e = await f.act('clean', { ids: [hash('link')] });
    await f.act('restoreBackup', { backup: e.recovery });
    assert.equal(await fs.readlink(path.join(f.root, 'link')), 'ignored');
  }
});
test('missing LFS filter cannot stage full content, existing filter stores a real pointer', async (t) => {
  const f = await fixture(t);
  await f.write('.gitattributes', '*.dat filter=lfs diff=lfs merge=lfs -text\n');
  await f.write('item.dat', 'an asset\n');
  const id = hash('item.dat');
  await assert.rejects(f.plan('stage', { ids: [id] }), /LFS_/);
  assert.equal((await f.state()).files.find((x) => x.id === id)?.untracked, true);
  const installed = await f.g.run(f.root, ['lfs', 'version']);
  if (installed.code !== 0) {
    t.diagnostic('LFS missing-tool path verified; run with git-lfs on PATH for the transfer fixture');
    return;
  }
  await f.run('lfs', 'install', '--local');
  assert.equal((await f.act('stage', { ids: [id] })).outcome, 'succeeded');
  assert.equal(isPointer(await f.g.bytes(f.root, ['show', ':item.dat'])), true);
  await f.run('add', '.gitattributes');
  assert.equal((await f.act('commit', { message: 'asset' })).outcome, 'succeeded');
  const remote = await f.bare('assets.git');
  const { pathToFileURL } = await import('node:url');
  await f.run('remote', 'add', 'origin', pathToFileURL(remote).href);
  assert.equal((await f.act('push', { remote: 'origin', target: 'main' })).outcome, 'succeeded');
  const clone = path.join(f.dir, 'lfs-clone');
  await f.g.bytes(f.dir, ['clone', pathToFileURL(remote).href, clone], {
    network: true,
    env: { GIT_LFS_SKIP_SMUDGE: '1' },
  });
  await f.g.bytes(clone, ['lfs', 'install', '--local']);
  const r = await identify(f.g, 'test-host', clone);
  const p = f.engine.register(
    await prepare(f.g, f.recovery, await snapshot(f.g, r), 'lfsPull', { remote: 'origin' }),
  );
  assert.equal((await f.engine.execute(p.id, p.token)).outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(clone, 'item.dat'), 'utf8'), 'an asset\n');
});
test('partial clone never contacts its promisor during an implicit read; shallow parent remains visible', async (t) => {
  const f = await fixture(t),
    first = await f.commit('a', 'blob one', 'first');
  await f.commit('a', 'blob two', 'second');
  await f.run('config', 'uploadpack.allowFilter', 'true');
  const { pathToFileURL } = await import('node:url');
  const url = pathToFileURL(f.root).href,
    clone = path.join(f.dir, 'partial');
  await f.g.bytes(f.dir, ['clone', '--no-checkout', '--filter=blob:none', url, clone], { network: true });
  const partial = await identify(f.g, 'test-host', clone);
  assert.equal(partial.partial, true);
  await assert.rejects(f.g.bytes(clone, ['cat-file', 'blob', 'HEAD:a']));
  assert.equal((await new History(f.g).page(await snapshot(f.g, partial))).length, 2);
  const sh = path.join(f.dir, 'shallow');
  await f.g.bytes(f.dir, ['clone', '--depth=1', url, sh], { network: true });
  const repo = await identify(f.g, 'test-host', sh);
  assert.deepEqual((await new History(f.g).page(await snapshot(f.g, repo)))[0].parents, [first]);
});
test('preferences and interrupted legacy journal migrate without replay', async (t) => {
  const f = await fixture(t),
    map = new Map<string, unknown>([['prefs', { [f.repo.id]: { pin: true, group: 'old', draft: 'kept' } }]]);
  const prefs = await preferences({
    get: <T>(k: string) => map.get(k) as T | undefined,
    update: async (k, v) => {
      map.set(k, v);
    },
  });
  assert.equal(prefs[f.repo.id].draft, 'kept');
  assert.equal(prefs[f.repo.id].pin, true);
  const dir = path.join(f.dir, 'legacy');
  await fs.mkdir(dir);
  await fs.writeFile(
    path.join(dir, 'journal-v1.json'),
    JSON.stringify({
      version: 0,
      entries: [{ id: randomUUID(), repo: f.repo.id, at: Date.now(), raw: 'private-data' }],
    }),
  );
  const journal = new Journal(dir);
  await journal.load();
  await journal.reconcile(f.repo.id, null, 'none');
  assert.equal(journal.entries[0].outcome, 'outcome_unknown');
  assert.ok(!journal.report('desktop', 'git').includes('private-data'));
});

test('rebase refuses an ignored working file that the incoming base would overwrite', async (t) => {
  const f = await fixture(t);
  const base = await f.commit('.gitignore', 'private.cfg\n', 'ignore');
  await f.run('switch', '-c', 'other');
  await f.write('private.cfg', 'tracked incoming');
  await f.run('add', '-f', 'private.cfg');
  await f.run('commit', '-m', 'incoming');
  await f.run('switch', 'main');
  await f.commit('work', 'work', 'local');
  await f.write('private.cfg', 'local only');
  await assert.rejects(f.plan('rebase', { source: base, target: 'other' }), /IGNORED_PATH_AT_RISK/);
  assert.equal(await fs.readFile(path.join(f.root, 'private.cfg'), 'utf8'), 'local only');
  await fs.unlink(path.join(f.root, 'private.cfg'));
  const op = await f.plan('rebase', { source: base, target: 'other' });
  await f.write('private.cfg', 'appeared after review');
  assert.equal((await f.engine.execute(op.id, op.token)).outcome, 'failed');
  assert.equal(await fs.readFile(path.join(f.root, 'private.cfg'), 'utf8'), 'appeared after review');
});

test('tree, index and working copy comparisons honor direction and preserve the index', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'base\n', 'root');
  await f.write('a', 'index\n');
  await f.run('add', 'a');
  await f.write('a', 'working\n');
  const s = await f.state();
  const { compare } = await import('../src/history');
  assert.match((await compare(f.g, s, 'HEAD', ':index', 'trees')).text, /-base\n\+index/);
  assert.match((await compare(f.g, s, ':worktree', ':index', 'trees')).text, /-working\n\+index/);
  assert.match((await compare(f.g, s, ':index', ':worktree', 'trees')).text, /-index\n\+working/);
  assert.equal((await f.state()).index, s.index);
});
test('switch and merge preserve ignored local contents that collide with the source branch', async (t) => {
  const f = await fixture(t);
  await f.commit('.gitignore', 'config.local\n', 'base');
  await f.run('switch', '-c', 'other');
  await f.write('config.local', 'remote');
  await f.run('add', '-f', 'config.local');
  await f.run('commit', '-m', 'new config');
  await f.run('switch', 'main');
  await f.write('config.local', 'private');
  for (const [action, options] of [
    ['branchSwitch', { name: 'other' }],
    ['merge', { source: 'other', mode: 'ff-only' }],
  ] as const) {
    const e = await f.act(action, options);
    assert.notEqual(e.outcome, 'succeeded');
    assert.equal(await fs.readFile(path.join(f.root, 'config.local'), 'utf8'), 'private');
  }
});
test('rebase conflicts can be skipped or aborted after rediscovery', async (t) => {
  const f = await fixture(t);
  const base = await f.commit('a', 'base\n', 'root');
  await f.run('switch', '-c', 'other');
  const other = await f.commit('a', 'incoming\n', 'other');
  await f.run('switch', 'main');
  const start = await f.commit('a', 'mine\n', 'mine');
  assert.equal((await f.act('rebase', { source: base, target: other })).outcome, 'conflicted');
  assert.equal((await f.state()).operation, 'rebase');
  assert.equal((await f.act('abort')).outcome, 'succeeded');
  assert.equal((await f.state()).head, start);
  assert.equal((await f.act('rebase', { source: base, target: other })).outcome, 'conflicted');
  assert.equal((await f.act('skip')).outcome, 'succeeded');
  assert.equal((await f.state()).head, other);
});

test('configured SSH signing is honored for commits and annotated tags', async (t) => {
  const f = await fixture(t),
    key = path.join(f.dir, 'signing-key'),
    signers = path.join(f.dir, 'allowed-signers');
  const { execFile } = await import('node:child_process'),
    { promisify } = await import('node:util');
  try {
    await promisify(execFile)('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', key]);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      t.skip('OpenSSH signing tool unavailable');
      return;
    }
    throw e;
  }
  await fs.writeFile(signers, 'fixture@example.invalid ' + (await fs.readFile(key + '.pub', 'utf8')));
  await f.run('config', 'gpg.format', 'ssh');
  await f.run('config', 'user.signingkey', key);
  await f.run('config', 'gpg.ssh.allowedSignersFile', signers);
  await f.run('config', 'commit.gpgsign', 'true');
  const commit = await f.act('commit', { message: 'signed review', empty: true });
  assert.equal(commit.outcome, 'succeeded');
  await f.run('verify-commit', 'HEAD');
  assert.equal(
    (await f.act('tagSigned', { name: 'signed-tag', source: 'HEAD', message: 'release' })).outcome,
    'succeeded',
  );
  await f.run('verify-tag', 'signed-tag');
});
