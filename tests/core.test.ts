import test from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'node:path';
import { promises as fs } from 'node:fs';
import { fixture } from './fixture';
import { Git, hash, redact } from '../src/git';
import { identify, discover } from '../src/repository';
import { filePatch, choices, readVersion } from '../src/changes';
import { prepare } from '../src/planner';
import { History, compare } from '../src/history';
import { parseRequest } from '../src/protocol';
import { Journal } from '../src/journal';
import { diagnose } from '../src/diagnostics';
import { todoPlan } from '../src/editor';
test('workspace trust, strict IPC, target, one-use review and stale refs', async (t) => {
  const f = await fixture(t);
  await assert.rejects(new Git(f.g.binary, () => false).bytes(f.root, ['version']), /UNTRUSTED/);
  assert.throws(() =>
    parseRequest({
      type: 'act',
      id: 'q',
      v: 1,
      repo: '',
      snapshot: '',
      generation: 1,
      action: 'stage',
      cwd: '/tmp',
    }),
  );
  assert.throws(() => parseRequest({ type: 'constructor', id: 'q', v: 1 }));
  await f.commit('a', 'one', 'first');
  const plan = await f.plan('branchCreate', { source: 'HEAD', name: 'topic' });
  await assert.rejects(f.engine.execute(plan.id, 'invalid'));
  await f.run('branch', 'external');
  const e = await f.engine.execute(plan.id, plan.token);
  assert.equal(e.diagnosis?.code, 'STALE_PLAN');
  await assert.rejects(f.engine.execute(plan.id, plan.token));
  assert.equal(
    (await f.state()).refs.some((r) => r.name.endsWith('/topic')),
    false,
  );
});
test('discovery deduplicates symlinks, nested, linked, bare and host identity', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'a');
  await f.g.bytes(f.root, ['init', '-b', 'nested', 'nested']);
  const wt = path.join(f.dir, 'linked');
  await f.run('worktree', 'add', '-b', 'linked', wt);
  await f.bare('bare.git');
  const roots = [f.dir, f.root];
  if (process.platform !== 'win32') {
    await fs.symlink(f.root, path.join(f.dir, 'alias'));
    roots.push(path.join(f.dir, 'alias'));
  }
  const found = await discover(f.g, 'test-host', roots, 3, []);
  assert.equal(found.length, 4);
  const linked = found.find((r) => r.kind === 'worktree')!;
  assert.equal(linked.repositoryId, f.repo.repositoryId);
  assert.notEqual(linked.id, f.repo.id);
  assert.equal((await identify(f.g, 'other', f.root)).id === f.repo.id, false);
  const bare = found.find((r) => r.kind === 'bare')!;
  assert.equal(bare.worktreeId, null);
  const { snapshot } = await import('../src/repository');
  await assert.rejects(
    prepare(f.g, f.recovery, await snapshot(f.g, bare), 'commit', { message: 'x' }),
    /WORKTREE_REQUIRED/,
  );
});
test('literal path bytes, unborn unstage and duplicate stage states', async (t) => {
  const f = await fixture(t);
  const names =
    process.platform === 'win32'
      ? ['İ boş.txt', '-opt', 'keep']
      : ['İ boş\t\n.txt', '-opt', 'star*', ':(glob)*', 'keep'];
  for (const n of names) await f.write(n, 'one');
  if (process.platform !== 'win32') {
    const rawPath = Buffer.concat([Buffer.from(f.root + '/'), Buffer.from([0xff])]);
    try {
      await fs.writeFile(rawPath, 'raw');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EILSEQ') throw error;
      t.diagnostic('This filesystem rejects non-UTF-8 filenames; all representable literal paths are exercised.');
    }
  }
  const s = await f.state(),
    targets = s.files.filter((x) => x.label !== 'keep');
  assert.equal((await f.act('stage', { ids: targets.map((x) => x.id) })).outcome, 'succeeded');
  assert.equal((await f.state()).files.find((x) => x.label === 'keep')?.untracked, true);
  assert.equal((await f.act('unstage', { ids: [targets[0].id] })).outcome, 'succeeded');
  await f.commit('keep', '2', 'init');
  await f.write('keep', '3');
  await f.run('add', 'keep');
  await f.write('keep', '4');
  const modified = (await f.state()).files.find((x) => x.label === 'keep')!;
  assert.ok(modified.staged && modified.unstaged);
});
test('partial new file, reverse selected line, stale content with unchanged porcelain, CRLF', async (t) => {
  const f = await fixture(t);
  await f.run('config', 'core.autocrlf', 'false');
  await f.write('new.txt', 'bir\r\niki\r\nüç\r\n');
  let s = await f.state(),
    file = s.files[0],
    v = await filePatch(f.g, s, file, false);
  assert.equal(
    (await f.act('stageLines', { ids: [file.id], patchId: v.id, lines: [choices(v)[1].id] })).outcome,
    'succeeded',
  );
  assert.equal((await f.g.bytes(f.root, ['show', ':new.txt'])).toString(), 'iki\r\n');
  s = await f.state();
  file = s.files[0];
  v = await filePatch(f.g, s, file, false);
  const op = await f.plan('stageLines', { ids: [file.id], patchId: v.id, lines: [choices(v)[0].id] });
  await f.write('new.txt', 'DIFFERENT\r\niki\r\nüç\r\n');
  assert.equal((await f.engine.execute(op.id, op.token)).outcome, 'failed');
  assert.equal(await f.g.text(f.root, ['show', ':new.txt']), 'iki');
  await f.run('add', 'new.txt');
  s = await f.state();
  file = s.files[0];
  v = await filePatch(f.g, s, file, true);
  assert.equal(
    (await f.act('unstageLines', { ids: [file.id], patchId: v.id, lines: [choices(v)[0].id] })).outcome,
    'succeeded',
  );
  assert.equal((await f.g.bytes(f.root, ['show', ':new.txt'])).toString(), 'iki\r\nüç\r\n');
});
test('renames, binary, symlinks and staged deletion retain revision identity', async (t) => {
  const f = await fixture(t);
  await f.commit('old name', '内容\n', 'first');
  await f.run('mv', 'old name', 'new name');
  await f.write('new name', 'another');
  let s = await f.state();
  const rename = s.files.find((x) => x.original)!;
  assert.equal(rename.original?.toString(), 'old name');
  assert.equal((await readVersion(f.g, s, rename.original!, 'HEAD')).toString(), '内容\n');
  assert.equal((await readVersion(f.g, s, rename.raw, 'index')).toString(), '内容\n');
  await f.write('binary', Buffer.from([0, 1, 5]));
  if (process.platform !== 'win32') await fs.symlink('new name', path.join(f.root, 'link'));
  s = await f.state();
  assert.equal(
    (
      await filePatch(
        f.g,
        s,
        s.files.find((x) => x.label === 'binary')!,
        false,
      )
    ).kind,
    'binary',
  );
  if (process.platform !== 'win32')
    assert.equal(
      (
        await filePatch(
          f.g,
          s,
          s.files.find((x) => x.label === 'link')!,
          false,
        )
      ).kind,
      'metadata',
    );
});
test('commit, amend, rejected hook, signing failure and post-hook scope drift', async (t) => {
  const f = await fixture(t);
  await f.write('x', 'a');
  await f.run('add', 'x');
  assert.equal(
    (await f.act('commit', { message: 'first', author: 'Alternate <alternate@example.invalid>' })).verified,
    true,
  );
  assert.equal(await f.run('log', '-1', '--format=%an'), 'Alternate');
  assert.equal((await f.act('amend', { message: 'edited' })).verified, true);
  const before = await f.run('rev-parse', 'HEAD');
  const hook = path.join(f.repo.gitDir, 'hooks', 'pre-commit');
  await fs.writeFile(hook, '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  assert.equal((await f.act('commit', { message: 'rejected', empty: true })).outcome, 'failed');
  assert.equal(await f.run('rev-parse', 'HEAD'), before);
  await fs.unlink(hook);
  await f.run('config', 'commit.gpgsign', 'true');
  await f.run('config', 'gpg.program', path.join(f.dir, 'missing-signer'));
  assert.equal((await f.act('commit', { message: 'signed', empty: true })).outcome, 'failed');
  await f.run('config', 'commit.gpgsign', 'false');
  const remote = await f.bare('remote.git');
  await f.run('remote', 'add', 'origin', remote);
  await fs.writeFile(path.join(f.repo.gitDir, 'hooks', 'commit-msg'), '#!/bin/sh\necho changed > "$1"\n', {
    mode: 0o755,
  });
  const e = await f.act('commitPush', { message: 'reviewed', empty: true, remote: 'origin', target: 'main' });
  assert.equal(e.note, 'HOOK_CHANGED_COMMIT');
  assert.equal(e.outcome, 'partially_completed');
  assert.equal(await f.run('log', '-1', '--format=%s'), 'changed');
  assert.equal(await f.g.text(remote, ['show-ref', '--heads']).catch(() => ''), '');
});
test('DAG, merge parent detail, file history, tag, revision comparisons and cache', async (t) => {
  const f = await fixture(t);
  const base = await f.commit('first', 'first', 'root');
  await f.run('switch', '-c', 'feature');
  const feature = await f.commit('second', 'second', 'topic');
  await f.run('switch', 'main');
  const main = await f.commit('third', 'third', 'main work');
  const merge = await f.act('merge', { source: 'feature', mode: 'no-ff' });
  assert.equal(merge.outcome, 'succeeded');
  await f.act('tagAnnotated', { name: 'v1', source: 'HEAD', message: 'release' });
  const s = await f.state(),
    h = new History(f.g);
  const rows = await h.page(s);
  assert.deepEqual(rows[0].parents, [main, feature]);
  assert.equal((await h.page(s, { message: 'topic' }))[0].oid, feature);
  assert.equal((await h.page(s, { path: 'first' })).length, 1);
  assert.equal((await compare(f.g, s, main, feature, 'base')).base, base);
  assert.match((await compare(f.g, s, main, feature, 'commits')).text, /topic/);
  assert.equal((await h.page(s, { offset: 200 })).length, 0);
});
test('diagnostic export only contains structural fields, masking and restart reconciliation', async (t) => {
  const f = await fixture(t);
  const secret = 'never-export-this';
  assert.doesNotMatch(
    redact('https://u:' + secret + '@x.test/a Authorization: Bearer ' + secret),
    new RegExp(secret),
  );
  await f.commit('a', 'x', 'x');
  await f.act('branchCreate', { name: secret, source: 'HEAD' });
  f.journal.entries[0].finished = undefined;
  f.journal.entries[0].phase = 'running';
  await f.journal.save();
  const journal = new Journal(path.join(f.dir, 'journal'));
  await journal.load();
  await journal.reconcile(f.repo.id, (await f.state()).head, 'none');
  assert.equal(journal.entries[0].outcome, 'outcome_unknown');
  const report = journal.report('desktop', 'git');
  assert.ok(!report.includes(secret) && !report.includes(f.root));
  assert.equal(diagnose(new Error('index.lock')).code, 'LOCK');
  const plan = todoPlan('pick ' + 'a'.repeat(40) + ' A\npick ' + 'b'.repeat(40) + ' B\n');
  assert.throws(() => plan.render([plan.rows[0], plan.rows[0]]));
  assert.throws(() => plan.render([{ ...plan.rows[0], verb: 'squash' }, plan.rows[1]]));
});
test('SHA-256 identity and shallow boundary use Git capabilities', async (t) => {
  const f = await fixture(t);
  await f.commit('a', 'a', 'root');
  await f.commit('a', 'b', 'next');
  const clone = path.join(f.dir, 'shallow');
  await f.g.bytes(
    f.dir,
    ['clone', '--depth=1', new URL('file://' + f.root.replace(/ /g, '%20')).href, clone],
    { network: true },
  );
  assert.equal((await identify(f.g, 'test', clone)).shallow, true);
  const root = path.join(f.dir, 'sha');
  await f.g.bytes(f.dir, ['init', '--object-format=sha256', root]);
  const r = await identify(f.g, 'test', root);
  assert.equal(r.objectFormat, 'sha256');
  assert.equal(hash('x').length, 64);
});
