import { hash, type Git } from './git';
import type { Snapshot } from './repository';

export interface RepositoryInfo {
  owner?: string;
  ownerType: 'User' | 'Organization' | 'unknown';
  source: 'github' | 'git';
  start: string | null;
  end: string | null;
  canSignIn?: boolean;
}

export function githubRepository(remote: string): string | undefined {
  const scp = /^(?:git@)?github\.com:([^?#]+)$/i.exec(remote);
  let pathname = scp?.[1];
  if (!pathname) {
    try {
      const url = new URL(remote);
      if (
        !['https:', 'http:', 'ssh:', 'git:'].includes(url.protocol) ||
        url.hostname.toLowerCase() !== 'github.com' ||
        url.search ||
        url.hash
      )
        return;
      pathname = url.pathname.replace(/^\//, '');
    } catch {
      return;
    }
  }
  const slug = pathname.replace(/\/$/, '').replace(/\.git$/i, '');
  if (/^[\w-]+\/[\w.-]+$/.test(slug) && !['.', '..'].includes(slug.split('/')[1])) return slug;
}

type GetSession = (signIn: boolean) => Promise<string | undefined>;
function date(value: unknown): string | null {
  return typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}
export class RepositoryDetails {
  private cache = new Map<string, { info: RepositoryInfo; until: number }>();
  constructor(
    private token: GetSession,
    private request: typeof fetch = fetch,
  ) {}
  async read(g: Git, s: Snapshot, signIn: boolean, signal: AbortSignal): Promise<RepositoryInfo> {
    const opts = { signal };
    const names = (await g.text(s.repo.root, ['remote'], opts)).split('\n').filter(Boolean);
    const name = names.includes('origin') ? 'origin' : names[0];
    const slug = name && githubRepository(await g.text(s.repo.root, ['remote', 'get-url', '--', name], opts));
    const upstreamKey = slug && 'github:' + slug.toLowerCase();
    const historyKey = hash(
      s.repo.repositoryId,
      slug || '',
      s.head ?? '',
      s.refs
        .filter((r) => /^refs\/(heads|remotes|tags)\//.test(r.name))
        .map((r) => r.oid)
        .join(' '),
    );
    if (!signIn) {
      const cached = (upstreamKey && this.cache.get(upstreamKey)) || this.cache.get(historyKey);
      if (cached && cached.until > Date.now()) return cached.info;
    }
    let info: RepositoryInfo | undefined;
    let canSignIn = false;
    if (slug) {
      const token = await this.token(signIn).catch(() => undefined);
      signal.throwIfAborted();
      try {
        const response = await this.request('https://api.github.com/repos/' + slug, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'Git-Orchestrator',
            ...(token && { Authorization: 'Bearer ' + token }),
          },
          redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(5500)]),
        });
        if (response.ok) {
          const data = await response.json();
          if (typeof data.owner?.login === 'string' && ['User', 'Organization'].includes(data.owner.type)) {
            info = {
              owner: data.owner.login,
              ownerType: data.owner.type,
              source: 'github',
              start: date(data.created_at),
              end: date(data.pushed_at),
            };
          }
        } else canSignIn = !token && [401, 403, 404].includes(response.status);
      } catch {
        signal.throwIfAborted();
      }
    }
    if (!info) {
      const refs = ['--branches', '--remotes', '--tags', ...(s.head ? [s.head] : []), '--'];
      const [roots, last] = await Promise.all([
        g.text(
          s.repo.root,
          ['log', '--max-parents=0', '--format=%ct', '--no-show-signature', '--no-notes', ...refs],
          opts,
        ),
        g.text(
          s.repo.root,
          ['log', '-1', '--format=%ct', '--no-show-signature', '--no-notes', ...refs],
          opts,
        ),
      ]);
      const rootTimes = roots.split('\n').filter(Boolean).map(Number);
      const iso = (stamp: number) =>
        Number.isFinite(stamp) && Number.isFinite(new Date(stamp * 1000).getTime())
          ? new Date(stamp * 1000).toISOString()
          : null;
      info = {
        source: 'git',
        owner: slug ? slug.split('/')[0] : undefined,
        ownerType: 'unknown',
        start: iso(rootTimes.reduce((a, b) => Math.min(a, b), Infinity)),
        end: last ? iso(Number(last)) : null,
        canSignIn,
      };
    }
    signal.throwIfAborted();
    this.cache.set(info.source === 'github' && upstreamKey ? upstreamKey : historyKey, {
      info,
      until: Date.now() + (slug && info.source === 'git' ? 30000 : 300000),
    });
    if (this.cache.size > 64) this.cache.delete(this.cache.keys().next().value!);
    return info;
  }
}
