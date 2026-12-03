import { fields, type Git } from './git';
import type { Snapshot } from './repository';

export interface OutgoingPush {
  remote: string;
  branch: string;
  count: number;
  setUpstream: boolean;
}
function matchRef(pattern: string, ref: string) {
  const star = pattern.indexOf('*');
  if (star < 0) return pattern === ref ? '' : undefined;
  const prefix = pattern.slice(0, star),
    suffix = pattern.slice(star + 1);
  if (ref.startsWith(prefix) && ref.endsWith(suffix) && ref.length >= prefix.length + suffix.length)
    return ref.slice(prefix.length, ref.length - suffix.length);
}
export function fetchTrackingRef(specs: string[], source: string) {
  const found = new Set<string>();
  for (const raw of specs) {
    if (raw.startsWith('^')) {
      if (matchRef(raw.slice(1), source) !== undefined) return;
      continue;
    }
    const [pattern, destination] = raw.replace(/^\+/, '').split(':');
    const match = matchRef(pattern, source);
    if (match !== undefined && destination?.startsWith('refs/remotes/'))
      found.add(destination.replace('*', () => match));
  }
  if (found.size === 1) return [...found][0];
}
// This runs locally. Counting must refer to the same destination that the primary button will push.
export async function outgoingPush(g: Git, s: Snapshot, config: Buffer): Promise<OutgoingPush | undefined> {
  if (s.repo.kind === 'bare' || !s.head || !s.branch || s.operation !== 'none' || s.files.length) return;
  const entries = new Map<string, string[]>();
  const remotes = new Set<string>();
  for (const field of fields(config)) {
    const sep = field.indexOf(10);
    if (sep < 0) continue;
    const key = field.subarray(0, sep).toString(),
      value = field.subarray(sep + 1).toString();
    const values = entries.get(key);
    if (values) values.push(value);
    else entries.set(key, [value]);
    if (key.startsWith('remote.') && key.endsWith('.url')) remotes.add(key.slice(7, -4));
  }
  const last = (key: string) => entries.get(key)?.at(-1);
  const key = 'branch.' + s.branch + '.',
    trackRemote = last(key + 'remote');
  const remote =
    last(key + 'pushremote') ??
    last('remote.pushdefault') ??
    trackRemote ??
    (remotes.size === 1 ? [...remotes][0] : remotes.has('origin') ? 'origin' : undefined);
  if (!remote || !remotes.has(remote)) return;
  const prefix = 'remote.' + remote + '.',
    urls = entries.get(prefix + 'url') ?? [],
    pushes = entries.get(prefix + 'pushurl');
  const mode = last('push.default') ?? 'simple';
  if (
    urls.length !== 1 ||
    (pushes && (pushes.length !== 1 || pushes[0] !== urls[0])) ||
    entries.has(prefix + 'push') ||
    !['simple', 'upstream', 'tracking', 'current'].includes(mode) ||
    ['true', '1', 'yes', 'on', ''].includes(last(prefix + 'mirror') ?? 'false') ||
    [...entries.keys()].some((k) => k.startsWith('url.') && k.endsWith('.pushinsteadof'))
  )
    return;
  const merge = last(key + 'merge'),
    sameRemote = trackRemote === remote;
  if (sameRemote && merge && !merge.startsWith('refs/heads/')) return;
  if ((mode === 'upstream' || mode === 'tracking') && trackRemote && !sameRemote) return;
  if (sameRemote && merge && mode === 'simple' && merge !== 'refs/heads/' + s.branch) return;
  const branch =
    sameRemote && merge && (mode === 'upstream' || mode === 'tracking') ? merge.slice(11) : s.branch;
  const tracking = fetchTrackingRef(entries.get(prefix + 'fetch') ?? [], 'refs/heads/' + branch);
  if (!tracking) return;
  const tip = s.refs.find((r) => r.name === tracking)?.oid;
  const current = s.refs.find((r) => r.name === 'refs/heads/' + s.branch);
  let count: number;
  if (tip && tracking === current?.upstream && s.ahead !== null) count = s.ahead;
  else {
    // A new branch sends only commits that are absent from the remote's known branches.
    const excludes = new Set<string>();
    if (tip) excludes.add(tip);
    else {
      const specs = entries.get(prefix + 'fetch') ?? [];
      for (const raw of specs) {
        const [source, destination] = raw.replace(/^\+/, '').split(':');
        if (!source.startsWith('refs/heads/') || !destination?.startsWith('refs/remotes/')) continue;
        for (const ref of s.refs) {
          const match = matchRef(destination, ref.name);
          if (
            match !== undefined &&
            fetchTrackingRef(
              specs,
              source.replace('*', () => match),
            ) === ref.name
          )
            excludes.add(ref.oid);
        }
      }
    }
    const result = await g.run(s.repo.root, ['rev-list', '--count', '--stdin'], {
      input: [s.head, ...[...excludes].map((oid) => '^' + oid)].join('\n') + '\n',
    });
    if (result.kind !== 'exit' || result.code !== 0 || !/^\d+$/.test(result.out.toString().trim())) return;
    count = Number(result.out.toString().trim());
  }
  return { remote, branch, count, setUpstream: !trackRemote };
}
