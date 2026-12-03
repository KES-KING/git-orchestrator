import { Git, display, fields, hash, oidPattern } from './git';
import type { Snapshot } from './repository';

export interface HistoryFile {
  id: string;
  label: string;
  status: string;
  previous?: string;
}
export interface ComparedFile extends HistoryFile {
  added: number | null;
  deleted: number | null;
}
export interface TreeComparison {
  from: string;
  to: string;
  files: ComparedFile[];
  added: number;
  deleted: number;
}
export interface CommitDetail {
  oid: string;
  message: string;
  author: string;
  email: string;
  authorTime: string;
  committer: string;
  committerEmail: string;
  time: string;
  parents: string[];
  parent: string | null;
  refs: string[];
  branches: string[];
  files: HistoryFile[];
  boundary: boolean;
}
export interface MergedCommit {
  oid: string;
  subject: string;
}
function checkOid(oid: string) {
  if (!oidPattern.test(oid)) throw new Error('INVALID_OID');
}
async function metadata(g: Git, s: Snapshot, oid: string, signal?: AbortSignal) {
  checkOid(oid);
  const values = fields(
    await g.bytes(
      s.repo.root,
      [
        'show',
        '-s',
        '--no-notes',
        '--no-show-signature',
        '--format=%H%x00%P%x00%an%x00%ae%x00%aI%x00%cn%x00%ce%x00%cI%x00%B',
        oid,
        '--',
      ],
      { signal },
    ),
  ).map((value) => value.toString());
  const [actual, lineage, author, email, authorTime, committer, committerEmail, time, message] = values;
  if (actual !== oid || message === undefined) throw new Error('HISTORY_FORMAT');
  let parents = lineage.split(' ').filter(Boolean);
  if (s.repo.shallow && !parents.length) {
    const object = await g.text(s.repo.root, ['cat-file', 'commit', oid], { signal });
    parents = object
      .split('\n\n', 1)[0]
      .split('\n')
      .filter((l) => l.startsWith('parent '))
      .map((l) => l.slice(7));
  }
  parents.forEach(checkOid);
  return {
    oid,
    author,
    email,
    authorTime,
    committer,
    committerEmail,
    time,
    message: message.trimEnd(),
    parents,
  };
}
function comparisonParent(parents: string[], requested?: string) {
  if (requested !== undefined && !parents.includes(requested)) throw new Error('INVALID_PARENT');
  return requested ?? parents[0] ?? null;
}
async function changedFiles(g: Git, s: Snapshot, oid: string, parent: string | null, signal?: AbortSignal) {
  const records = fields(
    await g.bytes(
      s.repo.root,
      [
        'diff-tree',
        '--no-commit-id',
        '--no-ext-diff',
        '--no-textconv',
        '--raw',
        '--no-abbrev',
        '--root',
        '-r',
        '-M',
        '-z',
        ...(parent ? [parent] : []),
        oid,
        '--',
      ],
      { signal },
    ),
  );
  const result = [];
  for (let i = 0; i < records.length;) {
    const [fromMode, toMode, from, to, status] = records[i++].toString().slice(1).split(' ');
    const before = records[i++],
      after = /^[RC]/.test(status) ? records[i++] : before;
    if (!before || !after || !oidPattern.test(from) || !oidPattern.test(to)) throw new Error('DIFF_FORMAT');
    const file: HistoryFile = { id: hash(oid, parent ?? '', before, after), label: display(after), status };
    if (!after.equals(before)) file.previous = display(before);
    result.push({ file, from, to, fromMode, toMode });
  }
  return result;
}
export async function commitDetail(
  g: Git,
  s: Snapshot,
  oid: string,
  requested?: string,
  signal?: AbortSignal,
): Promise<CommitDetail> {
  const base = await metadata(g, s, oid, signal);
  const parent = comparisonParent(base.parents, requested);
  const boundary = !!(
    parent &&
    s.repo.shallow &&
    (await g.run(s.repo.root, ['cat-file', '-e', parent + '^{commit}'], { signal })).code !== 0
  );
  const [files, refs] = await Promise.all([
    boundary ? [] : changedFiles(g, s, oid, parent, signal),
    g.text(
      s.repo.root,
      ['for-each-ref', '--contains=' + oid, '--format=%(refname)', 'refs/heads', 'refs/remotes'],
      { signal },
    ),
  ]);
  const directRefs = s.refs
    .filter((r) => /^refs\/(heads|remotes|tags)\//.test(r.name) && (r.peeled || r.oid) === oid)
    .map((r) => r.name);
  if (s.head === oid) directRefs.unshift('HEAD');
  return {
    ...base,
    parent,
    boundary,
    refs: directRefs,
    branches: refs.split('\n').filter(Boolean),
    files: files.map((f) => f.file),
  };
}
export async function introducedCommits(
  g: Git,
  s: Snapshot,
  oid: string,
  offset: number,
  signal?: AbortSignal,
): Promise<MergedCommit[]> {
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10000000) throw new Error('INVALID_PAGE');
  const { parents } = await metadata(g, s, oid, signal);
  if (parents.length < 2) return [];
  const data = fields(
    await g.bytes(
      s.repo.root,
      [
        'log',
        '--topo-order',
        '--no-notes',
        '--no-show-signature',
        '--format=%H%x00%s',
        '-z',
        '--max-count=200',
        '--skip=' + offset,
        ...parents.slice(1),
        '--not',
        parents[0],
        '--',
      ],
      { signal },
    ),
  );
  const rows = [];
  for (let i = 0; i < data.length; i += 2) {
    const id = data[i].toString();
    checkOid(id);
    rows.push({ oid: id, subject: data[i + 1].toString() });
  }
  return rows;
}
export async function historicalFile(
  g: Git,
  s: Snapshot,
  oid: string,
  requested: string | undefined,
  id: string,
) {
  const { parents } = await metadata(g, s, oid);
  const parent = comparisonParent(parents, requested);
  return fileVersions(g, s, oid, parent, id);
}
export async function fileVersions(g: Git, s: Snapshot, oid: string, parent: string | null, id: string) {
  checkOid(oid);
  if (parent) checkOid(parent);
  const record = (await changedFiles(g, s, oid, parent)).find((r) => r.file.id === id);
  if (!record) throw new Error('STALE_DIFF');
  const blob = (id: string, mode: string) =>
    /^0+$/.test(id)
      ? Buffer.alloc(0)
      : mode === '160000'
        ? Buffer.from('Subproject commit ' + id + '\n')
        : g.bytes(s.repo.root, ['cat-file', 'blob', id], { limit: 4 * 1024 * 1024 });
  const versions = await Promise.all([blob(record.from, record.fromMode), blob(record.to, record.toMode)]);
  return { file: record.file, versions, parent };
}

