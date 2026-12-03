import { Git, fields, pathInput } from './git';
import type { Snapshot } from './repository';
export function isPointer(data: Buffer) {
  return (
    data.length < 2048 &&
    /^version https:\/\/git-lfs\.github\.com\/spec\/v1\r?\n(?:ext-[^\n]+\n)*oid sha256:[a-f0-9]{64}\r?\nsize \d+\s*$/.test(
      data.toString(),
    )
  );
}
export async function filteredPaths(g: Git, root: string, paths: Buffer[], cached = false) {
  if (!paths.length) return [];
  const data = fields(
    await g.bytes(root, ['check-attr', ...(cached ? ['--cached'] : []), '-z', '--stdin', 'filter'], {
      input: pathInput(paths),
    }),
  );
  const filtered: Buffer[] = [];
  for (let i = 0; i < data.length; i += 3) if (data[i + 2]?.toString() === 'lfs') filtered.push(data[i]);
  return filtered;
}
export async function protectLfs(g: Git, s: Snapshot, paths: Buffer[], committing: boolean) {
  const selected = await filteredPaths(g, s.repo.root, paths, committing);
  if (!selected.length) return;
  if ((await g.run(s.repo.root, ['lfs', 'version'])).code !== 0) throw new Error('LFS_UNAVAILABLE');
  if (!committing) {
    const filters = await Promise.all(
      ['filter.lfs.process', 'filter.lfs.clean'].map((k) => g.run(s.repo.root, ['config', '--get', k])),
    );
    if (filters.every((f) => f.code !== 0 || !f.out.toString().trim()))
      throw new Error('LFS_FILTER_UNCONFIGURED');
    return;
  }
  const index = fields(await g.bytes(s.repo.root, ['ls-files', '--stage', '-z']));
  const entries = new Map(
    index.map((b) => [
      b.subarray(b.indexOf(9) + 1).toString('base64'),
      b.subarray(0, b.indexOf(9)).toString().split(' '),
    ]),
  );
  for (const name of selected) {
    const item = entries.get(name.toString('base64'));
    if (!item || item[0] === '120000') continue;
    const size = Number(await g.text(s.repo.root, ['cat-file', '-s', item[1]]));
    if (size === 0) continue;
    if (size > 2048 || !isPointer(await g.bytes(s.repo.root, ['cat-file', 'blob', item[1]])))
      throw new Error('LFS_INDEX_NOT_POINTER');
  }
}
