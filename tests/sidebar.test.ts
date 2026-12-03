import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fixture } from './fixture';
import { History } from '../src/history';
import { commitDetail, introducedCommits, historicalFile } from '../src/commit-detail';
import { graphLayout } from '../webview/graph';
import { parseRequest } from '../src/protocol';
import { identify, snapshot } from '../src/repository';

test('a three-parent merge reports actual incoming commits, current branches and per-parent file versions', async (t) => {
  const f = await fixture(t);
  const root = await f.commit('root', 'root\n', 'Root');
  await f.run('switch', '-c', 'first');
  const one = await f.commit('one', 'one\n', 'First feature');
  await f.run('switch', 'main');
  await f.run('switch', '-c', 'second');
  const two = await f.commit('two', 'two\n', 'Second feature');
  await f.run('switch', 'main');
  const main = await f.commit('main', 'main\n', 'Main');
  await f.run('merge', '--no-ff', 'first', 'second', '-m', 'Integrate features', '-m', 'Both feature lines.');
  const merge = await f.run('rev-parse', 'HEAD');
  await f.run('branch', '-d', 'first', 'second');
  await f.run('update-ref', 'refs/remotes/origin/main', merge);
  const s = await f.state();
  const d = await commitDetail(f.g, s, merge);
  assert.deepEqual(d.parents, [main, one, two]);
  assert.equal(d.parent, main);
  assert.deepEqual(d.branches, ['refs/heads/main', 'refs/remotes/origin/main']);
  assert.equal(d.author, 'Fixture');
  assert.ok(d.committerEmail);
  assert.ok(d.authorTime);
  assert.match(d.message, /Both feature lines/);
  assert.deepEqual(
    d.files.map((f) => f.label),
    ['one', 'two'],
  );
  assert.deepEqual(
    new Set((await introducedCommits(f.g, s, merge, 0)).map((c) => c.oid)),
    new Set([one, two]),
  );
  const relative = await commitDetail(f.g, s, merge, one);
  assert.deepEqual(
    relative.files.map((f) => f.label),
    ['main', 'two'],
  );
  const file = await historicalFile(f.g, s, merge, one, relative.files[0].id);
  assert.deepEqual(
    file.versions.map((b) => b.toString()),
    ['', 'main\n'],
  );
  await assert.rejects(historicalFile(f.g, s, merge, main, relative.files[0].id), /STALE_DIFF/);
  await assert.rejects(commitDetail(f.g, s, merge, root), /INVALID_PARENT/);
  assert.deepEqual(
    (await commitDetail(f.g, s, root)).files.map((f) => f.label),
    ['root'],
  );
  assert.deepEqual(await introducedCommits(f.g, s, merge, 200), []);
  await f.run('switch', '-c', 'ff');
  const tip = await f.commit('fast', 'fast', 'Fast forward');
  await f.run('switch', 'main');
  await f.run('merge', '--ff-only', 'ff');
  assert.deepEqual(await introducedCommits(f.g, await f.state(), tip, 0), []);
});

test('history appends across 200 rows without losing the first-parent lane or exposing internal refs', async (t) => {
  const f = await fixture(t);
  const rows = ['feature', 'other'].map((n) => ({ oid: n, parents: ['base'] }));
  const render = graphLayout([...rows, { oid: 'base', parents: [] }], false, false);
  assert.ok(render[1].edges.some((e) => e.from !== e.to));
  assert.ok(render[2].incoming);
  const converged = graphLayout(
    [
      { oid: 'merge', parents: ['main', 'side'] },
      { oid: 'side', parents: ['base'] },
      { oid: 'main', parents: ['base'] },
      { oid: 'base', parents: [] },
    ],
    false,
    false,
  );
  assert.equal(converged.at(-1)!.color, converged[0].color);
  assert.ok(converged.every((r) => r.edges.every((e) => e.from >= 0 && e.to >= 0)));
  const imports = [];
  for (let i = 0; i < 205; i++)
    imports.push(
      'commit refs/heads/main\ncommitter Fixture <fixture@example.invalid> ' +
        (1600000000 + i) +
        ' +0000\ndata ' +
        String('c' + i).length +
        '\nc' +
        i +
        '\n\n',
    );
  await f.g.bytes(f.root, ['fast-import', '--quiet'], {
    input: imports.join('') + 'done\n',
  });
  const s = await f.state(),
    history = new History(f.g);
  const page = await history.page(s),
    tail = await history.page(s, { offset: 200 });
  assert.equal(page.length, 200);
  assert.equal(tail.length, 5);
  assert.deepEqual(page.at(-1)!.parents, [tail[0].oid]);
  const early = graphLayout(page, true, false),
    all = graphLayout([...page, ...tail], false, false);
  assert.deepEqual(early, all.slice(0, 200));
  assert.ok(all[200].incoming);
  const boundary = graphLayout([page[0]], false, true);
  assert.ok(boundary[0].edges[0].boundary);
  await f.run('update-ref', 'refs/git-orchestrator/recovery/test', page[0].oid);
  assert.ok(!(await history.page(await f.state()))[0].refs.some((v) => v.includes('recovery')));
  assert.ok(page[0].refs.includes('HEAD'));
});

test('detail messages accept SHA-1 and SHA-256 identities and scope historical file selection', () => {
  const base = {
    v: 1,
    id: 'request',
    repo: '0'.repeat(64),
    snapshot: '1'.repeat(64),
    generation: 2,
  };
  for (const n of [40, 64])
    assert.equal(parseRequest({ ...base, type: 'commitDetail', ref: 'a'.repeat(n) }).type, 'commitDetail');
  assert.throws(() => parseRequest({ ...base, type: 'commitDetail', ref: 'HEAD' }), /INVALID_OID/);
  assert.throws(
    () =>
      parseRequest({
        ...base,
        type: 'merged',
        ref: 'a'.repeat(40),
        offset: -1,
      }),
    /INVALID_PAGE/,
  );
  assert.throws(
    () =>
      parseRequest({
        ...base,
        type: 'act',
        action: 'historyDiff',
        ref: 'a'.repeat(40),
        selection: [],
      }),
    /INVALID_SELECTION/,
  );
});

test('a SHA-256 repository shows its full commit identities and both versions of a renamed file', async (t) => {
  const f = await fixture(t);
  const dir = path.join(f.dir, 'sha256');
  await f.g.text(f.dir, ['init', '--object-format=sha256', '-b', 'main', dir]);
  const run = (...args: string[]) => f.g.text(dir, args);
  const commit = (subject: string) =>
    run('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '-m', subject);
  await fs.writeFile(path.join(dir, 'old.txt'), 'renamed contents\n');
  await run('add', '--', 'old.txt');
  await commit('Create file');
  const parent = await run('rev-parse', 'HEAD');
  await run('mv', 'old.txt', 'new.txt');
  await commit('Rename file');
  const s = await snapshot(f.g, await identify(f.g, 'test-host', dir));
  const [tip] = await new History(f.g).page(s);
  assert.equal(tip.oid.length, 64);
  const detail = await commitDetail(f.g, s, tip.oid);
  assert.deepEqual(detail.parents, [parent]);
  const [file] = detail.files;
  assert.deepEqual([file.previous, file.label, file.status], ['old.txt', 'new.txt', 'R100']);
  const { versions } = await historicalFile(f.g, s, tip.oid, parent, file.id);
  assert.deepEqual(
    versions.map((bytes) => bytes.toString()),
    ['renamed contents\n', 'renamed contents\n'],
  );
});