export async function compareTrees(
  g: Git,
  s: Snapshot,
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<TreeComparison> {
  checkOid(from);
  checkOid(to);
  const [entries, data] = await Promise.all([
    changedFiles(g, s, to, from, signal),
    g.bytes(
      s.repo.root,
      [
        'diff-tree',
        '--no-commit-id',
        '-r',
        '-M',
        '--numstat',
        '-z',
        '--no-ext-diff',
        '--no-textconv',
        from,
        to,
        '--',
      ],
      { signal },
    ),
  ]);
  const stats = new Map<string, Pick<ComparedFile, 'added' | 'deleted'>>();
  const records = fields(data);
  for (let i = 0; i < records.length;) {
    const row = records[i++],
      tab = row.indexOf(9),
      end = row.indexOf(9, tab + 1);
    if (tab < 1 || end < 0) throw new Error('DIFF_FORMAT');
    const path = row.subarray(end + 1);
    const before = path.length ? path : records[i++],
      after = path.length ? path : records[i++];
    if (!before || !after) throw new Error('DIFF_FORMAT');
    const count = (b: Buffer) => {
      const text = b.toString('ascii');
      if (text === '-') return null;
      if (!/^\d+$/.test(text)) throw new Error('DIFF_FORMAT');
      return Number(text);
    };
    stats.set(hash(to, from, before, after), {
      added: count(row.subarray(0, tab)),
      deleted: count(row.subarray(tab + 1, end)),
    });
  }
  const files = entries.map(({ file }) => {
    const numbers = stats.get(file.id);
    if (!numbers) throw new Error('DIFF_FORMAT');
    return { ...file, ...numbers };
  });
  return {
    from,
    to,
    files,
    added: files.reduce((sum, f) => sum + (f.added ?? 0), 0),
    deleted: files.reduce((sum, f) => sum + (f.deleted ?? 0), 0),
  };
}
