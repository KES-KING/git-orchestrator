import type { Snapshot } from './repository';
import type { Params } from './actions';
import { GitError, type Git } from './git';

export function branchOptions(s: Snapshot) {
  return s.refs
    .filter((r) => !r.symbolic && r.type === 'commit' && /^refs\/(heads|remotes)\//.test(r.name))
    .map((r) => ({
      ref: r.name,
      name: r.name.replace(/^refs\/(heads|remotes)\//, ''),
      remote: r.name.startsWith('refs/remotes/'),
      checkedOut: !!r.checkedOut,
    }));
}

export async function deletionNeedsBackup(g: Git, s: Snapshot, name: string) {
  const branch = s.refs.find((r) => r.name === 'refs/heads/' + name && !r.symbolic);
  if (!branch) throw new Error('INVALID_REF');
  if (branch.checkedOut || name === s.branch) throw new Error('BRANCH_IN_USE');
  if (!s.head) return true;
  const upstream = s.refs.find((r) => r.name === branch.upstream);
  const targets = new Set([s.head, ...(upstream ? [upstream.oid] : [])]);
  for (const target of targets) {
    const result = await g.run(s.repo.root, ['merge-base', '--is-ancestor', branch.oid, target]);
    if (result.kind === 'exit' && result.code === 1) return true;
    if (result.kind !== 'exit' || result.code !== 0) throw new GitError(result);
  }
  return false;
}

export async function switchParams(
  s: Snapshot,
  ref: string,
  remoteNames: string[],
  chooseName: (suggestion: string) => Promise<string>,
): Promise<Params> {
  const branch = branchOptions(s).find((b) => b.ref === ref);
  if (!branch) throw new Error('INVALID_REF');
  if (!branch.remote) return { name: branch.name };
  const local = s.refs.filter((r) => r.name.startsWith('refs/heads/') && r.upstream === ref);
  if (local.length)
    return { name: (local.find((r) => r.name === 'refs/heads/' + s.branch) ?? local[0]).name.slice(11) };
  const remote = remoteNames
    .filter((r) => branch.name.startsWith(r + '/'))
    .sort((a, b) => b.length - a.length)[0];
  if (!remote) throw new Error('INVALID_REMOTE');
  const short = branch.name.slice(remote.length + 1);
  const exists = s.refs.some((r) => r.name === 'refs/heads/' + short);
  return { name: exists ? await chooseName(branch.name) : short, source: ref };
}
