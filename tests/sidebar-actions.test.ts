import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture';
import { History } from '../src/history';
import { branchOptions, deletionNeedsBackup, switchParams } from '../src/branches';
import { repositoryList, updateRepositoryList } from '../src/storage';
import { githubRepository, RepositoryDetails } from '../src/repo-info';
import { stagedPatch, summarizeIndex, verifyIndex, messageForIndex } from '../src/commit-message';
import { toolbarTarget } from '../src/remote';
import { parseRequest } from '../src/protocol';

test('a branch switch scopes graph, calendar and day results to the checked out tip, with a separate all-branch view', async (t) => {
  const f = await fixture(t);
  await f.commit('base', 'start', 'Base');
  await f.run('switch', '-c', 'feature/session');
  const tip = await f.commit('feature', 'feature', 'Feature only');
  await f.run('switch', 'main');
  const main = await f.commit('main', 'main', 'Main only');
  await f.run('remote', 'add', 'origin', await f.bare('upstream.git'));
  await f.run('update-ref', 'refs/remotes/origin/topic', tip);
  await f.run('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/topic');
  let s = await f.state();
  assert.deepEqual(
    branchOptions(s).map((b) => b.name),
    ['feature/session', 'main', 'origin/topic'],
  );
  const chooseName = async () => {
    throw Error('unexpected name prompt');
  };
  let target = await switchParams(s, 'refs/remotes/origin/topic', ['origin'], chooseName);
  assert.equal((await f.act('branchSwitch', target)).outcome, 'succeeded');
  s = await f.state();
  assert.equal(s.branch, 'topic');
  assert.equal(s.upstream, 'origin/topic');
  assert.deepEqual(await switchParams(s, 'refs/remotes/origin/topic', ['origin'], chooseName), {
    name: 'topic',
  });
  target = await switchParams(s, 'refs/heads/feature/session', [], chooseName);
  assert.equal((await f.act('branchSwitch', target)).outcome, 'succeeded');
  assert.equal((await f.state()).branch, 'feature/session');
  const history = new History(f.g);
  const side = await f.state(),
    range = await history.range(side, 'branch');
  const branchRows = await history.page(side, {}, undefined, range);
  assert.equal(branchRows.length, 2);
  assert.equal(branchRows[0].oid, tip);
  assert.ok(!branchRows.some((r) => r.oid === main));
  assert.equal((await history.activity(side, undefined, range)).total, 2);
  const day = branchRows[0].authorTime.slice(0, 10);
  assert.ok(!(await history.page(side, { day }, undefined, range)).some((r) => r.oid === main));
  const allRange = await history.range(side, 'all');
  assert.ok((await history.page(side, {}, undefined, allRange)).some((r) => r.oid === main));
  assert.equal((await history.activity(side, undefined, allRange)).total, 3);
  assert.ok((await history.page(side, { day }, undefined, allRange)).some((r) => r.oid === main));
  const mainRange = await history.range(side, 'branch', 'refs/heads/main');
  assert.ok(!(await history.page(side, {}, undefined, mainRange)).some((r) => r.oid === tip));
  await f.run('update-ref', 'refs/remotes/origin/main', main);
  const other = await switchParams(
    await f.state(),
    'refs/remotes/origin/main',
    ['origin'],
    async () => 'alternate',
  );
  assert.equal(other.name, 'alternate');
  await assert.rejects(switchParams(s, 'refs/tags/main', [], chooseName), /INVALID_REF/);
});

test('creating and switching in one Git operation preserves the index, supports unborn HEAD and rejects an existing name', async (t) => {
  const f = await fixture(t);
  await f.write('draft', 'staged');
  await f.run('add', 'draft');
  await f.write('draft', 'working');
  const create = (name: string) => f.act('branchCreate', { name, switchAfterCreate: true });
  assert.equal((await create('first')).verified, true);
  assert.equal((await f.state()).branch, 'first');
  await f.run('commit', '-m', 'first commit');
  await f.run('add', 'draft');
  await f.write('draft', 'more');
  const before = await f.state();
  assert.equal((await create('team/test')).verified, true);
  const after = await f.state();
  assert.equal(after.head, before.head);
  assert.equal(after.index, before.index);
  assert.deepEqual(after.files, before.files);
  await assert.rejects(create('first'), /BRANCH_EXISTS/);
  assert.equal((await f.state()).branch, 'team/test');
});

