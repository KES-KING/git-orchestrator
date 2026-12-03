import * as path from 'node:path';
import { Git, GitError, endpoint, hash, oidPattern, token } from './git';
import { diagnose } from './diagnostics';
import type { Snapshot } from './repository';
import type { Params } from './actions';
import type { TargetResult, Outcome } from './journal';
export async function remoteNames(g: Git, root: string) {
  return (await g.text(root, ['remote'])).split('\n').filter(Boolean);
}
export async function remoteName(g: Git, root: string, value: string) {
  if (!(await remoteNames(g, root)).includes(token(value))) throw new Error('UNKNOWN_REMOTE');
  return value;
}
// Toolbar commands use the current branch only when Git names a single target.
export async function toolbarTarget(g: Git, s: Snapshot, action: string): Promise<Params | undefined> {
  const root = s.repo.root;
  const remotes = await remoteNames(g, root);
  const tracking =
    s.branch && s.upstream
      ? (
          await g.text(root, [
            'for-each-ref',
            '--format=%(upstream:remotename)%00%(upstream:remoteref)',
            '--',
            'refs/heads/' + s.branch,
          ])
        ).split('\0')
      : [];
  const [remote, upstream] = tracking;
  if (action === 'fetch') {
    const target = remotes.includes(remote) ? remote : remotes.length === 1 ? remotes[0] : undefined;
    return target ? { remote: target } : undefined;
  }
  if (!s.branch || !remotes.includes(remote) || !upstream?.startsWith('refs/heads/')) return;
  const branch = upstream.slice(11);
  if (action === 'pull') return { remote, source: branch };
  // A triangular workflow or an explicit push refspec needs the full target picker.
  const configured = await g.run(root, [
    'config',
    '--get-regexp',
    '^(branch\\..*\\.pushremote|remote\\.pushdefault|remote\\..*\\.push|push\\.default)$',
  ]);
  if (configured.kind !== 'exit' || configured.code !== 1 || branch !== s.branch) return;
  return { remote, source: s.branch, target: branch };
}
export async function addresses(g: Git, root: string, remote: string, push: boolean) {
  await remoteName(g, root, remote);
  const urls = (await g.text(root, ['remote', 'get-url', ...(push ? ['--push'] : []), '--all', remote]))
    .split('\n')
    .map(endpoint);
  return [
    ...new Set(
      urls.map((u) => (!u.includes('://') && !/^(?:[^@/]+@)?[^/:]+:.+/.test(u) ? path.resolve(root, u) : u)),
    ),
  ];
}
export async function validRef(g: Git, root: string, value: string, kind = 'heads') {
  token(value);
  if (value === 'HEAD' || value.includes('@{') || value.startsWith('refs/')) throw new Error('INVALID_REF');
  const full = 'refs/' + kind + '/' + value;
  await g.bytes(root, ['check-ref-format', full]);
  return full;
}
export async function remoteOid(g: Git, root: string, url: string, ref: string, signal?: AbortSignal) {
  const data = await g.text(root, ['ls-remote', '--refs', '--', url, ref], { network: true, signal });
  if (!data) return null;
  const [id, name] = data.split('\t');
  if (!oidPattern.test(id) || name !== ref) throw new Error('REMOTE_RESPONSE');
  return id;
}
export interface PushPlan {
  remote: string;
  sourceRef: string;
  ref: string;
  source: string;
  deletion: boolean;
  lease: boolean;
  setUpstream: boolean;
  urls: { url: string; id: string; expected: string | null; range: string }[];
}
export async function pushPlan(
  g: Git,
  s: Snapshot,
  p: Params,
  kind: 'branch' | 'tag',
  lease: boolean,
  deletion: boolean,
  future = false,
): Promise<PushPlan> {
  const remote = await remoteName(g, s.repo.root, p.remote ?? ''),
    ref = await validRef(g, s.repo.root, p.target ?? '', kind === 'tag' ? 'tags' : 'heads');
  const sourceRef = deletion
    ? ''
    : await validRef(g, s.repo.root, p.source ?? s.branch ?? '', kind === 'tag' ? 'tags' : 'heads');
  const source = deletion ? '' : (s.refs.find((r) => r.name === sourceRef)?.oid ?? '');
  if (!deletion && !source && !future) throw new Error('SOURCE_NOT_FOUND');
  const urls = [];
  for (const url of await addresses(g, s.repo.root, remote, true)) {
    const expected = await remoteOid(g, s.repo.root, url, ref);
    let range = expected ?? '∅';
    if (expected && source) {
      const counts = await g.run(s.repo.root, [
        'rev-list',
        '--left-right',
        '--count',
        expected + '...' + source,
        '--',
      ]);
      if (counts.code === 0)
        range +=
          '  (−/+ ' +
          counts.out.toString().trim().replace('\t', ' / ') +
          ')\n' +
          (await g.text(s.repo.root, [
            'log',
            '--left-right',
            '--max-count=100',
            '--oneline',
            expected + '...' + source,
            '--',
          ]));
      else if (lease && !deletion) throw new Error('FETCH_BEFORE_LEASE');
    }
    if (!expected && source)
      range +=
        ' → ' +
        source +
        '\n' +
        (await g.text(s.repo.root, ['log', '--max-count=100', '--oneline', source, '--']));
    urls.push({ url, id: hash(url).slice(0, 16), expected, range });
  }
  return { remote, source, sourceRef, ref, lease, deletion, setUpstream: !!p.upstream, urls };
}
export type RunStep = (
  args: string[],
  options?: import('./git').RunOptions,
) => Promise<import('./git').RunResult>;
export async function send(
  g: Git,
  s: Snapshot,
  p: PushPlan,
  run: RunStep,
  signal?: AbortSignal,
): Promise<TargetResult[]> {
  const results: TargetResult[] = [];
  for (const { url, id, expected } of p.urls) {
    const desired = p.deletion ? null : p.source;
    const item: TargetResult = {
      endpoint: id,
      ref: p.ref,
      source: p.source,
      expected,
      verified: false,
      outcome: 'outcome_unknown',
    };
    if (signal?.aborted) {
      item.outcome = 'cancelled';
      results.push(item);
      continue;
    }
    let submitted = false;
    try {
      // Re-read every endpoint. Never repeat an already confirmed delivery.
      const before = await remoteOid(g, s.repo.root, url, p.ref, signal);
      if (before === desired) {
        item.outcome = 'succeeded';
        item.verified = true;
        item.observed = before;
        results.push(item);
        continue;
      }
      if (before !== expected) {
        item.outcome = 'failed';
        item.diagnosticCode = 'STALE_PLAN';
        item.observed = before;
        results.push(item);
        continue;
      }
      const args = [
        'push',
        '--porcelain',
        '--progress',
        '--no-follow-tags',
        '--recurse-submodules=no',
        ...(p.lease ? ['--force-with-lease=' + p.ref + ':' + (expected ?? '')] : []),
        '--',
        url,
        p.source + ':' + p.ref,
      ];
      submitted = true;
      const r = await run(args, { network: true });
      try {
        item.observed = await remoteOid(g, s.repo.root, url, p.ref);
      } catch {
        /* An unavailable endpoint cannot verify a delivery. */
      }
      item.verified = item.observed === desired;
      if (r.kind === 'exit' && r.code === 0 && item.verified) item.outcome = 'succeeded';
      else {
        item.diagnosticCode = diagnose(new GitError(r), s).code;
        if (
          r.kind === 'exit' &&
          r.code !== 0 &&
          (/rejected|non-fast-forward|authentication failed|permission denied|403|pre-receive hook/i.test(
            r.out.toString() + r.err.toString(),
          ) ||
            item.diagnosticCode === 'LFS')
        )
          item.outcome = 'failed';
      }
    } catch (e) {
      item.diagnosticCode = diagnose(e, s).code;
      if (!submitted) item.outcome = 'failed';
      if (e instanceof GitError && e.result.kind === 'cancelled') item.outcome = 'cancelled';
    }
    results.push(item);
  }
  return results;
}
export function pushOutcome(targets: TargetResult[]): Outcome {
  const outcomes = new Set(targets.map((t) => t.outcome));
  if (outcomes.size === 1) return targets[0].outcome;
  if (outcomes.has('succeeded')) return 'partially_completed';
  return outcomes.has('outcome_unknown') ? 'outcome_unknown' : 'failed';
}
