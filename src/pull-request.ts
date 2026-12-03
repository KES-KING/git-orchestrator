import type { Git } from './git';
import { oidPattern } from './git';
import { githubRepository } from './repo-info';
import type { Snapshot } from './repository';

type CheckState = 'passed' | 'failed' | 'pending' | 'skipped';
export interface PullCheck {
  name: string;
  state: CheckState;
}
export interface PullSummary {
  state: 'none' | 'unavailable' | 'open';
  number?: number;
  title?: string;
  draft?: boolean;
  checks?: PullCheck[];
  checksIncomplete?: boolean;
}
type RepoData = { parent?: { full_name?: string } };
type Pull = {
  number: number;
  title: string;
  draft: boolean;
  head: { ref: string; sha: string; repo?: { full_name?: string } };
};
type Run = { name: string; status: string; conclusion: string | null };
type Status = { context: string; state: string };

export class PullRequests {
  private cache = new Map<string, { until: number; data: PullSummary }>();
  constructor(
    private token: () => Promise<string | undefined>,
    private request: typeof fetch = fetch,
  ) {}
  async read(g: Git, s: Snapshot, refresh: boolean, signal: AbortSignal): Promise<PullSummary> {
    if (!s.head || !s.branch) return { state: 'none' };
    const names = (await g.text(s.repo.root, ['remote'], { signal })).split('\n').filter(Boolean);
    const tracking = s.refs.find((r) => r.name === 'refs/heads/' + s.branch)?.upstream;
    const tracked = names
      .filter((n) => tracking?.startsWith('refs/remotes/' + n + '/'))
      .sort((a, b) => b.length - a.length)[0];
    const remote = tracked || (names.includes('origin') ? 'origin' : names[0]);
    if (!remote) return { state: 'none' };
    const slug = githubRepository(await g.text(s.repo.root, ['remote', 'get-url', '--', remote], { signal }));
    if (!slug) return { state: 'none' };
    const branch = tracked && tracking ? tracking.slice(('refs/remotes/' + tracked + '/').length) : s.branch;
    const key = JSON.stringify([
      slug.toLowerCase(),
      branch,
      s.head,
      s.refs.find((r) => r.name === tracking)?.oid,
    ]);
    const cached = this.cache.get(key);
    if (!refresh && cached && Date.now() < cached.until) return cached.data;
    const token = await this.token().catch(() => undefined);
    const get = async <T>(route: string): Promise<T> => {
      const response = await this.request('https://api.github.com/repos/' + route, {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'Git-Orchestrator',
          ...(token && { Authorization: 'Bearer ' + token }),
        },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
      });
      if (!response.ok) throw new Error('GITHUB_' + response.status);
      return response.json() as Promise<T>;
    };
    let data: PullSummary;
    try {
      const head = slug.split('/')[0] + ':' + branch;
      const pulls = (base: string) =>
        get<Pull[]>(
          base +
            '/pulls?' +
            new URLSearchParams({ state: 'open', head, sort: 'updated', direction: 'desc', per_page: '100' }),
        );
      const matches = (p: Pull) =>
        p.head?.ref === branch &&
        p.head?.repo?.full_name?.toLowerCase() === slug.toLowerCase() &&
        oidPattern.test(p.head.sha);
      let base = slug,
        pr = (await pulls(slug)).find(matches);
      if (!pr) {
        const parent = (await get<RepoData>(slug)).parent?.full_name;
        if (parent && githubRepository('https://github.com/' + parent) === parent) {
          base = parent;
          pr = (await pulls(parent)).find(matches);
        }
      }
      if (!pr) data = { state: 'none' };
      else {
        const checks: PullCheck[] = [];
        const statusBase = base + '/commits/' + pr.head.sha;
        const runs = async () => {
          for (let page = 1; page <= 10; page++) {
            const result = await get<{ total_count: number; check_runs: Run[] }>(
              statusBase + '/check-runs?filter=latest&per_page=100&page=' + page,
            );
            for (const run of result.check_runs)
              checks.push({
                name: run.name,
                state:
                  run.status !== 'completed'
                    ? 'pending'
                    : run.conclusion === 'success'
                      ? 'passed'
                      : ['neutral', 'skipped'].includes(run.conclusion ?? '')
                        ? 'skipped'
                        : 'failed',
              });
            if (page * 100 >= result.total_count || result.check_runs.length < 100) return true;
          }
          return false;
        };
        const statuses = async () => {
          const contexts = new Set<string>();
          for (let page = 1; page <= 10; page++) {
            const result = await get<{ statuses: Status[]; total_count: number }>(
              statusBase + '/status?per_page=100&page=' + page,
            );
            for (const row of result.statuses)
              if (!contexts.has(row.context)) {
                contexts.add(row.context);
                checks.push({
                  name: row.context,
                  state: row.state === 'success' ? 'passed' : row.state === 'pending' ? 'pending' : 'failed',
                });
              }
            if (page * 100 >= result.total_count || result.statuses.length < 100) return true;
          }
          return false;
        };
        const outcomes = await Promise.allSettled([runs(), statuses()]);
        const order: Record<CheckState, number> = { failed: 0, pending: 1, passed: 2, skipped: 3 };
        checks.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));
        data = {
          state: 'open',
          number: pr.number,
          title: pr.title,
          draft: pr.draft,
          checks,
          checksIncomplete: outcomes.some((r) => r.status === 'rejected' || !r.value),
        };
      }
    } catch {
      signal.throwIfAborted();
      data = { state: 'unavailable' };
    }
    signal.throwIfAborted();
    this.cache.set(key, { until: Date.now() + (data.state === 'unavailable' ? 15000 : 60000), data });
    if (this.cache.size > 64) this.cache.delete(this.cache.keys().next().value!);
    return data;
  }
}
