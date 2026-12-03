import * as path from 'node:path';
import { promises as fs } from 'node:fs';
import { Git, GitError, fields, hash, display, lossless, oidPattern } from './git';
import { outgoingPush, type OutgoingPush } from './push-target';
export interface Repo {
  id: string;
  repositoryId: string;
  worktreeId: string | null;
  host: string;
  root: string;
  gitDir: string;
  commonDir: string;
  kind: 'repository' | 'worktree' | 'submodule' | 'bare';
  objectFormat: string;
  shallow: boolean;
  partial: boolean;
}
export interface FileChange {
  id: string;
  raw: Buffer;
  original?: Buffer;
  label: string;
  xy: string;
  sub: string;
  modes: string[];
  staged: boolean;
  unstaged: boolean;
  conflict: boolean;
  untracked: boolean;
}
export interface Ref {
  name: string;
  oid: string;
  type: string;
  upstream: string;
  tracking?: string;
  peeled?: string;
  symbolic?: string;
  checkedOut?: boolean;
}
export interface Snapshot {
  id: string;
  historyId: string;
  historyTips: string[];
  generation: number;
  at: number;
  repo: Repo;
  head: string | null;
  branch: string | null;
  upstream: string | null;
  ahead: number | null;
  behind: number | null;
  operation: string;
  files: FileChange[];
  refs: Ref[];
  index: string;
  fetchAt: number | null;
  push?: OutgoingPush;
}
function firstFields(b: Buffer, count: number) {
  const meta: string[] = [];
  let start = 0;
  while (meta.length < count) {
    const end = b.indexOf(32, start);
    if (end < 0) throw new Error('STATUS_FORMAT');
    meta.push(b.subarray(start, end).toString('ascii'));
    start = end + 1;
  }
  return { meta, raw: b.subarray(start) };
}
export function parseStatus(buffer: Buffer) {
  const parts = fields(buffer),
    files: FileChange[] = [];
  const headers = new Map<string, string>();
  for (let i = 0; i < parts.length; i++) {
    const b = parts[i],
      type = String.fromCharCode(b[0]);
    if (type === '#') {
      const line = b.toString();
      const split = line.indexOf(' ', 2);
      headers.set(line.slice(2, split), line.slice(split + 1));
      continue;
    }
    if (type === '!') continue;
    if (!['1', '2', 'u', '?'].includes(type)) throw new Error('STATUS_FORMAT');
    const { meta, raw } = firstFields(b, { '1': 8, '2': 9, u: 10, '?': 1 }[type as '1']);
    const original = type === '2' ? parts[++i] : undefined;
    if (!raw.length || (type === '2' && !original?.length)) throw new Error('STATUS_FORMAT');
    const xy = meta[1] || '??',
      untracked = type === '?',
      conflict = type === 'u';
    files.push({
      id: hash(raw),
      raw,
      original,
      label: display(raw),
      xy,
      sub: meta[2] || '',
      modes: meta.slice(3, conflict ? 7 : 6),
      staged: !untracked && !conflict && xy[0] !== '.',
      unstaged: !untracked && !conflict && xy[1] !== '.',
      conflict,
      untracked,
    });
  }
  return { headers, files };
}
export async function identify(g: Git, host: string, candidate: string): Promise<Repo> {
  const rootCandidate = await fs.realpath(candidate);
  const read = (args: string[]) => g.text(rootCandidate, ['rev-parse', ...args]);
  const [bare, gitDir, commonDir, format, shallow] = await Promise.all([
    read(['--is-bare-repository']),
    read(['--absolute-git-dir']).then((p) => fs.realpath(p)),
    read(['--path-format=absolute', '--git-common-dir']).then((p) => fs.realpath(p)),
    read(['--show-object-format']),
    read(['--is-shallow-repository']),
  ]);
  const root = bare === 'true' ? gitDir : await fs.realpath(await read(['--show-toplevel']));
  const repositoryId = hash(host, commonDir),
    worktreeId = bare === 'true' ? null : hash(host, gitDir);
  const superRoot = bare === 'true' ? '' : await read(['--show-superproject-working-tree']);
  const partial = await g.run(root, [
    'config',
    '--get-regexp',
    '^(extensions\\.partialclone|remote\\..*\\.promisor)$',
  ]);
  return {
    id: worktreeId ?? repositoryId,
    repositoryId,
    worktreeId,
    host,
    root,
    gitDir,
    commonDir,
    kind:
      bare === 'true' ? 'bare' : superRoot ? 'submodule' : gitDir !== commonDir ? 'worktree' : 'repository',
    objectFormat: format,
    shallow: shallow === 'true',
    partial: partial.code === 0,
  };
}
export async function discover(
  g: Git,
  host: string,
  roots: string[],
  depth: number,
  exclude: string[],
  signal?: AbortSignal,
) {
  const queue = roots.map((root) => ({ root, level: 0 })),
    found = new Map<string, Repo>(),
    seen = new Set<string>();
  const end = Date.now() + 15000;
  let count = 0;
  for (let i = 0; i < queue.length && count < 1200 && Date.now() < end && !signal?.aborted; i++) {
    const { root, level } = queue[i];
    let entries;
    try {
      const real = await fs.realpath(root);
      if (seen.has(real)) continue;
      seen.add(real);
      entries = await fs.readdir(real, { withFileTypes: true });
    } catch {
      continue;
    }
    count++;
    const names = new Set(entries.map((e) => e.name));
    if (level === 0 || names.has('.git') || (names.has('HEAD') && names.has('objects'))) {
      try {
        const repo = await identify(g, host, root);
        found.set(repo.id, repo);
        if (repo.kind === 'bare') continue;
      } catch (e) {
        if (!(e instanceof GitError)) throw e;
      }
    }
    if (level < depth)
      for (const e of entries)
        if (e.isDirectory() && !e.name.startsWith('.') && !exclude.includes(e.name) && queue.length < 2400)
          queue.push({ root: path.join(root, e.name), level: level + 1 });
  }
  return [...found.values()];
}
export async function operation(repo: Repo) {
  for (const [file, name] of [
    ['rebase-merge', 'rebase'],
    ['rebase-apply', 'rebase'],
    ['MERGE_HEAD', 'merge'],
    ['CHERRY_PICK_HEAD', 'cherry-pick'],
    ['REVERT_HEAD', 'revert'],
    ['BISECT_LOG', 'bisect'],
  ]) {
    try {
      await fs.stat(path.join(repo.gitDir, file));
      return name;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    }
  }
  try {
    const todo = await fs.readFile(path.join(repo.gitDir, 'sequencer', 'todo'), 'utf8');
    if (todo.startsWith('revert ')) return 'revert';
    if (todo.startsWith('pick ')) return 'cherry-pick';
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
  }
  return 'none';
}
export async function snapshot(
  g: Git,
  repo: Repo,
  generation = 0,
  taskRefs: string[] = [],
): Promise<Snapshot> {
  const root = repo.root,
    bare = repo.kind === 'bare';
  const [status, refData, index, op, config, fetch, shallowBoundary, taskTracking] = await Promise.all([
    bare
      ? Buffer.alloc(0)
      : g.bytes(root, [
          '--no-optional-locks',
          'status',
          '--porcelain=v2',
          '-z',
          '--branch',
          '--untracked-files=all',
          '--ignore-submodules=none',
        ]),
    g.bytes(root, [
      'for-each-ref',
      '--format=%(refname)%00%(objectname)%00%(objecttype)%00%(upstream)%00%(*objectname)%00%(symref)%00%(if)%(worktreepath)%(then)1%(end)',
    ]),
    bare ? Buffer.alloc(0) : g.bytes(root, ['ls-files', '--stage', '-z']),
    operation(repo),
    g.run(root, [
      'config',
      '--null',
      '--get-regexp',
      '^(branch\\.|remote\\.|push\\.|url\\.|user\\.|commit\\.|core\\.hookspath)',
    ]),
    fs.stat(path.join(repo.gitDir, 'FETCH_HEAD')).catch(() => undefined),
    fs.readFile(path.join(repo.commonDir, 'shallow')).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
      return Buffer.alloc(0);
    }),
    taskRefs.length
      ? g.text(root, ['for-each-ref', '--format=%(refname)%00%(upstream:track,nobracket)', '--', ...taskRefs])
      : '',
  ]);
  if (config.kind !== 'exit' || (config.code !== 0 && config.code !== 1)) throw new GitError(config);
  const tracking = new Map(taskTracking.split('\n').map((line) => line.split('\0') as [string, string]));
  const refs: Ref[] = refData
    .toString()
    .trimEnd()
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const [name, oid, type, upstream, peeled, symbolic, used] = l.split('\0');
      return {
        name,
        oid,
        type,
        upstream: upstream || '',
        peeled,
        symbolic,
        checkedOut: used === '1',
        tracking: tracking.get(name),
      };
    });
  const { headers, files } = parseStatus(status);
  let head = headers.get('branch.oid') ?? '',
    branch = headers.get('branch.head') ?? '';
  if (bare) {
    const [h, b] = await Promise.all([
      g.run(root, ['rev-parse', '--verify', 'HEAD']),
      g.run(root, ['symbolic-ref', '--short', '-q', 'HEAD']),
    ]);
    head = h.out.toString().trim();
    branch = b.out.toString().trim();
  }
  const upstream = headers.get('branch.upstream') ?? null,
    ab = headers.get('branch.ab')?.match(/^\+(\d+) -(\d+)$/);
  const tips = new Set(refs.filter((r) => /^refs\/(heads|remotes|tags)\//.test(r.name)).map((r) => r.oid));
  if (oidPattern.test(head)) tips.add(head);
  const historyTips = [...tips].sort();
  const replacements = refs
    .filter((r) => r.name.startsWith('refs/replace/'))
    .map((r) => r.name + ' ' + r.oid);
  const historyId = hash(
    repo.repositoryId,
    head,
    historyTips.join('\n'),
    replacements.join('\n'),
    shallowBoundary,
  );
  const state: Snapshot = {
    id: hash(repo.id, status, refData, index, op, config.out, head, branch, shallowBoundary),
    historyId,
    historyTips,
    generation,
    repo: { ...repo, shallow: shallowBoundary.length > 0 },
    at: Date.now(),
    head: oidPattern.test(head) ? head : null,
    branch: branch && branch !== '(detached)' ? branch : null,
    upstream,
    ahead: ab ? Number(ab[1]) : null,
    behind: ab ? Number(ab[2]) : null,
    operation: op,
    files,
    refs,
    index: hash(index),
    fetchAt: fetch?.mtimeMs ?? null,
  };
  state.push = await outgoingPush(g, state, config.out);
  return state;
}
export async function safeFile(repo: Repo, raw: Buffer) {
  const relative = lossless(raw);
  if (
    !relative ||
    path.isAbsolute(relative) ||
    relative.split(/[\\/]/).some((p) => p === '..' || p.toLowerCase() === '.git') ||
    relative.includes('\0')
  )
    throw new Error('INVALID_PATH');
  const target = path.resolve(repo.root, relative);
  let parent = path.dirname(target);
  while (parent !== repo.root) {
    if (!parent.startsWith(repo.root + path.sep)) throw new Error('INVALID_PATH');
    const info = await fs.lstat(parent).catch((e) => {
      if (e.code !== 'ENOENT') throw e;
    });
    if (info && (!info.isDirectory() || info.isSymbolicLink())) throw new Error('PATH_PARENT_CHANGED');
    parent = path.dirname(parent);
  }
  return target;
}
export async function fileProof(repo: Repo, raw: Buffer) {
  // Git accepts raw paths on stdin. Preserve those same bytes on POSIX for content checks.
  let file: string | Buffer;
  try {
    file = await safeFile(repo, raw);
  } catch (e) {
    if (!(e instanceof Error) || e.message !== 'PATH_ENCODING' || process.platform === 'win32') throw e;
    const segments = fields(raw, 47);
    if (segments.some((p) => ['..', '.git', '', '.'].includes(p.toString('ascii'))))
      throw new Error('INVALID_PATH');
    let parent = Buffer.from(repo.root);
    for (const part of segments.slice(0, -1)) {
      parent = Buffer.concat([parent, Buffer.from('/'), part]);
      const info = await fs.lstat(parent).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
      if (info && !info.isDirectory()) throw new Error('PATH_PARENT_CHANGED');
    }
    file = Buffer.concat([Buffer.from(repo.root + '/'), raw]);
  }
  try {
    const s = await fs.lstat(file);
    if (s.isSymbolicLink()) return hash('link', await fs.readlink(file, { encoding: 'buffer' }));
    if (s.isDirectory()) return 'directory';
    if (!s.isFile()) throw new Error('FILE_TYPE');
    const digest = (await import('node:crypto')).createHash('sha256');
    const stream = (await import('node:fs')).createReadStream(file);
    for await (const chunk of stream) digest.update(chunk);
    return hash(String(s.mode), digest.digest());
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 'absent';
    throw e;
  }
}
export function selected(s: Snapshot, ids: string[]) {
  if (!ids.length) throw new Error('SELECT_FILES');
  const lookup = new Map<string, FileChange>();
  for (const f of s.files) if (!lookup.has(f.id)) lookup.set(f.id, f);
  return [...new Set(ids)].map((id) => {
    const f = lookup.get(id);
    if (!f) throw new Error('STALE_DIFF');
    return f;
  });
}