test('local deletion distinguishes merged, unmerged and checked-out worktrees and stale targets', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'Shared');
  await f.run('branch', 'merged');
  await f.run('switch', '-c', 'test');
  const tip = await f.commit('b', 'b', 'Test only');
  await f.run('switch', 'main');
  const s = await f.state();
  assert.equal(await deletionNeedsBackup(f.g, s, 'merged'), false);
  assert.equal(await deletionNeedsBackup(f.g, s, 'test'), true);
  await assert.rejects(deletionNeedsBackup(f.g, s, 'main'), /BRANCH_IN_USE/);
  const plan = await f.plan('branchForceDelete', { name: 'test' });
  await f.run('update-ref', 'refs/heads/test', s.head!);
  assert.equal((await f.engine.execute(plan.id, plan.token)).verified, false);
  await f.run('update-ref', 'refs/heads/test', tip);
  const saveRef = f.recovery.ref.bind(f.recovery);
  f.recovery.ref = async (repo, oid) => {
    const saved = await saveRef(repo, oid);
    await f.run('update-ref', 'refs/heads/test', s.head!);
    return saved;
  };
  assert.equal((await f.act('branchForceDelete', { name: 'test' })).verified, false);
  assert.equal(await f.run('rev-parse', 'refs/heads/test'), s.head);
  f.recovery.ref = saveRef;
  await f.run('update-ref', 'refs/heads/test', tip);
  await f.run('worktree', 'add', '../linked', 'merged');
  assert.ok(branchOptions(await f.state()).find((b) => b.name === 'merged')?.checkedOut);
  await assert.rejects(deletionNeedsBackup(f.g, await f.state(), 'merged'), /BRANCH_IN_USE/);
  const removed = await f.act('branchForceDelete', { name: 'test' });
  assert.equal(removed.verified, true);
  assert.equal(await f.run('rev-parse', removed.recovery!), tip);
});

test('workspace repository visibility migrates manual roots and re-adds only the selected worktree', () => {
  const a = { root: '/a', id: 'repo-a' },
    b = { root: '/linked', id: 'repo-b' };
  const saved = new Map<string, unknown>([['roots.v1', [a.root]]]);
  const store = { get: <T>(k: string) => saved.get(k) as T | undefined, update: async () => {} };
  const list = updateRepositoryList(updateRepositoryList(repositoryList(store), b, false), a, false);
  assert.deepEqual(list, { manual: [], hidden: [b.id, a.id] });
  saved.set('repositoryList.v1', list);
  assert.deepEqual(repositoryList(store), list);
  const restored = updateRepositoryList(repositoryList(store), a, true);
  assert.deepEqual(restored, { manual: [a.root], hidden: [b.id] });
  assert.deepEqual(updateRepositoryList(restored, a, true), restored);
});

