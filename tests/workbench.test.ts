import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture';
import { History } from '../src/history';
import { compareTrees, fileVersions } from '../src/commit-detail';
import { identify, snapshot } from '../src/repository';
import { taskRows } from '../src/tasks';
import { PullRequests } from '../src/pull-request';
import { parseRequest } from '../src/protocol';
import path from 'node:path';
import { promises as fs } from 'node:fs';

test('calendar pages select original author days before pagination, including commits outside committer time bounds', async (t) => {
  const f = await fixture(t),
    h = new History(f.g);
  const enter = (n: number) =>
    'commit refs/heads/main\nmark :' +
    n +
    '\nauthor A <a@test> 1725141600 +0500\ncommitter C <c@test> 1704067200 +0000\ndata ' +
    String(n).length +
    '\n' +
    n +
    '\n' +
    (n > 1 ? 'from :' + (n - 1) + '\n' : '') +
    '\n';
  await f.g.bytes(f.root, ['fast-import', '--quiet'], {
    input: Array.from({ length: 211 }, (_, i) => enter(i + 1)).join('') + 'done\n',
  });
  await f.run('reset', '--hard', 'HEAD');
  const s = await f.state(),
    key = await f.run('log', '-1', '--format=%as');
  const [a, b] = await Promise.all([h.page(s, { day: key }), h.page(s, { day: key, offset: 200 })]);
  assert.equal(a.length, 200);
  assert.equal(b.length, 11);
  assert.deepEqual(
    [...a, ...b].map((c) => c.oid),
    (await f.run('log', '--topo-order', '--format=%H')).split('\n'),
  );
  assert.deepEqual(await h.page(s, { day: '1970-01-01' }), []);
  await f.run('branch', 'short', 'HEAD~207');
  const state = await f.state();
  const main = await h.range(state, 'branch'),
    short = await h.range(state, 'branch', 'refs/heads/short');
  assert.equal((await h.page(state, { day: key, offset: 200 }, undefined, main)).length, 11);
  assert.equal((await h.page(state, { day: key }, undefined, short)).length, 4);
  assert.deepEqual(await h.page(state, { offset: 200 }, undefined, short), []);
  await f.run('switch', '--detach', 'short');
  const detached = await f.state();
  assert.equal((await h.activity(detached, undefined, await h.range(detached, 'branch'))).total, 4);
  await f.run('switch', '--orphan', 'fresh');
  const unborn = await f.state(),
    blank = await h.range(unborn, 'branch');
  assert.deepEqual(await h.page(unborn, {}, undefined, blank), []);
  assert.equal((await h.activity(unborn, undefined, blank)).total, 0);
  assert.equal((await h.activity(unborn, undefined, await h.range(unborn, 'all'))).total, 211);
  const m = { v: 1, id: 'q', type: 'history', repo: f.repo.id, snapshot: s.id, generation: s.generation };
  for (const query of [{ day: '2026-02-31' }, { direction: 'both' }, { direction: 'outgoing', day: key }])
    assert.throws(() => parseRequest({ ...m, query }), /INVALID_QUERY/);
});
test('incoming and outgoing previews use opposite frozen tracking tips and saved task branches reflect linked worktrees and missing refs', async (t) => {
  const f = await fixture(t),
    h = new History(f.g);
  await f.commit('base', 'a', 'base');
  const bare = await f.bare('origin');
  await f.run('remote', 'add', 'origin', bare);
  await f.g.bytes(f.root, ['push', '-u', 'origin', 'main'], { network: true });
  await f.run('switch', '-c', 'topic');
  await f.run('branch', '--set-upstream-to=origin/main', 'topic');
  const upstream = await f.commit('incoming', 'i', 'remote only');
  await f.run('update-ref', 'refs/remotes/origin/main', upstream);
  await f.run('switch', 'main');
  const local = await f.commit('outgoing', 'o', 'local only');
  const s = await snapshot(f.g, f.repo, 1, ['refs/heads/main', 'refs/heads/topic']);
  assert.deepEqual(
    (await h.page(s, { direction: 'incoming' })).map((c) => c.oid),
    [upstream],
  );
  assert.deepEqual(
    (await h.page(s, { direction: 'outgoing' })).map((c) => c.oid),
    [local],
  );
  const task = {
    id: 'x',
    name: 'Payment',
    members: [{ repo: f.repo.id, label: 'work', ref: 'refs/heads/topic' }],
  };
  const states = new Map([[f.repo.id, s]]);
  assert.deepEqual(
    taskRows(task, states).map((r) => [r.state, r.changes, r.ahead, r.behind]),
    [['otherBranch', null, 0, 0]],
  );
  const linked = path.join(f.dir, 'linked');
  await f.run('worktree', 'add', linked, 'topic');
  await fs.writeFile(path.join(linked, 'pending.txt'), 'edit');
  const other = await identify(f.g, 'test-host', linked);
  states.set(other.id, await snapshot(f.g, other));
  assert.deepEqual(
    taskRows(task, states).map((r) => [r.target, r.state, r.changes]),
    [[other.id, 'active', 1]],
  );
  assert.equal(taskRows(task, new Map())[0].state, 'unavailable');
  assert.equal(
    taskRows({ ...task, members: [{ ...task.members[0], ref: 'refs/heads/removed' }] }, states)[0].state,
    'missingBranch',
  );
  await f.run('update-ref', '-d', 'refs/remotes/origin/main');
  const gone = await f.state();
  assert.deepEqual(await h.page(gone, { direction: 'incoming' }), []);
  assert.equal(taskRows(task, new Map([[f.repo.id, gone]]))[0].upstreamGone, true);
});
test('comparison preserves arbitrary commit order, rename paths, binary stats and exact old/new blobs', async (t) => {
  const f = await fixture(t);
  const first = await f.commit('old file', 'one\ntwo\nthree\nfour\nfive\n', 'base');
  await f.run('mv', 'old file', 'new file');
  await f.run('commit', '-m', 'rename');
  await f.write('image', Buffer.from([0, 7]));
  await f.run('add', 'image');
  await f.run('commit', '-m', 'binary');
  const last = await f.commit('new file', 'one\ntwo\nthree\nfour\nsix\n', 'modify');
  const s = await f.state(),
    diff = await compareTrees(f.g, s, first, last);
  const moved = diff.files.find((i) => i.previous === 'old file')!;
  assert.deepEqual(
    [diff.added, diff.deleted, moved.label, moved.added, moved.deleted],
    [1, 1, 'new file', 1, 1],
  );
  assert.equal(diff.files.find((i) => i.label === 'image')?.added, null);
  assert.deepEqual(
    (await fileVersions(f.g, s, last, first, moved.id)).versions.map((b) => b.toString()),
    ['one\ntwo\nthree\nfour\nfive\n', 'one\ntwo\nthree\nfour\nsix\n'],
  );
  assert.deepEqual(
    (await compareTrees(f.g, s, last, first)).files.find((i) => i.previous)?.label,
    'old file',
  );
  assert.deepEqual((await compareTrees(f.g, s, last, last)).files, []);
});
test('pull status resolves fork PRs, validates the head and combines checks at the PR SHA with legacy status', async (t) => {
  const f = await fixture(t);
  await f.commit('a', '1', 'root');
  await f.run('remote', 'add', 'origin', 'git@github.com:topic/fork.git');
  const s = await f.state(),
    urls: string[] = [];
  let block = false;
  const get: typeof fetch = async (raw) => {
    const url = new URL(String(raw));
    urls.push(url.href);
    assert.equal(url.hostname, 'api.github.com');
    const route = url.pathname;
    if (route.endsWith('/fork/pulls')) return Response.json([]);
    if (route.endsWith('/fork')) return Response.json({ parent: { full_name: 'base/project' } });
    if (route.endsWith('/project/pulls'))
      return Response.json([
        {
          number: 7,
          title: 'Pay',
          draft: true,
          head: { ref: 'main', sha: s.head, repo: { full_name: 'topic/fork' } },
        },
      ]);
    assert.ok(route.includes(s.head!));
    if (route.endsWith('check-runs'))
      return block
        ? new Response('', { status: 403 })
        : Response.json({
            total_count: 2,
            check_runs: [
              { name: 'linux', status: 'completed', conclusion: 'failure' },
              { name: 'win', status: 'queued', conclusion: null },
            ],
          });
    return Response.json({ total_count: 1, statuses: [{ context: 'legacy', state: 'success' }] });
  };
  const pr = new PullRequests(async () => undefined, get);
  const read = () => pr.read(f.g, s, false, new AbortController().signal);
  const actual = await read();
  assert.equal(actual.number, 7);
  assert.deepEqual(
    actual.checks?.map((c) => c.state),
    ['failed', 'pending', 'passed'],
  );
  assert.equal(actual.checksIncomplete, false);
  assert.equal(new URL(urls[0]).searchParams.get('head'), 'topic:main');
  const calls = urls.length;
  await read();
  assert.equal(urls.length, calls);
  block = true;
  assert.equal((await pr.read(f.g, s, true, new AbortController().signal)).checksIncomplete, true);
  await f.run('remote', 'set-url', 'origin', 'https://example.org/not/github');
  assert.equal((await read()).state, 'none');
});
