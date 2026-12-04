import { Git, fields, hash, resolveCommit, token, oidPattern } from './git';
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
  day?: string;
  direction?: 'incoming' | 'outgoing';
  offset?: number;
}
export interface CommitActivity {
  /** Sorted UTC day numbers preserve the author's recorded calendar date across time zones. */
  days: [number, number][];
  total: number;
}
export type HistoryScope = 'branch' | 'all';
type HistoryRange = Pick<Snapshot, 'historyId' | 'historyTips'>;
export class History {
  private cacheRevision = 0;
  private pages = new Map<string, Commit[]>();
  private dayIndex?: { key: string; ids: string[] };
  private activityCache = new Map<string, CommitActivity>();
  constructor(private g: Git) {}
  clear(repositoryId?: string) {
    this.cacheRevision++;
    const matches = (key: string) => !repositoryId || key.startsWith(repositoryId + ':');
    for (const cache of [this.pages, this.activityCache])
      for (const key of cache.keys()) if (matches(key)) cache.delete(key);
    if (this.dayIndex && matches(this.dayIndex.key)) this.dayIndex = undefined;
  }
  async range(s: Snapshot, scope: HistoryScope, ref?: string): Promise<HistoryRange> {
    if (scope === 'all' && !ref) return s;
    let tip = s.head;
    if (ref && ref !== 'HEAD') {
      const exact = s.refs.find((r) => r.name === ref && r.type === 'commit');
      tip = exact?.oid ?? (await resolveCommit(this.g, s.repo.root, ref));
    }
    return { historyId: hash(s.historyId, tip ?? ''), historyTips: tip ? [tip] : [] };
  }
  private async commitsOnDay(s: Snapshot, range: HistoryRange, date: string, signal?: AbortSignal) {
    const revision = this.cacheRevision;
    const key = s.repo.repositoryId + ':' + range.historyId + date;
    if (this.dayIndex?.key === key) return this.dayIndex.ids;
    const ids: string[] = [];
    let carry = '';
    const read = (line: string) => {
      if (!line) return;
      const oid = line.slice(11);
      if (line.slice(0, 10) === date && oidPattern.test(oid)) ids.push(oid);
    };
    if (range.historyTips.length) {
      await this.g.bytes(
        s.repo.root,
        [
          'log',
          '--stdin',
          '--topo-order',
          '--no-patch',
          '--no-decorate',
          '--no-color',
          '--no-notes',
          '--no-show-signature',
          '--format=%as %H',
          '--',
        ],
        {
          input: range.historyTips.join('\n') + '\n',
          signal,
          priority: 0,
          onStdout(chunk) {
            const lines = (carry + chunk.toString('ascii')).split(/\r?\n/);
            carry = lines.pop()!;
            lines.forEach(read);
          },
        },
      );
      read(carry);
    }
    if (revision === this.cacheRevision) this.dayIndex = { key, ids };
    return ids;
  }
  async activity(s: Snapshot, signal?: AbortSignal, range: HistoryRange = s): Promise<CommitActivity> {
    signal?.throwIfAborted();
    const revision = this.cacheRevision;
    const key = s.repo.repositoryId + ':' + range.historyId;
    const cached = this.activityCache.get(key);
    if (cached) return cached;
    const counts = new Map<string, number>();
    let total = 0,
      carry = '';
    const count = (date: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('HISTORY_FORMAT');
      counts.set(date, (counts.get(date) ?? 0) + 1);
      total++;
    };
    if (range.historyTips.length) {
      // Git walks the union of these exact tips once, including merges and detached HEAD.
      await this.g.bytes(
        s.repo.root,
        [
          'log',
          '--stdin',
          '--no-patch',
          '--no-notes',
          '--no-show-signature',
          '--no-decorate',
          '--no-color',
          '--format=%as',
          '--',
        ],
        {
          input: range.historyTips.join('\n') + '\n',
          signal,
          priority: 0,
          onStdout(chunk) {
            const lines = (carry + chunk.toString('ascii')).split(/\r?\n/);
            carry = lines.pop()!;
            for (const line of lines) count(line);
          },
        },
      );
      if (carry) count(carry);
    }
    const days: [number, number][] = [...counts]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, n]) => [Date.parse(date + 'T00:00:00Z') / 86400000, n]);
    if (days.some(([day]) => !Number.isInteger(day))) throw new Error('HISTORY_FORMAT');
    const result = { days, total };
    if (revision === this.cacheRevision) this.activityCache.set(key, result);
    if (this.activityCache.size > 16) this.activityCache.delete(this.activityCache.keys().next().value!);
    return result;
  }
  async page(s: Snapshot, q: Query = {}, signal?: AbortSignal, range: HistoryRange = s) {
    const revision = this.cacheRevision;
    const offset = q.offset ?? 0;
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 10000000) throw new Error('INVALID_PAGE');
    const key = s.repo.repositoryId + ':' + JSON.stringify([s.id, range.historyId, q]);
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
    let input: string | undefined;
    if (q.day) {
      const ids = (await this.commitsOnDay(s, range, q.day, signal)).slice(offset, offset + 200);
      if (!ids.length) return [];
      args.splice(args.indexOf('--topo-order'), 1, '--no-walk=unsorted', '--stdin');
      args.splice(args.indexOf('--skip=' + offset), 1);
      input = ids.join('\n') + '\n';
    } else if (q.direction) {
      const tracking = s.refs.find((r) => r.name === 'refs/heads/' + s.branch)?.upstream;
      const upstream = s.refs.find((r) => r.name === tracking)?.oid;
      if (!upstream || !s.head) return [];
      args.push(q.direction === 'outgoing' ? upstream + '..' + s.head : s.head + '..' + upstream);
    } else if (q.ref) args.push(await resolveCommit(this.g, s.repo.root, q.ref));
    else {
      if (!range.historyTips.length) return [];
      args.push('--stdin');
      input = range.historyTips.join('\n') + '\n';
    }
    args.push('--');
    if (q.path) args.push(q.path);
    const parts = fields(await this.g.bytes(s.repo.root, args, { signal, input })).map((b) => b.toString()),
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
    if (revision === this.cacheRevision) this.pages.set(key, rows);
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
