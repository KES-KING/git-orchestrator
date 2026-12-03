import { Git, fields, resolveCommit, token, oidPattern } from './git';
import { type Snapshot } from './repository';
export interface Commit {
  oid: string;
  parents: string[];
  author: string;
  email: string;
  committer: string;
  time: string;
  authorTime: string;
  subject: string;
  refs: string[];
}
export interface Query {
  ref?: string;
  author?: string;
  since?: string;
  until?: string;
  message?: string;
  path?: string;
  offset?: number;
}
export class History {
  private pages = new Map<string, Commit[]>();
  constructor(private g: Git) {}
  clear() {
    this.pages.clear();
  }
  async page(s: Snapshot, q: Query = {}, signal?: AbortSignal) {
    const offset = q.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10000000) throw new Error('INVALID_PAGE');
    const key = JSON.stringify([s.id, q]);
    if (this.pages.has(key)) return this.pages.get(key)!;
    if (!s.head && !s.refs.length) return [];
    const args = [
      'log',
      '--topo-order',
      '--no-show-signature',
      '--no-notes',
      '-z',
      '--format=%H%x00%P%x00%an%x00%ae%x00%cn%x00%cI%x00%aI%x00%s',
      '--max-count=200',
      '--skip=' + offset,
    ];
    for (const [prop, flag] of [
      ['author', '--author='],
      ['since', '--since='],
      ['until', '--until='],
      ['message', '--grep='],
    ] as const)
      if (q[prop]) args.push(flag + token(q[prop]!));
    if (q.path) args.push('--follow');
    if (q.ref) args.push(await resolveCommit(this.g, s.repo.root, q.ref));
    else args.push('--branches', '--remotes', '--tags', ...(s.head ? [s.head] : []));
    args.push('--');
    if (q.path) args.push(q.path);
    const parts = fields(await this.g.bytes(s.repo.root, args, { signal })).map((b) => b.toString()),
      rows: Commit[] = [];
    const labels = new Map<string, string[]>();
    if (s.head) labels.set(s.head, ['HEAD']);
    for (const ref of s.refs) {
      if (!/^refs\/(heads|remotes|tags)\//.test(ref.name)) continue;
      const id = ref.peeled || ref.oid;
      const list = labels.get(id) ?? [];
      list.push(ref.name);
      labels.set(id, list);
    }
    for (let i = 0; i < parts.length; i += 8) {
      const [oid, ps, author, email, committer, time, authorTime, subject] = parts.slice(i, i + 8);
      if (!oidPattern.test(oid) || subject === undefined) throw new Error('HISTORY_FORMAT');
      rows.push({
        oid,
        parents: ps ? ps.split(' ') : [],
        author,
        email,
        committer,
        time,
        authorTime,
        subject,
        refs: labels.get(oid) ?? [],
      });
    }
    if (s.repo.shallow)
      for (const row of rows)
        if (!row.parents.length) {
          const object = await this.g.text(s.repo.root, ['cat-file', 'commit', row.oid], { signal });
          row.parents = object
            .split('\n\n', 1)[0]
            .split('\n')
            .filter((l) => l.startsWith('parent '))
            .map((l) => l.slice(7))
            .filter((id) => oidPattern.test(id));
        }
    this.pages.set(key, rows);
    if (this.pages.size > 40) this.pages.delete(this.pages.keys().next().value!);
    return rows;
  }
}
export async function compare(
  g: Git,
  s: Snapshot,
  left: string,
  right: string,
  mode: 'trees' | 'base' | 'commits',
  pickBase?: (bases: string[]) => Promise<string>,
) {
  const live = (ref: string) => ref === ':index' || ref === ':worktree';
  const resolve = (ref: string) => (live(ref) ? Promise.resolve(ref) : resolveCommit(g, s.repo.root, ref));
  let [a, b] = await Promise.all([resolve(left), resolve(right)]);
  if (live(a) || live(b)) {
    if (mode !== 'trees' || s.repo.kind === 'bare') throw new Error('WORKTREE_COMPARISON_REQUIRED');
    const reverse = a === ':worktree' || (b !== ':worktree' && a === ':index'),
      cached = a !== ':worktree' && b !== ':worktree';
    const revisions = [...(!live(a) ? [a] : []), ...(!live(b) ? [b] : [])];
    const args = [...(reverse ? ['-R'] : []), ...(cached ? ['--cached'] : []), ...revisions];
    const text =
      a === b
        ? ''
        : await g.text(
            s.repo.root,
            ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--stat', '--patch', ...args, '--'],
            { limit: 4 * 1024 * 1024 },
          );
    return { from: a, to: b, base: undefined, text, diffArgs: args };
  }
  const from = a;
  let base: string | undefined;
  if (mode === 'base') {
    const bases = (await g.text(s.repo.root, ['merge-base', '--all', a, b])).split('\n');
    base = bases.length === 1 ? bases[0] : await pickBase?.(bases);
    if (!base || !bases.includes(base)) throw new Error('SELECT_MERGE_BASE');
    a = base;
  }
  const args =
    mode === 'commits'
      ? ['log', '--max-count=200', '--format=%h %s', a + '..' + b]
      : ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--stat', '--patch', a, b, '--'];
  return {
    from,
    to: b,
    base,
    diffArgs: mode === 'commits' ? undefined : [a, b],
    text: await g.text(s.repo.root, args, { limit: 4 * 1024 * 1024 }),
  };
}