test('repository timeline has real local dates, verified user or organization ownership, and scoped GitHub credentials', async (t) => {
  const f = await fixture(t);
  const noAuth = async () => {
    throw Error('no network needed');
  };
  const local = new RepositoryDetails(noAuth, async () => {
    throw Error('no GitHub remote');
  });
  const signal = new AbortController().signal;
  const blank = await local.read(f.g, await f.state(), false, signal);
  assert.deepEqual([blank.start, blank.end, blank.ownerType], [null, null, 'unknown']);
  await f.commit('a', 'base', 'First');
  const start = await f.run('show', '-s', '--format=%ct');
  const dates = await local.read(f.g, await f.state(), false, signal);
  assert.equal(dates.source, 'git');
  assert.equal(dates.start, new Date(Number(start) * 1000).toISOString());
  assert.equal(dates.end, dates.start);
  for (const url of [
    'git@github.com:octo/repo.git',
    'ssh://git@github.com/octo/repo.git',
    'https://github.com/octo/repo/',
  ])
    assert.equal(githubRepository(url), 'octo/repo');
  for (const url of [
    'https://github.com.other.invalid/octo/repo',
    'https://github.com@example.invalid/octo/repo',
    'file:///octo/repo.git',
    'git@other.invalid:octo/repo.git',
  ])
    assert.equal(githubRepository(url), undefined);
  await f.run('remote', 'add', 'origin', 'https://github.com/octo/repo.git');
  const s = await f.state();
  for (const type of ['User', 'Organization']) {
    let calls = 0;
    const details = new RepositoryDetails(
      async () => 'fixture-token',
      async (url, init) => {
        calls++;
        assert.equal(url, 'https://api.github.com/repos/octo/repo');
        assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fixture-token');
        return Response.json({
          owner: { login: 'Octo', type },
          created_at: '2022-01-01T12:30:00Z',
          pushed_at: '2025-11-01T16:00:00Z',
        });
      },
    );
    const info = await details.read(f.g, s, false, signal);
    assert.deepEqual(info, {
      owner: 'Octo',
      ownerType: type,
      source: 'github',
      start: '2022-01-01T12:30:00.000Z',
      end: '2025-11-01T16:00:00.000Z',
    });
    await details.read(f.g, s, false, signal);
    assert.equal(calls, 1);
  }
  const limited = new RepositoryDetails(
    async (signIn) => (signIn ? 'test' : undefined),
    async (_, init) =>
      new Headers(init?.headers).has('authorization')
        ? Response.json({ owner: { login: 'Octo', type: 'User' }, created_at: null, pushed_at: null })
        : new Response('', { status: 404 }),
  );
  assert.equal((await limited.read(f.g, s, false, signal)).canSignIn, true);
  assert.equal((await limited.read(f.g, s, true, signal)).ownerType, 'User');
});

test('commit message input uses only the index, even for partial staging, and rejects a changed index', async (t) => {
  const f = await fixture(t);
  await f.commit('source.txt', 'base\n', 'Base');
  await f.write('source.txt', 'base\nstaged version\n');
  await f.run('add', 'source.txt');
  await f.write('source.txt', 'base\nunrelated worktree text\n');
  await f.write('other.txt', 'untracked content\n');
  const s = await f.state(),
    signal = new AbortController().signal;
  const patch = await stagedPatch(f.g, s, signal);
  assert.match(patch, /staged version/);
  assert.doesNotMatch(patch, /unrelated|untracked|other\.txt/);
  assert.equal(summarizeIndex(s.files, 'en'), 'Update source.txt');
  assert.match(summarizeIndex(s.files, 'tr'), /source.txt.*güncelle/);
  await verifyIndex(f.g, s, signal);
  await f.run('add', 'other.txt');
  await assert.rejects(verifyIndex(f.g, s, signal), /STALE_DIFF/);
  assert.throws(() => summarizeIndex([], 'tr'), /NO_STAGED/);
});

test('toolbar remote operations use the tracked branch; force push uses the reviewed expected OID', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'Base');
  const origin = await f.bare('server.git');
  await f.run('remote', 'add', 'origin', origin);
  await f.g.text(f.root, ['push', '-u', 'origin', 'main'], { network: true });
  let s = await f.state();
  assert.deepEqual(await toolbarTarget(f.g, s, 'fetch'), { remote: 'origin' });
  assert.deepEqual(await toolbarTarget(f.g, s, 'pull'), { remote: 'origin', source: 'main' });
  const target = await toolbarTarget(f.g, s, 'lease');
  assert.deepEqual(target, { remote: 'origin', source: 'main', target: 'main' });
  await f.commit('b', 'b', 'Second');
  await f.g.text(f.root, ['push'], { network: true });
  const expected = await f.run('rev-parse', 'HEAD');
  await f.run('reset', '--hard', 'HEAD~1');
  const result = await f.act('lease', target);
  assert.equal(result.outcome, 'succeeded');
  assert.equal(result.targets?.[0].expected, expected);
  assert.equal(await f.g.text(origin, ['rev-parse', 'main']), await f.run('rev-parse', 'HEAD'));
  await f.run('config', 'branch.main.pushRemote', 'elsewhere');
  s = await f.state();
  assert.equal(await toolbarTarget(f.g, s, 'push'), undefined);
  const base = {
    v: 1,
    id: 'req',
    type: 'act',
    repo: 'a'.repeat(64),
    snapshot: 'b'.repeat(64),
    generation: 1,
  };
  assert.throws(() => parseRequest({ ...base, action: 'reset', quick: true }), /INVALID_REQUEST/);
});

