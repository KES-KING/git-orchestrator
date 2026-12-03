import * as vscode from 'vscode';
import * as path from 'node:path';
import type { Action, Params } from './actions';
import { Git, fields, hash, display } from './git';
import { type Snapshot } from './repository';
import { filePatch, choices } from './changes';
import { worktrees } from './planner';
import { deletionSide } from './change-groups';
import { switchParams } from './branches';
import { remoteNames, toolbarTarget } from './remote';
import type { Recovery } from './recovery';
type T = (k: string) => string;
export class Dismissed extends Error {}
export async function pick<T extends { label: string }>(title: string, items: T[]): Promise<T> {
  const value = await vscode.window.showQuickPick(items, {
    title,
    ignoreFocusOut: true,
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (!value) throw new Dismissed();
  return value;
}
export async function many<T extends { label: string }>(title: string, items: T[]): Promise<T[]> {
  const value = await vscode.window.showQuickPick(items, {
    title,
    canPickMany: true,
    ignoreFocusOut: true,
    matchOnDescription: true,
  });
  if (!value?.length) throw new Dismissed();
  return value;
}
export async function input(title: string, value = '', optional = false) {
  const result = await vscode.window.showInputBox({
    title,
    value,
    ignoreFocusOut: true,
    validateInput: (s) =>
      s.length > 65536 || s.includes('\0') || (!optional && !s.trim()) ? '…' : undefined,
  });
  if (result === undefined) throw new Dismissed();
  return result;
}
export async function choose(title: string, values: string[]) {
  return (
    await pick(
      title,
      values.map((label) => ({ label })),
    )
  ).label;
}
export async function yes(t: T, title: string) {
  return (
    await pick(title, [
      { label: t('no'), value: false },
      { label: t('yes'), value: true },
    ])
  ).value;
}
export async function destination(t: T, initial: string) {
  return input(t('destination'), path.join(initial, 'new-repository'));
}
export async function stashRows(g: Git, root: string) {
  return (await g.text(root, ['stash', 'list', '--format=%gd%x00%H%x00%gs']))
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [label, oid, detail] = l.split('\0');
      return { label, description: oid, detail };
    });
}
export async function parameters(
  g: Git,
  recovery: Recovery,
  s: Snapshot,
  a: Action,
  t: T,
  draft: string,
  ids: string[] = [],
  initialRef = '',
  useCommitDefaults = false,
  quick = false,
): Promise<Params> {
  const p: Params = {},
    root = s.repo.root,
    branches = s.refs.filter((r) => r.name.startsWith('refs/heads/')).map((r) => r.name.slice(11)),
    tags = s.refs.filter((r) => r.name.startsWith('refs/tags/')).map((r) => r.name.slice(10));
  const name = () => input(t('name')),
    branch = () => choose(t('branch'), branches),
    remote = async () => choose(t('remote'), await remoteNames(g, root));
  const source = (label = 'source') => input(t(label), initialRef || 'HEAD');
  const net = async (tag = false, del = false) => {
    p.remote = await remote();
    if (!del)
      p.source = tag
        ? await choose(t('source'), tags)
        : a === 'commitPush'
          ? (s.branch ?? '')
          : await choose(t('source'), [...new Set([...(s.branch ? [s.branch] : []), ...branches])]);
    p.target = await input(t('target'), p.source || '');
    if (!tag && !del) p.upstream = await yes(t, t('setUpstream'));
  };
  if (quick && a === 'branchCreate') {
    const result = await vscode.window.showInputBox({
      title: t('createAndSwitch'),
      prompt: t('newBranchFrom').replace('{branch}', () => s.branch ?? s.head?.slice(0, 9) ?? 'HEAD'),
      ignoreFocusOut: true,
      validateInput: async (value) => {
        if (value === s.branch || branches.includes(value)) return t('branchExists');
        if (
          !value ||
          value.length > 2048 ||
          value.startsWith('refs/') ||
          value.includes('@{') ||
          /[\u0000-\u001f]/.test(value)
        )
          return t('invalidBranchName');
        const check = await g.run(root, ['check-ref-format', '--branch', value]);
        return check.kind === 'exit' && check.code === 0 ? undefined : t('invalidBranchName');
      },
    });
    if (result === undefined) throw new Dismissed();
    return { name: result, switchAfterCreate: true };
  }
  if (quick) {
    const target = await toolbarTarget(g, s, a);
    if (target) {
      if (a === 'pull') target.mode = await choose(t('strategy'), ['ff-only', 'merge', 'rebase']);
      return target;
    }
  }
  if (a === 'restoreDeleted') {
    const files = s.files.filter((f) => deletionSide(f));
    return { ids: ids.length ? ids : [(await pick(t(a), files)).id] };
  }
  if (['stage', 'unstage', 'stageLines', 'unstageLines', 'discard', 'clean'].includes(a)) {
    if (a === 'clean' && !ids.length) p.ignored = await yes(t, t('ignored'));
    const candidates = p.ignored
      ? fields(await g.bytes(root, ['ls-files', '--others', '--ignored', '--exclude-standard', '-z'])).map(
          (raw) => ({ id: hash(raw), label: display(raw) }),
        )
      : s.files.filter((f) =>
          a === 'clean'
            ? f.untracked
            : a === 'discard'
              ? f.unstaged
              : a.startsWith('unstage')
                ? f.staged
                : f.unstaged || f.untracked || f.conflict,
        );
    if (ids.length) {
      const available = new Set(candidates.map((f) => f.id));
      if (ids.some((id) => !available.has(id))) throw new Error('STALE_DIFF');
    }
    const line = a.endsWith('Lines');
    p.ids = ids.length
      ? ids
      : line
        ? [(await pick(t('select'), candidates)).id]
        : (await many(t('select'), candidates)).map((f) => f.id);
    if (line) {
      const file = s.files.find((f) => f.id === p.ids![0])!,
        view = await filePatch(g, s, file, a === 'unstageLines');
      if (view.kind !== 'text') throw new Error('FILE_LEVEL_ONLY');
      const options = choices(view);
      p.patchId = view.id;
      const mode = await choose(t('scope'), [t('hunks'), t('lines')]);
      if (mode === t('hunks')) {
        const selection = await many(
          t('hunks'),
          view.hunks.map((h, i) => ({ label: h.header.trim(), description: String(i + 1), id: i + 1 })),
        );
        p.lines = options.filter((o) => selection.some((v) => v.id === o.hunk)).map((o) => o.id);
      } else
        p.lines = (
          await many(
            t('lines'),
            options.map((o) => ({ ...o, description: '#' + o.hunk })),
          )
        ).map((o) => o.id);
    }
    return p;
  }
  switch (a) {
    case 'commit':
    case 'commitPush':
    case 'amend':
      p.message =
        draft ||
        (await input(t('draft'), a === 'amend' ? await g.text(root, ['log', '-1', '--format=%B']) : ''));
      if (!useCommitDefaults) {
        p.author = await input(t('authorHint'), '', true);
        p.sign = (
          await pick(
            t('sign'),
            (['configured', 'signed', 'unsigned'] as const).map((value) => ({ value, label: t(value) })),
          )
        ).value;
      }
      if (!s.files.some((f) => f.staged) && a !== 'amend' && s.operation !== 'merge')
        p.empty = await yes(t, t('allowEmpty'));
      if (a === 'commitPush') {
        const target = useCommitDefaults ? await toolbarTarget(g, s, 'push') : undefined;
        if (target) Object.assign(p, target);
        else await net();
      }
      break;
    case 'push':
    case 'lease':
    case 'pushTag':
    case 'deleteRemoteTag':
    case 'deleteRemoteBranch':
      await net(a.toLowerCase().includes('tag'), a.startsWith('delete'));
      break;
    case 'pull':
      p.remote = await remote();
      p.source = await input(t('source'), s.upstream?.split('/').slice(1).join('/') || s.branch || '');
      p.mode = await choose(t('strategy'), ['ff-only', 'merge', 'rebase']);
      break;
    case 'fetch':
      p.remote = await remote();
      p.prune = await yes(t, t('prune'));
      p.tags = await yes(t, t('tags'));
      break;
    case 'upstream':
      p.name = await branch();
      p.remote = await remote();
      p.target = await input(t('target'), p.name);
      break;
    case 'remoteAdd':
      p.name = await name();
      p.url = await input(t('url'));
      break;
    case 'remoteRename':
      p.remote = await remote();
      p.name = await name();
      break;
    case 'remoteRemove':
    case 'lfsPull':
      p.remote = await remote();
      break;
    case 'remoteFetchUrl':
    case 'remotePushUrl':
    case 'remoteAddPushUrl':
      p.remote = await remote();
      p.url = await input(t('url'));
      break;
    case 'branchCreate':
    case 'recoverBranch':
    case 'tagCreate':
    case 'tagAnnotated':
    case 'tagSigned':
    case 'tagMove':
      p.name = a === 'tagMove' ? await choose(t('name'), tags) : await name();
      p.source = await source();
      if (a === 'tagAnnotated' || a === 'tagSigned') p.message = await input(t('message'));
      break;
    case 'tagDelete':
      p.name = await choose(t('name'), tags);
      break;
    case 'branchRename':
      p.source = await branch();
      p.target = await name();
      break;
    case 'branchSwitch':
      if (initialRef)
        return switchParams(
          s,
          initialRef,
          initialRef.startsWith('refs/remotes/') ? await remoteNames(g, root) : [],
          (name) => input(t('newLocalBranch'), name),
        );
      p.name = await branch();
      break;
    case 'branchDelete':
    case 'branchForceDelete':
      if (initialRef) {
        if (!s.refs.some((r) => r.name === initialRef && r.name.startsWith('refs/heads/') && !r.symbolic))
          throw new Error('INVALID_REF');
        p.name = initialRef.slice('refs/heads/'.length);
      } else {
        const available = s.refs.filter(
          (r) =>
            r.name.startsWith('refs/heads/') &&
            !r.symbolic &&
            !r.checkedOut &&
            r.name !== 'refs/heads/' + s.branch,
        );
        if (!available.length) throw new Error('NO_DELETABLE_BRANCH');
        p.name = await choose(
          t('branch'),
          available.map((r) => r.name.slice('refs/heads/'.length)),
        );
      }
      break;
    case 'merge':
      p.source = await source();
      p.mode = await choose(t('strategy'), ['ff-only', 'ff', 'no-ff', 'squash']);
      break;
    case 'interactive':
    case 'rebase':
      p.source = await source('base');
      p.target = await input(t('onto'), p.source);
      p.keepMerges = await yes(t, t('keepMerges'));
      break;
    case 'cherryPick':
    case 'revert': {
      p.commits = (await input(t('order'), initialRef)).trim().split(/\s+/);
      for (const id of p.commits) {
        const { resolveCommit } = await import('./git');
        const oid = await resolveCommit(g, root, id),
          parents = (await g.text(root, ['show', '-s', '--format=%P', oid])).split(' ');
        if (parents.length > 1) {
          const choice = await choose(t('mainline') + ' · ' + oid.slice(0, 8), parents);
          (p.mainlines ??= {})[oid] = parents.indexOf(choice) + 1;
        }
      }
      break;
    }
    case 'stashCreate':
      p.mode = await choose(t('scope'), ['tracked', 'untracked', 'ignored', 'staged']);
      p.message = await input(t('message'), '', true);
      break;
    case 'stashApply':
    case 'stashPop':
    case 'stashDrop':
    case 'stashBranch':
      p.source = (await pick(t('select'), await stashRows(g, root))).label;
      if (a === 'stashBranch') p.name = await name();
      if (a === 'stashPop' || a === 'stashApply') p.restoreIndex = await yes(t, t('restoreIndex'));
      break;
    case 'worktreeAdd':
    case 'worktreeNew':
      p.name = a === 'worktreeNew' ? await name() : await branch();
      if (a === 'worktreeNew') p.source = await source();
      p.path = await destination(t, path.dirname(root));
      break;
    case 'worktreeMove':
    case 'worktreeRemove':
      p.source = await choose(
        t('target'),
        (await worktrees(g, root)).map((w) => w.path).filter((w) => w !== root),
      );
      if (a === 'worktreeMove') p.path = await destination(t, path.dirname(root));
      break;
    case 'submoduleUpdate':
    case 'submoduleRemote':
      p.source = await choose(
        t('target'),
        fields(await g.bytes(root, ['ls-files', '--stage', '-z']))
          .filter((b) => b.toString().startsWith('160000 '))
          .map((b) => b.subarray(b.indexOf(9) + 1).toString()),
      );
      p.recursive = await yes(t, t('recursive'));
      break;
    case 'reset':
      p.source = await source();
      p.mode = await choose(t('scope'), ['soft', 'mixed', 'hard']);
      break;
    case 'restoreBackup':
    case 'deleteBackup':
      p.backup = await choose(t('target'), await recovery.list(s.repo));
      break;
  }
  return p;
}
