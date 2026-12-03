import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { fixture } from './fixture';
import { snapshot, identify } from '../src/repository';
import { prepare } from '../src/planner';
import { createRepo } from '../src/engine';
import { send, pushPlan } from '../src/remote';
import { Recovery } from '../src/recovery';
import { filePatch } from '../src/changes';
test('init and clone protect existing files and reconfirm target after review', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'init');
  const dir = path.join(f.dir, 'new');
  const r = await createRepo(f.g, f.journal, 'host', dir, f.root, 'main', async () => true);
  assert.equal(r?.root, dir);
  await assert.rejects(
    createRepo(f.g, f.journal, 'host', dir, undefined, 'main', async () => true),
    /NOT_EMPTY/,
  );
  const race = path.join(f.dir, 'race');
  await fs.mkdir(race);
  await assert.rejects(
    createRepo(f.g, f.journal, 'host', race, undefined, 'main', async () => {
      await fs.writeFile(path.join(race, 'owned'), 'preserve');
      return true;
    }),
    /NOT_EMPTY/,
  );
  assert.equal(await fs.readFile(path.join(race, 'owned'), 'utf8'), 'preserve');
});
test('branch, tag, upstream, fetch and pull ff-only against real bare remote', async (t) => {
  const f = await fixture(t);
  const a = await f.commit('a', 'a', 'first'),
    remote = await f.bare('origin');
  assert.equal((await f.act('remoteAdd', { name: 'origin', url: remote })).verified, true);
  assert.equal(
    (await f.act('push', { source: 'main', remote: 'origin', target: 'shared', upstream: true })).verified,
    true,
  );
  assert.equal(await f.g.text(remote, ['rev-parse', 'refs/heads/shared']), a);
  assert.equal((await f.act('fetch', { remote: 'origin', prune: true, tags: true })).verified, true);
  assert.equal(
    (await f.act('upstream', { name: 'main', remote: 'origin', target: 'shared' })).verified,
    true,
  );
  const s = await f.state();
  assert.deepEqual([s.upstream, s.ahead, s.behind], ['origin/shared', 0, 0]);
  assert.equal(
    (await f.act('pull', { remote: 'origin', source: 'shared', mode: 'ff-only' })).outcome,
    'succeeded',
  );
  await f.act('branchCreate', { name: 'b', source: 'HEAD' });
  await f.act('branchRename', { source: 'b', target: 'b2' });
  assert.equal((await f.act('branchSwitch', { name: 'b2' })).verified, true);
  await f.act('branchSwitch', { name: 'main' });
  assert.equal((await f.act('branchDelete', { name: 'b2' })).verified, true);
  await f.act('tagCreate', { name: 'v1', source: 'HEAD' });
  assert.equal((await f.act('pushTag', { remote: 'origin', source: 'v1', target: 'v1' })).verified, true);
  assert.equal((await f.act('deleteRemoteTag', { remote: 'origin', target: 'v1' })).verified, true);
  assert.equal((await f.act('tagDelete', { name: 'v1' })).verified, true);
});
test('diverged pull follows the reviewed ff-only, merge or rebase strategy', async (t) => {
  const f = await fixture(t);
  const base = await f.commit('base', 'base', 'base');
  const remote = await f.bare('team.git');
  await f.run('remote', 'add', 'origin', remote);
  await f.run('switch', '-c', 'incoming');
  const incoming = await f.commit('remote-file', 'remote', 'remote');
  await f.g.bytes(f.root, ['push', 'origin', 'incoming:refs/heads/shared'], { network: true });
  await f.run('switch', 'main');
  const local = await f.commit('local-file', 'local', 'local');
  const pull = (mode: string) => f.act('pull', { source: 'shared', remote: 'origin', mode });
  assert.notEqual((await pull('ff-only')).outcome, 'succeeded');
  assert.equal(await f.run('rev-parse', 'HEAD'), local);
  assert.equal((await pull('merge')).outcome, 'succeeded');
  assert.equal(await f.run('show', '-s', '--format=%P', 'HEAD'), local + ' ' + incoming);
  await f.run('switch', '-c', 'linear', local);
  assert.equal((await pull('rebase')).outcome, 'succeeded');
  assert.equal(await f.run('show', '-s', '--format=%P', 'HEAD'), incoming);
  assert.equal(await f.run('rev-list', '--count', base + '..HEAD'), '2');
  assert.equal(await f.run('show', 'HEAD:local-file'), 'local');
});
test('pull stops before integration if fetch observes a different remote tip', async (t) => {
  const f = await fixture(t);
  const original = await f.commit('file', 'base', 'base');
  const remote = await f.bare('moved.git');
  await f.run('remote', 'add', 'origin', remote);
  await f.g.bytes(f.root, ['push', 'origin', 'HEAD:refs/heads/shared'], { network: true });
  await f.run('switch', '-c', 'remote-writer');
  const newer = await f.commit('file', 'new upstream', 'upstream');
  await f.run('switch', 'main');
  const plan = await f.plan('pull', { remote: 'origin', source: 'shared', mode: 'rebase' });
  // A different checkout updates the server with no change to local refs or config.
  const writer = path.join(f.dir, 'external');
  await f.g.bytes(f.dir, ['clone', f.root, writer], { network: true });
  await f.g.bytes(writer, ['push', remote, newer + ':refs/heads/shared'], { network: true });
  const outcome = await f.engine.execute(plan.id, plan.token);
  assert.notEqual(outcome.outcome, 'succeeded');
  assert.equal(outcome.diagnosis?.code, 'STALE_PLAN');
  assert.equal(await f.run('rev-parse', 'HEAD'), original);
  assert.equal(await f.run('rev-parse', 'FETCH_HEAD'), newer);
});
test('separate push endpoints, partial results, fixed lease, rejected and uncertain delivery', async (t) => {
  const f = await fixture(t);
  const first = await f.commit('a', 'one', 'first'),
    good = await f.bare('ok.git'),
    bad = await f.bare('reject.git');
  await f.run('remote', 'add', 'origin', good);
  await f.run('remote', 'set-url', '--add', '--push', 'origin', good);
  await f.run('remote', 'set-url', '--add', '--push', 'origin', bad);
  const hook = path.join(bad, 'hooks', 'pre-receive');
  await fs.writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const partial = await f.act('push', { remote: 'origin', target: 'main' });
  assert.equal(partial.outcome, 'partially_completed');
  assert.deepEqual(
    partial.targets?.map((x) => x.outcome),
    ['succeeded', 'failed'],
  );
  await fs.unlink(hook);
  const retry = await f.act('push', { remote: 'origin', target: 'main' });
  assert.equal(retry.outcome, 'succeeded');
  assert.equal(retry.steps.filter((x) => x.command === 'push').length, 1);
  const next = await f.commit('a', 'next', 'next');
  const plan = await f.plan('lease', { remote: 'origin', target: 'main' });
  await f.g.bytes(good, ['update-ref', '-d', 'refs/heads/main', first]);
  const lease = await f.engine.execute(plan.id, plan.token);
  assert.equal(lease.outcome, 'partially_completed');
  assert.equal(lease.targets?.[0].expected, first);
  assert.equal(await f.g.text(bad, ['rev-parse', 'main']), next);
  const s = await f.state(),
    p = await pushPlan(f.g, s, { remote: 'origin', source: 'main', target: 'new' }, 'branch', false, false);
  const targets = await send(f.g, s, p, async (args, opts) => {
    const real = await f.g.run(f.root, args, opts);
    return { ...real, kind: 'timeout', code: null };
  });
  assert.ok(targets.every((t) => t.outcome === 'outcome_unknown' && t.observed === next && t.verified));
});
test('a rejected repository in a batch can be retried independently of the successful repository', async (t) => {
  const f = await fixture(t);
  const head = await f.commit('base', 'base', 'base');
  const otherRoot = path.join(f.dir, 'second-workspace');
  await f.g.bytes(f.dir, ['clone', f.root, otherRoot], { network: true });
  const other = await identify(f.g, 'test-host', otherRoot);
  const firstServer = await f.bare('first-server.git');
  const secondServer = await f.bare('second-server.git');
  await f.run('remote', 'add', 'team', firstServer);
  await f.g.bytes(otherRoot, ['remote', 'add', 'team', secondServer]);
  const hook = path.join(secondServer, 'hooks', 'pre-receive');
  await fs.writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const plan = async (repo: typeof f.repo) =>
    f.engine.register(
      await prepare(f.g, f.recovery, await snapshot(f.g, repo), 'push', {
        remote: 'team',
        source: 'main',
        target: 'review',
      }),
    );
  const [one, two] = await Promise.all([plan(f.repo), plan(other)]);
  const entries = await Promise.all([one, two].map((p) => f.engine.execute(p.id, p.token, 'batch-fixture')));
  assert.deepEqual(
    entries.map((e) => [e.repo, e.outcome, e.group]),
    [
      [f.repo.id, 'succeeded', 'batch-fixture'],
      [other.id, 'failed', 'batch-fixture'],
    ],
  );
  assert.equal(await f.g.text(firstServer, ['rev-parse', 'refs/heads/review']), head);
  assert.equal(
    (await f.g.run(secondServer, ['show-ref', '--verify', '--quiet', 'refs/heads/review'])).code,
    1,
  );
  await fs.unlink(hook);
  const retry = await plan(other);
  assert.equal((await f.engine.execute(retry.id, retry.token)).outcome, 'succeeded');
  assert.equal(await f.g.text(secondServer, ['rev-parse', 'refs/heads/review']), head);
  assert.equal(f.journal.entries.filter((e) => e.action === 'push' && e.repo === f.repo.id).length, 1);
});
test('merge conflict survives restart, stage result, continue and abort follow Git metadata', async (t) => {
  const f = await fixture(t);
  await f.commit('file', 'base\n', 'base');
  await f.run('switch', '-c', 'right');
  const right = await f.commit('file', 'right\n', 'right');
  await f.run('switch', 'main');
  const left = await f.commit('file', 'left\n', 'left');
  let e = await f.act('merge', { source: 'right', mode: 'no-ff' });
  assert.equal(e.outcome, 'conflicted');
  const reopened = await snapshot(f.g, await identify(f.g, 'test-host', f.root));
  assert.equal(reopened.operation, 'merge');
  assert.ok(reopened.files[0].conflict);
  await assert.rejects(f.plan('continue'), /UNRESOLVED/);
  assert.equal((await f.act('abort')).outcome, 'succeeded');
  assert.equal((await f.state()).head, left);
  e = await f.act('merge', { source: 'right', mode: 'no-ff' });
  assert.equal(e.outcome, 'conflicted');
  await f.write('file', 'resolved\n');
  await f.act('stage', { ids: [(await f.state()).files[0].id] });
  assert.equal((await f.act('continue')).outcome, 'succeeded');
  assert.equal(await f.run('log', '-1', '--format=%P'), left + ' ' + right);
});
test('interactive todo from Git, reorder, reword, fixup, drop, edit and continuation', async (t) => {
  let mode = 'rewrite';
  const f = await fixture(t, {
    todo: async (rows) =>
      mode === 'rewrite'
        ? [
            { ...rows[1], verb: 'reword' },
            rows[0],
            { ...rows[2], verb: 'fixup' },
            { ...rows[3], verb: 'drop' },
          ]
        : rows.map((r, i) => ({ ...r, verb: i ? 'pick' : 'edit' })),
    message: async () => 'reworded\n',
  });
  const base = await f.commit('base', 'a', 'base');
  for (const n of ['a', 'b', 'c', 'd']) await f.commit(n, n, n);
  const result = await f.act('interactive', { source: base, target: base });
  assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
  assert.equal(await f.run('rev-list', '--count', base + '..HEAD'), '2');
  assert.equal(await f.run('log', '--reverse', '--format=%s', base + '..HEAD'), 'reworded\na');
  assert.equal(await fs.readFile(path.join(f.root, 'c'), 'utf8'), 'c');
  await assert.rejects(fs.stat(path.join(f.root, 'd')));
  mode = 'edit';
  assert.equal((await f.act('interactive', { source: base })).outcome, 'awaiting-user');
  assert.equal((await f.state()).operation, 'rebase');
  assert.equal((await f.act('continue')).outcome, 'succeeded');
});
test('squash combines two complete trees and preserves the edited commit message', async (t) => {
  const f = await fixture(t, {
    todo: async (rows) => rows.map((r, i) => ({ ...r, verb: i === 1 ? 'squash' : 'pick' })),
    message: async () => 'combined changes\n',
  });
  const base = await f.commit('base', 'base', 'base');
  await f.commit('one', 'one', 'one');
  await f.commit('two', 'two', 'two');
  const beforeTree = await f.run('rev-parse', 'HEAD^{tree}');
  assert.equal((await f.act('interactive', { source: base })).outcome, 'succeeded');
  assert.equal(await f.run('rev-list', '--count', base + '..HEAD'), '1');
  assert.equal(await f.run('rev-parse', 'HEAD^{tree}'), beforeTree);
  assert.equal(await f.run('log', '-1', '--format=%s'), 'combined changes');
});
test('conflicted stash pop retains the selected stash and both sides in the index', async (t) => {
  const f = await fixture(t);
  await f.commit('file', 'base\n', 'base');
  await f.write('file', 'stashed\n');
  assert.equal((await f.act('stashCreate', { mode: 'tracked', message: 'preserve' })).outcome, 'succeeded');
  const saved = await f.run('rev-parse', 'refs/stash');
  await f.commit('file', 'different head\n', 'diverged');
  const entry = await f.act('stashPop', { source: 'stash@{0}' });
  assert.equal(entry.outcome, 'conflicted');
  assert.equal(await f.run('rev-parse', 'refs/stash'), saved);
  assert.equal(await f.run('show', ':2:file'), 'different head');
  assert.equal(await f.run('show', ':3:file'), 'stashed');
});
test('cherry-pick, revert, merge mainline selection and stash OID protection', async (t) => {
  const f = await fixture(t);
  const base = await f.commit('base', 'a', 'base');
  await f.run('switch', '-c', 'topic');
  const id = await f.commit('topic', 'b', 'topic');
  await f.run('switch', 'main');
  assert.equal((await f.act('cherryPick', { commits: [id] })).outcome, 'succeeded');
  assert.equal((await f.act('revert', { commits: ['HEAD'] })).outcome, 'succeeded');
  await assert.rejects(fs.stat(path.join(f.root, 'topic')));
  await f.write('untracked', 'u');
  assert.equal((await f.act('stashCreate', { mode: 'untracked', message: 'first' })).outcome, 'succeeded');
  const old = await f.plan('stashDrop', { source: 'stash@{0}' });
  await f.write('base', 'diff');
  await f.run('stash', 'push', '-m', 'second');
  assert.equal((await f.engine.execute(old.id, old.token)).outcome, 'failed');
  const popped = await f.act('stashPop', { source: 'stash@{1}', restoreIndex: true });
  assert.equal(popped.outcome, 'succeeded', JSON.stringify(popped));
  assert.equal(await fs.readFile(path.join(f.root, 'untracked'), 'utf8'), 'u');
  await f.run('clean', '-f', '--', 'untracked');
  await f.run('branch', 'side', base);
  await f.run('switch', 'side');
  await f.commit('other', 'other', 'other');
  await f.run('switch', 'main');
  await f.run('merge', '--no-ff', '--no-edit', 'side');
  await assert.rejects(f.plan('revert', { commits: ['HEAD'] }), /MAINLINE_REQUIRED/);
  assert.equal((await f.act('revert', { commits: ['HEAD'], mainline: 1 })).outcome, 'succeeded');
});
test('cherry-pick and revert conflicts use actual sequencing state for abort and continue', async (t) => {
  const f = await fixture(t);
  await f.commit('file', 'base\n', 'base');
  await f.run('switch', '-c', 'topic');
  const topic = await f.commit('file', 'topic\n', 'topic');
  await f.run('switch', 'main');
  const main = await f.commit('file', 'main\n', 'main');
  assert.equal((await f.act('cherryPick', { commits: [topic] })).outcome, 'conflicted');
  assert.equal((await f.state()).operation, 'cherry-pick');
  assert.equal((await f.act('abort')).outcome, 'succeeded');
  assert.equal((await f.state()).head, main);
  const later = await f.commit('file', 'later\n', 'later');
  assert.equal((await f.act('revert', { commits: [main] })).outcome, 'conflicted');
  assert.equal((await f.state()).operation, 'revert');
  await f.write('file', 'resolved\n');
  await f.act('stage', { ids: [(await f.state()).files[0].id] });
  assert.equal((await f.act('continue')).outcome, 'succeeded');
  assert.equal(await f.run('rev-parse', 'HEAD^'), later);
  assert.equal(await f.run('show', 'HEAD:file'), 'resolved');
});
test('worktree dirty guard and common directory serialization', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'first');
  const wt = path.join(f.dir, 'second');
  assert.equal(
    (await f.act('worktreeNew', { name: 'other', source: 'HEAD', path: wt })).outcome,
    'succeeded',
  );
  const linked = await identify(f.g, 'test-host', wt);
  assert.equal(linked.repositoryId, f.repo.repositoryId);
  await assert.rejects(f.plan('worktreeRemove', { source: f.repo.root }), /WORKTREE_UNAVAILABLE/);
  await fs.writeFile(path.join(wt, 'mine'), 'mine');
  await assert.rejects(f.plan('worktreeRemove', { source: wt }), /DIRTY_WORKTREE/);
  const a = await f.plan('branchCreate', { source: 'HEAD', name: 'one' }),
    b = f.engine.register(
      await prepare(f.g, f.recovery, await snapshot(f.g, linked), 'branchCreate', {
        source: 'HEAD',
        name: 'two',
      }),
    );
  const outcomes = await Promise.all([f.engine.execute(a.id, a.token), f.engine.execute(b.id, b.token)]);
  assert.deepEqual(
    outcomes.map((r) => r.outcome),
    ['succeeded', 'failed'],
  );
  await fs.unlink(path.join(wt, 'mine'));
  assert.equal((await f.act('worktreeRemove', { source: wt })).outcome, 'succeeded');
});
test('recovery restores bytes, index and symlinks, refuses a failed backup, clean is exact', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'original', 'first');
  await f.write('a', 'staged');
  await f.run('add', 'a');
  await f.write('a', 'work');
  await f.write('keep', 'untouched');
  const id = (await f.state()).files.find((x) => x.label === 'a')!.id;
  const e = await f.act('discard', { ids: [id] });
  assert.equal(e.outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'staged');
  assert.equal((await f.act('restoreBackup', { backup: e.recovery })).outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'work');
  assert.equal(await f.run('show', ':a'), 'staged');
  const wrong = path.join(f.dir, 'not-a-dir');
  await fs.writeFile(wrong, 'barrier');
  const recovery = new Recovery(wrong, f.g);
  await assert.rejects(recovery.capture(await f.state(), [Buffer.from('a')]));
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'work');
  await f.write('remove', 'unique');
  const removed = await f.act('clean', {
    ids: [(await f.state()).files.find((x) => x.label === 'remove')!.id],
  });
  assert.equal(removed.outcome, 'succeeded');
  await assert.rejects(fs.stat(path.join(f.root, 'remove')));
  assert.equal((await f.act('restoreBackup', { backup: removed.recovery })).outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(f.root, 'remove'), 'utf8'), 'unique');
  assert.equal(await fs.readFile(path.join(f.root, 'keep'), 'utf8'), 'untouched');
});
test('gitlinks, dirty nested submodule, scoped update, LFS pointer and unavailable binary', async (t) => {
  const f = await fixture(t);
  await f.commit('base', 'ok', 'base');
  const sub = path.join(f.dir, 'sub');
  await f.g.bytes(f.dir, ['init', '-b', 'main', sub]);
  await fs.writeFile(path.join(sub, 'child'), 'content');
  await f.g.bytes(sub, ['add', 'child']);
  await f.g.bytes(sub, [
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '-m',
    'sub',
  ]);
  await f.g.bytes(f.root, ['submodule', 'add', '--', sub, 'module'], { network: true });
  await f.run('commit', '-am', 'module');
  assert.equal((await identify(f.g, 'test-host', path.join(f.root, 'module'))).kind, 'submodule');
  await f.run('submodule', 'deinit', '--', 'module');
  assert.equal((await f.act('submoduleUpdate', { source: 'module' })).outcome, 'succeeded');
  await fs.writeFile(path.join(f.root, 'module', 'child'), 'changed');
  assert.ok((await f.state()).files.some((x) => x.sub.startsWith('S')));
  await f.write(
    'pointer',
    'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a'.repeat(64) + '\nsize 100\n',
  );
  const s = await f.state(),
    file = s.files.find((x) => x.label === 'pointer')!;
  assert.equal((await filePatch(f.g, s, file, false)).kind, 'lfs');
  if ((await f.g.run(f.root, ['lfs', 'version'])).code !== 0)
    await assert.rejects(f.plan('lfsPull', { remote: 'missing' }));
});
test('hard reset protects differing index/worktree and preserves a selectable restore', async (t) => {
  const f = await fixture(t),
    first = await f.commit('a', 'old', 'first');
  await f.commit('a', 'new', 'second');
  await f.write('a', 'index value');
  await f.run('add', 'a');
  await f.write('a', 'work value');
  const e = await f.act('reset', { source: first, mode: 'hard' });
  assert.equal(e.outcome, 'succeeded');
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'old');
  const restored = await f.act('restoreBackup', { backup: e.recovery });
  assert.equal(restored.outcome, 'succeeded');
  assert.equal(await f.run('show', ':a'), 'index value');
  assert.equal(await fs.readFile(path.join(f.root, 'a'), 'utf8'), 'work value');
});
