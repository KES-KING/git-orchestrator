import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { fixture } from './fixture';
import { History } from '../src/history';
import { identify, snapshot } from '../src/repository';
import { parseRequest } from '../src/protocol';

const day = (date: string) => Date.parse(date + 'T00:00:00Z') / 86400000;

test('manual graph refresh discards selected history and late cache writes, preserving other repositories', async (t) => {
  const [a, b] = await Promise.all([fixture(t), fixture(t)]);
  await Promise.all([a.commit('file', 'a', 'First repo'), b.commit('file', 'b', 'Second repo')]);
  const [first, second] = await Promise.all([a.state(), b.state()]);
  const history = new History(a.g);
  const read = (s: typeof first) => Promise.all([history.page(s), history.activity(s)] as const);
  const [secondRows, secondDays] = await read(second);
  const reading = read(first);
  history.clear(first.repo.repositoryId);
  const [lateRows, lateDays] = await reading;
  const [rows, days] = await read(first);
  assert.deepEqual(rows, lateRows);
  assert.deepEqual(days, lateDays);
  assert.notEqual(rows, lateRows);
  assert.notEqual(days, lateDays);
  history.clear(first.repo.repositoryId);
  const [again, recounted] = await read(first);
  assert.notEqual(again, rows);
  assert.notEqual(recounted, days);
  const [untouched, totals] = await read(second);
  assert.equal(untouched, secondRows);
  assert.equal(totals, secondDays);
});

test('activity counts unique reachable commits on their authored day across branches, merges, tags and detached HEAD', async (t) => {
  const f = await fixture(t),
    history = new History(f.g);
  const read = async () => history.activity(await f.state());
  const commit = (subject: string, date: string) =>
    f.g.bytes(f.root, ['commit', '--allow-empty', '-m', subject], {
      env: { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: '2026-03-01T18:00:00Z' },
    });
  assert.deepEqual(await read(), { days: [], total: 0 });
  await commit('Leap day in the author’s timezone', '2024-02-29T23:57:00-08:00');
  assert.deepEqual(await read(), { days: [[day('2024-02-29'), 1]], total: 1 });
  await f.run('switch', '-c', 'side');
  await commit('Same day in a different timezone', '2024-02-29T04:00:00+09:00');
  await f.run('tag', '-a', 'marked', '-m', 'tag');
  await f.run('switch', 'main');
  await commit('Main', '2024-03-02T10:00:00Z');
  await f.g.bytes(f.root, ['merge', '--no-ff', 'side', '-m', 'merge'], {
    env: { GIT_AUTHOR_DATE: '2024-03-02T15:00:00Z', GIT_COMMITTER_DATE: '2024-03-02T15:00:00Z' },
  });
  await f.run('switch', '--detach', 'HEAD');
  await commit('Detached tip', '2025-09-14T12:00:00Z');
  const saved = await f.state();
  const tree = await f.run('rev-parse', 'HEAD^{tree}');
  const object = async (subject: string) =>
    f.g.text(f.root, ['commit-tree', tree, '-m', subject], {
      env: { GIT_AUTHOR_DATE: '2023-12-01T08:00:00Z', GIT_COMMITTER_DATE: '2026-01-01T00:00:00Z' },
    });
  await f.run('update-ref', 'refs/remotes/origin/old', await object('Remote only'));
  await f.run('tag', '-a', 'tag-only', await object('Tag only'), '-m', 'tag only');
  await f.run('update-ref', 'refs/orchestrator/hidden', await object('Internal'));
  assert.deepEqual(await history.activity(saved), {
    days: [
      [day('2024-02-29'), 2],
      [day('2024-03-02'), 2],
      [day('2025-09-14'), 1],
    ],
    total: 5,
  });
  const complete = await read();
  assert.deepEqual(complete, {
    days: [
      [day('2023-12-01'), 2],
      [day('2024-02-29'), 2],
      [day('2024-03-02'), 2],
      [day('2025-09-14'), 1],
    ],
    total: 7,
  });
  const original = await f.state();
  await f.write('draft.txt', 'unrelated edit');
  await f.run('add', 'draft.txt');
  const staged = await f.state();
  assert.notEqual(staged.id, original.id);
  assert.equal(staged.historyId, original.historyId);
  assert.strictEqual(await history.activity(staged), complete);
  await assert.rejects(history.activity(staged, AbortSignal.abort()));
});

test('deepening an existing shallow clone changes calendar bounds even with identical refs and HEAD', async (t) => {
  const f = await fixture(t);
  for (const date of ['2019-11-14', '2020-05-20', '2023-09-13'])
    await f.g.bytes(f.root, ['commit', '--allow-empty', '-m', date], {
      env: { GIT_AUTHOR_DATE: date + 'T12:00:00Z', GIT_COMMITTER_DATE: date + 'T12:00:00Z' },
    });
  const clone = path.join(f.dir, 'shallow');
  await f.g.bytes(f.dir, ['clone', '--depth=1', pathToFileURL(f.root).href, clone], { network: true });
  const repo = await identify(f.g, 'fixture', clone),
    history = new History(f.g);
  const one = await snapshot(f.g, repo);
  assert.deepEqual(await history.activity(one), { days: [[day('2023-09-13'), 1]], total: 1 });
  await f.g.bytes(clone, ['fetch', '--deepen=1', 'origin'], { network: true });
  const two = await snapshot(f.g, repo);
  assert.deepEqual(two.historyTips, one.historyTips);
  assert.notEqual(two.historyId, one.historyId);
  assert.equal((await history.activity(two)).days[0][0], day('2020-05-20'));
  await f.g.bytes(clone, ['fetch', '--unshallow', 'origin'], { network: true });
  const all = await snapshot(f.g, repo);
  assert.equal(all.repo.shallow, false);
  assert.equal((await history.activity(all)).total, 3);
  const request = {
    v: 1,
    id: 'activity-1',
    type: 'activity',
    repo: repo.id,
    snapshot: all.id,
    generation: all.generation,
    historyId: all.historyId,
  };
  assert.equal(parseRequest(request).historyId, all.historyId);
  assert.throws(() => parseRequest({ ...request, historyId: 'not-a-history-id' }), /INVALID_REQUEST/);
});
