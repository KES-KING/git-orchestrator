import type { FileChange } from './repository';

export type ChangeGroup = 'staged' | 'unstaged' | 'conflict';
type Status = Pick<FileChange, 'id' | 'staged' | 'unstaged' | 'untracked' | 'conflict'>;
export function groupFiles<F extends Status>(files: F[], group: ChangeGroup): F[] {
  if (group === 'conflict') return files.filter((f) => f.conflict);
  return files.filter((f) => !f.conflict && (group === 'staged' ? f.staged : f.unstaged || f.untracked));
}
// The panel and host share the ordering of each group within the same Git snapshot.
export function selectionRanges(files: Status[], ids: Set<string>): [number, number][] {
  const ranges: [number, number][] = [];
  files.forEach((f, index) => {
    if (!ids.has(f.id)) return;
    const last = ranges.at(-1);
    if (last && last[1] === index - 1) last[1] = index;
    else ranges.push([index, index]);
  });
  return ranges;
}
export function rangeIds(files: FileChange[], group: ChangeGroup, ranges: [number, number][]) {
  const rows = groupFiles(files, group);
  if (ranges.at(-1)![1] >= rows.length) throw new Error('STALE_DIFF');
  return ranges.flatMap(([start, end]) => rows.slice(start, end + 1).map((f) => f.id));
}
export function deletionSide(f: Pick<FileChange, 'xy' | 'conflict' | 'untracked' | 'sub'>) {
  if (f.conflict || f.untracked || f.sub.startsWith('S')) return;
  if (f.xy[1] === 'D') return 'unstaged';
  if (f.xy[0] === 'D') return 'staged';
}
