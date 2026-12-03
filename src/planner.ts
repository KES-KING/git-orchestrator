import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  Git,
  redact,
  fields,
  pathInput,
  token,
  endpoint,
  lossless,
  resolveCommit,
  GitError,
  type RunOptions,
} from './git';
import { type Snapshot, fileProof, selected, safeFile } from './repository';
import { filePatch, selectedPatch } from './changes';
import { type Action, type Params } from './actions';
import { guardCheckoutPaths, guardIgnored } from './ignored';
import { protectLfs } from './lfs';
import { pushPlan, addresses, validRef, remoteName, remoteOid, type PushPlan } from './remote';
import type { Recovery } from './recovery';
export type Step =
  | { type: 'git'; args: string[]; opts?: RunOptions; editor?: boolean }
  | { type: 'commit'; args: string[]; message: string }
  | { type: 'push'; push: PushPlan }
  | { type: 'backup'; paths: Buffer[] }
  | { type: 'refBackup'; oid: string }
  | { type: 'restore' | 'deleteBackup'; id: string };
export interface Plan {
  id: string;
  token: string;
  background?: boolean;
  s: Snapshot;
  action: Action;
  params: Params;
  expires: number;
  steps: Step[];
  details: string[];
  proofs: Map<Buffer, string>;
  checks: (() => Promise<void>)[];
  post?: (next: Snapshot) => boolean | Promise<boolean>;
}
export async function worktrees(g: Git, root: string) {
  const rows: { path: string; head: string; branch: string; locked: string; prunable: string }[] = [];
  for (const b of fields(await g.bytes(root, ['worktree', 'list', '--porcelain', '-z']))) {
    const line = lossless(b),
      space = line.indexOf(' '),
      k = space < 0 ? line : line.slice(0, space),
      v = space < 0 ? '' : line.slice(space + 1);
    if (k === 'worktree')
      rows.push({ path: path.normalize(v), head: '', branch: '', locked: '', prunable: '' });
    else if (rows.length) {
      const row = rows[rows.length - 1];
      if (k === 'HEAD') row.head = v;
      else if (k === 'branch') row.branch = v;
      else if (k === 'locked' || k === 'prunable') row[k] = v || k;
    }
  }
  return rows;
}
export async function emptyTarget(target: string) {
  if (!path.isAbsolute(target) || path.dirname(target) === target) throw new Error('INVALID_DESTINATION');
  const parent = await fs.realpath(path.dirname(target));
  if (path.resolve(parent, path.basename(target)) !== path.normalize(target))
    throw new Error('DESTINATION_CHANGED');
  const st = await fs.lstat(target).catch((e) => {
    if (e.code !== 'ENOENT') throw e;
  });
  if (st && (!st.isDirectory() || st.isSymbolicLink() || (await fs.readdir(target)).length))
    throw new Error('DESTINATION_NOT_EMPTY');
}
function oneOf<T extends string>(v: string | undefined, values: readonly T[]): T {
  if (!values.includes(v as T)) throw new Error('INVALID_OPTION');
  return v as T;
}
function unique(paths: Buffer[]) {
  return [...new Map(paths.map((p) => [p.toString('hex'), p])).values()];
}
export async function prepare(
  g: Git,
  recovery: Recovery,
  s: Snapshot,
  action: Action,
  params: Params,
): Promise<Plan> {
  g.assertTrusted();
  const p = structuredClone(params),
    root = s.repo.root,
    steps: Step[] = [],
    details = [s.repo.host, root, s.branch ?? 'HEAD', s.head ?? '∅'];
  const plan: Plan = {
    id: randomUUID(),
    token: randomUUID(),
    s,
    action,
    params: p,
    steps,
    details,
    expires: Date.now() + 5 * 60000,
    proofs: new Map(),
    checks: [],
  };
  const git = (args: string[], opts?: RunOptions, editor = false) =>
    steps.push({ type: 'git', args, opts, editor });
  const prove = async (paths: Buffer[]) => {
    for (const raw of unique(paths)) plan.proofs.set(raw, await fileProof(s.repo, raw));
  };
  const backup = async (paths: Buffer[]) => {
    paths = unique(paths);
    await prove(paths);
    steps.push({ type: 'backup', paths });
    details.push(...paths.map((b) => JSON.stringify(b.toString())));
  };
  const ref = (v?: string, kind?: string) => validRef(g, root, v ?? '', kind);
  const commit = (v?: string) => resolveCommit(g, root, v ?? '');
  const preserveIgnored = async (to: string, revisions: string[] = [], sequence = false) => {
    if (!s.head) return;
    const check = () => guardIgnored(g, root, s.head!, to, revisions, sequence);
    await check();
    plan.checks.push(check);
  };
  const clean = () => {
    if (s.files.length || s.operation !== 'none') throw new Error('CLEAN_WORKTREE_REQUIRED');
  };
  const refBackup = () => {
    if (!s.head) throw new Error('HEAD_REQUIRED');
    steps.push({ type: 'refBackup', oid: s.head });
  };
  const name = p.name ?? '',
    src = p.source ?? '',
    dst = p.target ?? '';
  if (
    s.repo.kind === 'bare' &&
    ![
      'fetch',
      'push',
      'lease',
      'pushTag',
      'deleteRemoteTag',
      'deleteRemoteBranch',
      'branchCreate',
      'branchRename',
      'branchDelete',
      'branchForceDelete',
      'tagCreate',
      'tagSigned',
      'tagAnnotated',
      'tagMove',
      'tagDelete',
      'remoteAdd',
      'remoteRename',
      'remoteRemove',
      'remoteFetchUrl',
      'remotePushUrl',
      'remoteAddPushUrl',
      'recoverBranch',
      'worktreeAdd',
      'worktreeNew',
    ].includes(action)
  )
    throw new Error('WORKTREE_REQUIRED');
  if (s.operation !== 'none' && !['stage', 'unstage', 'continue', 'skip', 'abort', 'fetch'].includes(action))
    throw new Error('OPERATION_ACTIVE');
  switch (action) {
    case 'stage':
    case 'unstage': {
      const list = selected(s, p.ids ?? []),
        paths = unique(
          list.flatMap((f) => (action === 'unstage' && f.original ? [f.raw, f.original] : [f.raw])),
        );
      await prove(paths);
      details.push(...list.map((f) => f.label));
      if (action === 'stage') {
        const check = () => protectLfs(g, s, paths, false);
        await check();
        plan.checks.push(check);
      }
      const gitlinks = new Map<string, string>();
      if (action === 'stage')
        for (const f of list)
          if (f.sub.startsWith('S') || (f.untracked && f.raw.at(-1) === 47)) {
            if (f.sub.startsWith('S') && f.sub[1] !== 'C' && !f.conflict)
              throw new Error('SUBMODULE_COMMIT_FIRST');
            const child = await safeFile(s.repo, f.raw);
            const childHead = await resolveCommit(g, child, 'HEAD');
            gitlinks.set(f.id, childHead);
            details.push('gitlink ' + f.label + ' → ' + childHead);
            plan.checks.push(async () => {
              if ((await resolveCommit(g, child, 'HEAD')) !== childHead) throw new Error('STALE_PLAN');
            });
          }
      const args =
        action === 'stage'
          ? ['add', '-A']
          : s.head
            ? ['restore', '--staged', '--source=' + s.head]
            : ['rm', '--cached', '-f', '--ignore-unmatch'];
      git([...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { input: pathInput(paths) });
      plan.post = async (next) => {
        for (const f of list) {
          const oid = gitlinks.get(f.id);
          if (oid) {
            const name = lossless(f.raw).replace(/\/$/, '');
            if (!(await g.text(root, ['ls-files', '--stage', '--', name])).startsWith('160000 ' + oid + ' 0'))
              return false;
          } else {
            const file = next.files.find((n) => n.id === f.id);
            if (action === 'stage' ? file?.unstaged || file?.conflict || file?.untracked : file?.staged)
              return false;
          }
        }
        return true;
      };
      break;
    }
    case 'stageLines':
    case 'unstageLines': {
      const [file] = selected(s, p.ids ?? []);
      if ((await (await import('./lfs')).filteredPaths(g, root, [file.raw])).length)
        throw new Error('LFS_FILE_LEVEL_ONLY');
      const view = await filePatch(g, s, file, action === 'unstageLines');
      if (view.id !== p.patchId) throw new Error('STALE_DIFF');
      const patch = selectedPatch(view, p.lines ?? []);
      await prove([file.raw]);
      details.push(file.label, Buffer.from(patch).toString());
      git(['apply', '--cached', '--check', '--whitespace=nowarn', '-'], { input: patch });
      git(['apply', '--cached', '--whitespace=nowarn', '-'], { input: patch });
      plan.post = (next) => next.index !== s.index;
      break;
    }
    case 'commit':
    case 'commitPush':
    case 'amend': {
      if (!p.message?.trim() || Buffer.byteLength(p.message) > 65536 || p.message.includes('\0'))
        throw new Error('COMMIT_MESSAGE');
      if (action === 'amend') refBackup();
      const check = () =>
        protectLfs(
          g,
          s,
          s.files.filter((f) => f.staged).map((f) => f.raw),
          true,
        );
      await check();
      plan.checks.push(check);
      const args = [
        'commit',
        ...(p.sign === 'signed' ? ['-S'] : p.sign === 'unsigned' ? ['--no-gpg-sign'] : []),
        '--cleanup=verbatim',
        '--file=-',
        ...(action === 'amend' ? ['--amend'] : []),
        ...(p.empty ? ['--allow-empty'] : []),
      ];
      if (p.author) args.push('--author=' + token(p.author));
      const [author, committer, sign] = await Promise.all([
        g.text(root, ['var', 'GIT_AUTHOR_IDENT']),
        g.text(root, ['var', 'GIT_COMMITTER_IDENT']),
        g.run(root, ['config', '--get', 'commit.gpgsign']),
      ]);
      details.push(
        p.author ?? author,
        committer,
        'commit.gpgsign = ' + (sign.out.toString().trim() || 'false'),
        ...s.files.filter((f) => f.staged).map((f) => f.label),
        p.message,
      );
      steps.push({ type: 'commit', args, message: p.message });
      if (action === 'commitPush') {
        if (!s.branch) throw new Error('BRANCH_REQUIRED');
        const push = await pushPlan(g, s, { ...p, source: s.branch }, 'branch', false, false, true);
        steps.push({ type: 'push', push });
      }
      break;
    }
    case 'fetch':
    case 'pull': {
      const remote = await remoteName(g, root, p.remote ?? '');
      details.push(...(await addresses(g, root, remote, false)));
      if (p.prune) {
        const preview = await g.run(
          root,
          [
            'fetch',
            '--dry-run',
            '--verbose',
            '--prune',
            '--no-prune-tags',
            p.tags ? '--tags' : '--no-tags',
            '--',
            remote,
          ],
          { network: true },
        );
        if (preview.code !== 0 || preview.kind !== 'exit') throw new GitError(preview);
        details.push(redact(preview.err.toString()));
      }
      if (action === 'fetch') {
        git(
          [
            'fetch',
            '--progress',
            p.prune ? '--prune' : '--no-prune',
            '--no-prune-tags',
            p.tags ? '--tags' : '--no-tags',
            '--',
            remote,
          ],
          { network: true },
        );
        break;
      }
      clean();
      await ref(src);
      const mode = oneOf(p.mode, ['ff-only', 'merge', 'rebase']);
      const sourceRef = 'refs/heads/' + src;
      const expected = await remoteOid(g, root, (await addresses(g, root, remote, false))[0], sourceRef);
      if (!expected) throw new Error('REMOTE_REF_MISSING');
      details.push(sourceRef + ' @ ' + expected);
      git(['fetch', '--progress', '--no-tags', '--no-prune', '--', remote, sourceRef], { network: true });
      git(
        mode === 'rebase'
          ? ['rebase', '--no-autostash', expected]
          : [
              'merge',
              '--no-overwrite-ignore',
              mode === 'ff-only' ? '--ff-only' : '--ff',
              '--no-edit',
              expected,
            ],
      );
      plan.post = async (n) =>
        n.operation === 'none' &&
        !!n.head &&
        (await g.run(root, ['merge-base', '--is-ancestor', expected, n.head])).code === 0;
      break;
    }
    case 'push':
    case 'lease':
    case 'pushTag':
    case 'deleteRemoteTag':
    case 'deleteRemoteBranch': {
      const tag = action === 'pushTag' || action === 'deleteRemoteTag',
        deletion = action.startsWith('delete');
      const push = await pushPlan(g, s, p, tag ? 'tag' : 'branch', action === 'lease' || deletion, deletion);
      steps.push({ type: 'push', push });
      break;
    }
    case 'branchCreate':
    case 'recoverBranch': {
      const newRef = await ref(name),
        oid = await commit(src);
      git(['branch', '--', name, oid]);
      plan.post = (n) => n.refs.some((r) => r.name === newRef && r.oid === oid);
      break;
    }
    case 'branchSwitch':
      await ref(name);
      if (s.files.length) {
        if (!s.head || s.files.some((f) => f.conflict)) throw new Error('CLEAN_WORKTREE_REQUIRED');
        const target = await commit(src || 'refs/heads/' + name);
        const paths = s.files.flatMap((f) => (f.original ? [f.raw, f.original] : [f.raw]));
        await guardCheckoutPaths(g, root, s.head, target, paths, 'SWITCH_PATH_AT_RISK');
      }
      if (src) {
        if (
          !src.startsWith('refs/remotes/') ||
          !s.refs.some((r) => r.name === src && !r.symbolic) ||
          s.refs.some((r) => r.name === 'refs/heads/' + name)
        )
          throw new Error('INVALID_REF');
        git(['switch', '--no-overwrite-ignore', '--no-guess', '--track', '-c', name, '--', src]);
      } else git(['switch', '--no-overwrite-ignore', '--no-guess', '--', name]);
      plan.post = (n) =>
        n.branch === name &&
        (!src || n.refs.some((r) => r.name === 'refs/heads/' + name && r.upstream === src));
      break;
    case 'branchRename':
      await ref(src);
      await ref(dst);
      git(['branch', '-m', '--', src, dst]);
      plan.post = (n) => n.refs.some((r) => r.name === 'refs/heads/' + dst);
      break;
    case 'branchDelete':
    case 'branchForceDelete': {
      const full = await ref(name),
        oid = await commit(full);
      if ((await worktrees(g, root)).some((w) => w.branch === full)) throw new Error('BRANCH_IN_USE');
      if (action === 'branchForceDelete') steps.push({ type: 'refBackup', oid });
      git(['branch', action === 'branchDelete' ? '-d' : '-D', '--', name]);
      plan.post = (n) => !n.refs.some((r) => r.name === full);
      break;
    }
    case 'upstream':
      await ref(name);
      await remoteName(g, root, p.remote ?? '');
      await ref(dst);
      git(['branch', '--set-upstream-to=refs/remotes/' + p.remote + '/' + dst, '--', name]);
      break;
    case 'remoteAdd':
    case 'remoteRename':
    case 'remoteRemove':
    case 'remoteFetchUrl':
    case 'remotePushUrl':
    case 'remoteAddPushUrl': {
      if (action === 'remoteAdd') {
        await ref(name);
        git(['remote', 'add', name, endpoint(p.url ?? '')]);
      } else {
        const remote = await remoteName(g, root, p.remote ?? '');
        if (action === 'remoteRemove') git(['remote', 'remove', remote]);
        else if (action === 'remoteRename') {
          await ref(name);
          git(['remote', 'rename', remote, name]);
        } else
          git([
            'remote',
            'set-url',
            ...(action === 'remoteFetchUrl' ? [] : ['--push']),
            ...(action === 'remoteAddPushUrl' ? ['--add'] : []),
            remote,
            endpoint(p.url ?? ''),
          ]);
      }
      break;
    }
    case 'tagCreate':
    case 'tagAnnotated':
    case 'tagSigned':
    case 'tagMove':
    case 'tagDelete': {
      const full = await ref(name, 'tags'),
        old = s.refs.find((r) => r.name === full);
      if (action === 'tagDelete' || action === 'tagMove') {
        if (!old) throw new Error('REF_NOT_FOUND');
        steps.push({ type: 'refBackup', oid: old.oid });
      }
      if (action === 'tagDelete') git(['tag', '-d', '--', name]);
      else {
        const annotated = action === 'tagAnnotated' || action === 'tagSigned';
        if (annotated && !p.message?.trim()) throw new Error('COMMIT_MESSAGE');
        git(
          [
            'tag',
            ...(action === 'tagMove' ? ['-f'] : []),
            ...(annotated ? [action === 'tagSigned' ? '-s' : '-a', '-F', '-'] : []),
            '--',
            name,
            await commit(src),
          ],
          annotated ? { input: p.message } : undefined,
        );
      }
      plan.post = (n) => n.refs.some((r) => r.name === full) === (action !== 'tagDelete');
      break;
    }
    case 'merge': {
      clean();
      const source = await commit(src);
      const mode = oneOf(p.mode, ['ff-only', 'ff', 'no-ff', 'squash']);
      details.push(
        await g.text(root, ['diff', '--no-ext-diff', '--no-textconv', '--stat', s.head!, source, '--']),
      );
      git(['merge', '--no-overwrite-ignore', '--' + mode, '--no-edit', '--no-autostash', source]);
      plan.post = async (n) =>
        n.operation === 'none' &&
        (mode === 'squash' ||
          (await g.run(root, ['merge-base', '--is-ancestor', source, 'HEAD'])).code === 0);
      break;
    }
    case 'rebase':
    case 'interactive': {
      clean();
      refBackup();
      const base = await commit(src),
        onto = await commit(dst || src);
      await preserveIgnored(onto, [base + '..' + s.head]);
      details.push(await g.text(root, ['log', '--max-count=200', '--oneline', base + '..HEAD', '--']));
      const size = s.repo.objectFormat === 'sha256' ? 64 : 40;
      git(
        [
          '-c',
          'core.abbrev=' + size,
          '-c',
          'rebase.abbreviateCommands=false',
          '-c',
          'rebase.instructionFormat=%s',
          'rebase',
          ...(action === 'interactive' ? ['--interactive'] : []),
          p.keepMerges ? '--rebase-merges' : '--no-rebase-merges',
          '--no-autostash',
          '--no-autosquash',
          '--no-update-refs',
          '--onto',
          onto,
          base,
        ],
        undefined,
        action === 'interactive',
      );
      break;
    }
    case 'cherryPick':
    case 'revert': {
      clean();
      if (!p.commits?.length || p.commits.length > 200) throw new Error('SELECT_COMMITS');
      const ids = await Promise.all(p.commits.map(commit));
      await preserveIgnored(s.head!, ids, true);
      if (new Set(ids).size !== ids.length) throw new Error('DUPLICATE_COMMIT');
      const sequences: { mainline: number; ids: string[] }[] = [];
      for (const id of ids) {
        const parents = (await g.text(root, ['show', '-s', '--format=%P', id])).split(' ').filter(Boolean);
        const parent = parents.length > 1 ? (p.mainlines?.[id] ?? p.mainline ?? 0) : 0;
        if (parents.length > 1) {
          if (!Number.isSafeInteger(parent) || !parents[parent - 1]) throw new Error('MAINLINE_REQUIRED');
          details.push(
            parents[parent - 1],
            await g.text(root, ['diff', '--no-ext-diff', '--no-textconv', '--stat', parents[parent - 1], id]),
          );
        }
        if (sequences.at(-1)?.mainline !== parent) sequences.push({ mainline: parent, ids: [] });
        sequences.at(-1)!.ids.push(id);
      }
      for (const seq of sequences)
        git([
          action === 'revert' ? 'revert' : 'cherry-pick',
          '--no-edit',
          ...(seq.mainline ? ['-m', String(seq.mainline)] : []),
          ...seq.ids,
        ]);
      break;
    }
    case 'continue':
    case 'skip':
    case 'abort': {
      if (
        !['merge', 'rebase', 'revert', 'cherry-pick'].includes(s.operation) ||
        (action === 'skip' && s.operation === 'merge')
      )
        throw new Error('NO_MATCHING_OPERATION');
      if (action === 'continue' && s.files.some((f) => f.conflict)) throw new Error('UNRESOLVED_INDEX');
      details.push(...s.files.map((f) => f.label));
      git([s.operation, '--' + action], undefined, action === 'continue');
      break;
    }
    case 'stashCreate': {
      const scope = oneOf(p.mode, ['tracked', 'untracked', 'ignored', 'staged']);
      git([
        'stash',
        'push',
        ...{ tracked: [], untracked: ['-u'], ignored: ['-a'], staged: ['--staged'] }[scope],
        ...(p.message ? ['-m', p.message] : []),
      ]);
      break;
    }
    case 'stashApply':
    case 'stashPop':
    case 'stashDrop':
    case 'stashBranch': {
      if (!/^stash@\{\d+\}$/.test(src)) throw new Error('INVALID_STASH');
      const oid = await commit(src);
      if (action !== 'stashDrop') await preserveIgnored(oid, [oid], true);
      details.push(oid);
      plan.checks.push(async () => {
        if ((await commit(src)) !== oid) throw new Error('STALE_STASH');
      });
      if (action === 'stashDrop') steps.push({ type: 'refBackup', oid });
      if (action === 'stashBranch') {
        await ref(name);
        git(['stash', 'branch', name, src]);
      } else
        git([
          'stash',
          action === 'stashApply' ? 'apply' : action === 'stashPop' ? 'pop' : 'drop',
          ...(p.restoreIndex && action !== 'stashDrop' ? ['--index'] : []),
          src,
        ]);
      break;
    }
    case 'worktreeAdd':
    case 'worktreeNew':
    case 'worktreeMove':
    case 'worktreeRemove': {
      const dest = p.path ?? '';
      if (action !== 'worktreeRemove') {
        await emptyTarget(dest);
        plan.checks.push(() => emptyTarget(dest));
      }
      if (action === 'worktreeNew') {
        await ref(name);
        git(['worktree', 'add', '-b', name, '--', dest, await commit(src)]);
      } else if (action === 'worktreeAdd') {
        await ref(name);
        git(['worktree', 'add', '--', dest, name]);
      } else {
        const selectedPath = path.normalize(src);
        const wt = (await worktrees(g, root)).find((w) => w.path === selectedPath);
        if (!wt || wt.path === s.repo.root || wt.locked || wt.prunable)
          throw new Error('WORKTREE_UNAVAILABLE');
        const check = async () => {
          if (
            (
              await g.bytes(wt.path, [
                '--no-optional-locks',
                'status',
                '--porcelain=v2',
                '-z',
                '--untracked-files=all',
                '--ignored=matching',
              ])
            ).length
          )
            throw new Error('DIRTY_WORKTREE');
          if ((await commitAt(wt.path)) !== wt.head) throw new Error('STALE_WORKTREE');
        };
        const commitAt = (at: string) => resolveCommit(g, at, 'HEAD');
        await check();
        plan.checks.push(check);
        details.push(
          wt.head,
          wt.branch || 'HEAD',
          await g.text(wt.path, ['log', '--max-count=100', '--oneline', 'HEAD', '--not', '--remotes', '--']),
        );
        if (action === 'worktreeRemove') {
          steps.push({ type: 'refBackup', oid: wt.head });
          git(['worktree', 'remove', '--', wt.path]);
        } else git(['worktree', 'move', '--', wt.path, dest]);
      }
      break;
    }
    case 'submoduleUpdate':
    case 'submoduleRemote': {
      const sub = src;
      const entries = fields(await g.bytes(root, ['ls-files', '--stage', '-z', '--', sub]));
      if (
        entries.length !== 1 ||
        !entries[0].toString().startsWith('160000 ') ||
        !entries[0].subarray(entries[0].indexOf(9) + 1).equals(Buffer.from(sub))
      )
        throw new Error('NOT_GITLINK');
      await safeFile(s.repo, Buffer.from(sub));
      const modules = await g.bytes(root, [
        'config',
        '--null',
        '--file',
        '.gitmodules',
        '--get-regexp',
        '^submodule\\..*\\.(path|url|branch)$',
      ]);
      const map = new Map(
        fields(modules).map((b) => {
          const sep = b.indexOf(10);
          return [b.subarray(0, sep).toString(), b.subarray(sep + 1).toString()];
        }),
      );
      const key = [...map].find(([k, v]) => k.endsWith('.path') && v === sub)?.[0].slice(0, -5);
      if (!key) throw new Error('SUBMODULE_CONFIG');
      const configured = await g.run(root, ['config', '--get', key + '.url']);
      const url = endpoint(
        configured.code === 0 ? configured.out.toString().trimEnd() : (map.get(key + '.url') ?? ''),
      );
      details.push(
        entries[0].toString(),
        url,
        map.get(key + '.branch') ?? 'HEAD',
        p.recursive ? '--recursive' : '--no-recursion',
      );
      plan.checks.push(async () => {
        if (
          !(
            await g.bytes(root, [
              'config',
              '--null',
              '--file',
              '.gitmodules',
              '--get-regexp',
              '^submodule\\..*\\.(path|url|branch)$',
            ])
          ).equals(modules)
        )
          throw new Error('STALE_PLAN');
      });
      git(
        [
          'submodule',
          'update',
          '--init',
          '--checkout',
          ...(action === 'submoduleRemote' ? ['--remote'] : []),
          ...(p.recursive ? ['--recursive'] : []),
          '--',
          sub,
        ],
        { network: true },
      );
      break;
    }
    case 'lfsPull':
      await g.bytes(root, ['lfs', 'version']);
      git(['lfs', 'pull', await remoteName(g, root, p.remote ?? '')], { network: true });
      break;
    case 'reset': {
      const mode = oneOf(p.mode, ['soft', 'mixed', 'hard']),
        oid = await commit(src);
      if (!s.head) throw new Error('HEAD_REQUIRED');
      if (mode === 'soft') refBackup();
      else {
        const changed = fields(
          await g.bytes(root, [
            'diff',
            '--no-ext-diff',
            '--no-textconv',
            '--no-renames',
            '--name-only',
            '-z',
            s.head,
            oid,
            '--',
          ]),
        );
        await backup([...changed, ...s.files.flatMap((f) => (f.original ? [f.raw, f.original] : [f.raw]))]);
      }
      git(['reset', '--' + mode, oid]);
      plan.post = (n) => n.head === oid;
      break;
    }
    case 'clean':
    case 'discard': {
      let paths: Buffer[];
      if (action === 'clean' && p.ignored) {
        const all = fields(
          await g.bytes(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z']),
        );
        paths = all.filter((b) => (p.ids ?? []).includes(hashPath(b)));
        if (!paths.length || paths.length !== p.ids?.length) throw new Error('STALE_DIFF');
      } else {
        const files = selected(s, p.ids ?? []);
        if (files.some((f) => (action === 'clean' ? !f.untracked : f.untracked || f.conflict || !f.unstaged)))
          throw new Error('INVALID_SELECTION');
        paths = files.map((f) => f.raw);
      }
      await backup(paths);
      if (action === 'clean')
        git(['clean', '-f', ...(p.ignored ? ['-X'] : []), '--', ...paths.map(lossless)]);
      else
        git(['restore', '--worktree', '--pathspec-from-file=-', '--pathspec-file-nul'], {
          input: pathInput(paths),
        });
      break;
    }
    case 'restoreBackup':
    case 'deleteBackup': {
      const id = p.backup ?? '',
        meta = await recovery.inspect(s.repo, id);
      if (action === 'restoreBackup') await backup(meta.files.map((f) => Buffer.from(f.path, 'base64')));
      else details.push(id, ...meta.files.map((f) => Buffer.from(f.path, 'base64').toString()));
      steps.push({ type: action === 'restoreBackup' ? 'restore' : 'deleteBackup', id });
      break;
    }
  }
  for (const step of steps)
    if (step.type === 'push')
      details.push(
        step.push.sourceRef + ' @ ' + (step.push.source || '∅') + ' → ' + step.push.ref,
        ...step.push.urls.map((u) => u.url + '  ' + u.range),
      );
  return plan;
}
import { hash as hashPath } from './git';
