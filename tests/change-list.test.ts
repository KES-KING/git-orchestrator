import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fixture } from './fixture';
import { deletionSide, groupFiles, rangeIds, selectionRanges } from '../src/change-groups';
import { parseRequest } from '../src/protocol';
import { toolbarTarget } from '../src/remote';
import { fetchTrackingRef } from '../src/push-target';

test('Stage All includes all pages, deletions and literal pathspecs while respecting ignore rules', async (t) => {
  const f = await fixture(t);
  await f.commit('.gitignore', 'ignored.tmp\n', 'Ignore scratch');
  await f.commit('gone', 'remove', 'Delete next');
  await fs.unlink(path.join(f.root, 'gone'));
  await f.write('ignored.tmp', 'private');
  await f.write('[config].txt', 'literal');
  for (let i = 0; i < 512; i++) await f.write('item-' + String(i).padStart(3, '0'), 'value');
  const s = await f.state(),
    rows = groupFiles(s.files, 'unstaged');
  assert.equal(rows.length, 514);
  const chosen = new Set(rows.filter((_, i) => i !== 2).map((x) => x.id)),
    spans = selectionRanges(rows, chosen);
  assert.deepEqual(spans, [
    [0, 1],
    [3, 513],
  ]);
  assert.deepEqual(rangeIds(s.files, 'unstaged', spans), [...chosen]);
  assert.throws(() => rangeIds(s.files, 'unstaged', [[0, 514]]), /STALE_DIFF/);
  const msg = {
    v: 1,
    id: 'multi',
    repo: f.repo.id,
    snapshot: s.id,
    generation: s.generation,
    type: 'act',
    action: 'stage',
    side: 'unstaged',
  };
  assert.deepEqual(parseRequest({ ...msg, ranges: spans }).ranges, spans);
  for (const ranges of [
    [
      [0, 1],
      [1, 2],
    ],
    [[-1, 0]],
    [[1, 0]],
    [],
    [[0, 2.2]],
  ])
    assert.throws(() => parseRequest({ ...msg, ranges }), /INVALID_SELECTION/);
  assert.throws(() => parseRequest({ ...msg, action: 'push', ranges: spans }), /INVALID_SELECTION/);
  assert.equal((await f.act('stage', { ids: rangeIds(s.files, 'unstaged', spans) })).verified, true);
  assert.equal((await f.state()).files.filter((x) => x.staged).length, 513);
  assert.equal((await f.act('stageAll')).verified, true);
  const staged = await f.state();
  assert.equal(staged.files.filter((x) => x.staged).length, 514);
  assert.equal(staged.files.find((x) => x.label === 'gone')?.xy, 'D.');
  assert.ok(!staged.files.some((x) => x.label === 'ignored.tmp'));
  assert.equal(
    (await f.act('unstage', { ids: rangeIds(staged.files, 'staged', [[0, 513]]) })).verified,
    true,
  );
  assert.equal(groupFiles((await f.state()).files, 'unstaged').length, 514);
});
test('restore uses index or HEAD according to the deletion and preserves unrelated index entries and recreated files', async (t) => {
  const f = await fixture(t);
  const name = 'removed/[notes].bin',
    file = path.join(f.root, name),
    head = Buffer.from([0, 1, 2, 255]),
    index = Buffer.from([0, 9, 4, 128]);
  await fs.mkdir(path.dirname(file));
  await f.write(name, head);
  await f.run('add', '--', name);
  await f.run('commit', '-m', 'Base');
  await f.write('other', 'unrelated');
  await f.run('add', 'other');
  await f.write(name, index);
  await f.run('add', '--', name);
  await fs.rm(path.dirname(file), { recursive: true });
  const removed = (await f.state()).files.find((x) => x.label === name)!;
  assert.equal(deletionSide(removed), 'unstaged');
  const before = (await f.state()).index;
  assert.equal((await f.act('restoreDeleted', { ids: [removed.id] })).verified, true);
  assert.deepEqual(await fs.readFile(file), index);
  assert.equal((await f.state()).index, before);
  await f.run('rm', '-f', '--', name);
  assert.equal(deletionSide((await f.state()).files.find((x) => x.id === removed.id)!), 'staged');
  const plan = await f.plan('restoreDeleted', { ids: [removed.id] });
  await fs.mkdir(path.dirname(file), { recursive: true });
  await f.write(name, 'recreated');
  assert.equal((await f.engine.execute(plan.id, plan.token)).verified, false);
  await assert.rejects(f.plan('restoreDeleted', { ids: [removed.id] }), /RESTORE_PATH_EXISTS/);
  assert.equal(await fs.readFile(file, 'utf8'), 'recreated');
  await fs.unlink(file);
  assert.equal((await f.act('restoreDeleted', { ids: [removed.id] })).verified, true);
  assert.deepEqual(await fs.readFile(file), head);
  assert.deepEqual(
    (await f.state()).files.map((x) => x.label),
    ['other'],
  );
  await f.write('new-file', 'staged new content');
  await f.run('add', 'new-file');
  await fs.unlink(path.join(f.root, 'new-file'));
  const added = (await f.state()).files.find((x) => x.label === 'new-file')!;
  assert.equal(added.xy, 'AD');
  assert.equal((await f.act('restoreDeleted', { ids: [added.id] })).verified, true);
  assert.equal(await fs.readFile(path.join(f.root, 'new-file'), 'utf8'), 'staged new content');
});
test('partial commits hide primary push, verified delivery clears the count and unpublished branches count only outgoing commits', async (t) => {
  const f = await fixture(t);
  await f.commit('base', 'base', 'Base');
  assert.equal((await f.state()).push, undefined);
  const remote = await f.bare('origin.git');
  await f.run('remote', 'add', 'origin', remote);
  let s = await f.state();
  assert.equal(s.push?.count, 1);
  assert.equal((await f.act('push', (await toolbarTarget(f.g, s, 'push'))!)).verified, true);
  assert.equal((await f.state()).push?.count, 0);
  assert.equal((await f.state()).upstream, 'origin/main');
  await f.write('one', '1');
  await f.write('two', '2');
  await f.run('add', 'one');
  await f.act('commit', { message: 'Partial commit' });
  s = await f.state();
  assert.equal(s.ahead, 1);
  assert.equal(s.push, undefined);
  await f.act('stageAll');
  assert.equal((await f.state()).push, undefined);
  await f.act('commit', { message: 'Finish' });
  s = await f.state();
  assert.equal(s.push?.count, 2);
  assert.equal((await f.act('push', (await toolbarTarget(f.g, s, 'push'))!)).verified, true);
  assert.equal((await f.state()).ahead, 0);
  assert.equal(await f.g.text(remote, ['rev-parse', 'main']), s.head);
  await f.run('switch', '-c', 'feature/new');
  assert.equal((await f.state()).push?.count, 0);
  await f.commit('feature', 'feature', 'Feature');
  s = await f.state();
  assert.equal(s.push?.count, 1);
  assert.equal((await f.act('push', (await toolbarTarget(f.g, s, 'push'))!)).verified, true);
  assert.equal((await f.state()).upstream, 'origin/feature/new');
  assert.equal((await f.state()).push?.count, 0);
  await f.run('config', 'remote.origin.fetch', '+refs/heads/*:refs/remotes/team-mirror/*');
  await f.g.text(f.root, ['fetch', 'origin'], { network: true });
  await f.run('switch', '-c', 'custom-mapping');
  await f.commit('custom', 'custom', 'Custom fetch mapping');
  assert.equal((await f.state()).push?.count, 1);
  const upstream = await f.run('rev-parse', 'HEAD^');
  const competing = await f.run('commit-tree', 'HEAD^{tree}', '-p', upstream, '-m', 'Parallel delivery');
  await f.g.text(f.root, ['push', 'origin', competing + ':refs/heads/custom-mapping'], { network: true });
  await f.run('branch', '--set-upstream-to=team-mirror/custom-mapping', 'custom-mapping');
  s = await f.state();
  const rejected = await f.act('push', (await toolbarTarget(f.g, s, 'push'))!);
  assert.equal(rejected.outcome, 'failed');
  assert.equal((await f.state()).push?.count, 1);
  await f.run('remote', 'set-url', '--push', 'origin', await f.bare('different.git'));
  assert.equal((await f.state()).push, undefined);
  assert.equal(
    fetchTrackingRef(
      ['+refs/heads/*:refs/remotes/example/*', '^refs/heads/private/*'],
      'refs/heads/private/a',
    ),
    undefined,
  );
  await f.run('switch', '--detach');
  assert.equal((await f.state()).push, undefined);
});
test('Stage All leaves unmerged index entries intact while staging the other working files', async (t) => {
  const f = await fixture(t);
  await f.commit('both', 'base', 'Base');
  await f.run('switch', '-c', 'other');
  await f.commit('both', 'topic', 'Topic');
  await f.run('switch', 'main');
  await f.commit('both', 'main', 'Main');
  await f.g.run(f.root, ['merge', 'other']);
  const entries = await f.run('ls-files', '-u');
  await f.write('new', 'unrelated');
  assert.equal((await f.act('stageAll')).verified, true);
  assert.equal(await f.run('ls-files', '-u'), entries);
  assert.equal((await f.state()).files.find((x) => x.label === 'new')?.staged, true);
});