test('file icons follow parent and exact names, longest suffix, language, theme variants and icon-font glyphs', async () => {
  const { iconAssociations, fontGlyph } = await import('../src/file-icons');
  const data = {
    file: 'generic',
    fileNames: { 'config.json': 'config', 'tools/config.json': 'tools' },
    fileExtensions: { ts: 'typescript', 'd.ts': 'declaration', json: 'json-ext' },
    languageIds: { json: 'json-language', markdown: 'markdown' },
    light: { fileExtensions: { 'd.ts': 'declaration-light' } },
    highContrast: { file: 'contrast' },
  };
  const icons = iconAssociations(data);
  assert.equal(icons.specific('pkg/TOOLS/CONFIG.JSON', 'json'), 'tools');
  assert.equal(icons.specific('pkg/config.json', 'json'), 'config');
  assert.equal(icons.specific('types/app.d.ts', 'typescript'), 'declaration');
  assert.equal(icons.specific('doc', 'markdown'), 'markdown');
  assert.equal(icons.specific('settings', 'jsonc'), 'json-language');
  assert.equal(iconAssociations(data, 'light').specific('a.d.ts', ''), 'declaration-light');
  assert.equal(iconAssociations(data, 'highContrast').generic, 'contrast');
  assert.equal(fontGlyph('\\E001'), '\uE001');
});

test('a generated draft receives the staged patch and is discarded if the index changes during model generation', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'base', 'Base');
  await f.write('a', 'staged');
  await f.run('add', 'a');
  await f.write('a', 'worktree only');
  const s = await f.state(),
    signal = new AbortController().signal;
  const suggestion = await messageForIndex(f.g, s, 'tr', signal, async (patch, lang) => {
    assert.equal(lang, 'tr');
    assert.match(patch, /\+staged/);
    assert.doesNotMatch(patch, /worktree only/);
    return 'İçeriği güncelle';
  });
  assert.deepEqual(suggestion, { text: 'İçeriği güncelle', local: false });
  const offline = await messageForIndex(f.g, s, 'en', signal, async () => undefined);
  assert.deepEqual(offline, { text: 'Update a', local: true });
  await assert.rejects(
    messageForIndex(f.g, s, 'tr', signal, async () => {
      await f.run('add', 'a');
      return 'stale';
    }),
    /STALE_DIFF/,
  );
});

test('branch switch carries independent staged and unstaged changes and rejects paths changed by checkout', async (t) => {
  const f = await fixture(t);
  await f.commit('keep', 'base', 'Base');
  await f.run('switch', '-c', 'side');
  await f.commit('side', 'side data', 'Side only');
  await f.run('switch', 'main');
  await f.write('keep', 'staged');
  await f.run('add', 'keep');
  await f.write('keep', 'worktree');
  const before = await f.run('status', '--porcelain');
  assert.equal((await f.act('branchSwitch', { name: 'side' })).outcome, 'succeeded');
  assert.equal(await f.run('status', '--porcelain'), before);
  assert.equal(await f.run('show', ':keep'), 'staged');
  await f.write('side', 'local edit');
  await assert.rejects(f.plan('branchSwitch', { name: 'main' }), /SWITCH_PATH_AT_RISK/);
  assert.equal(await f.run('branch', '--show-current'), 'side');
});
