import path from 'node:path';
import type { Snapshot } from './repository';

export interface TaskMember {
  repo: string;
  label: string;
  ref: string;
}
export interface BranchTask {
  id: string;
  name: string;
  members: TaskMember[];
}
export interface TaskState {
  tasks: BranchTask[];
  active?: string;
}
export interface TaskRow extends TaskMember {
  target: string;
  state: 'active' | 'otherBranch' | 'missingBranch' | 'unavailable';
  changes: number | null;
  ahead: number | null;
  behind: number | null;
  upstreamGone: boolean;
}
export function taskRows(task: BranchTask, states: ReadonlyMap<string, Snapshot>): TaskRow[] {
  return task.members.map((member) => {
    const saved = states.get(member.repo);
    const checkedOut =
      saved &&
      [...states.values()].find(
        (s) =>
          s.repo.repositoryId === saved.repo.repositoryId &&
          s.repo.kind !== 'bare' &&
          s.branch &&
          'refs/heads/' + s.branch === member.ref,
      );
    const s = checkedOut ?? saved;
    const ref = s?.refs.find((r) => r.name === member.ref);
    const upstreamGone = !!ref?.upstream && !s?.refs.some((r) => r.name === ref.upstream);
    const tracked = !!ref?.upstream && !upstreamGone && ref.tracking !== undefined;
    return {
      ...member,
      target: s?.repo.id ?? member.repo,
      label: s ? path.basename(s.repo.root) : member.label,
      state: !s ? 'unavailable' : !ref ? 'missingBranch' : checkedOut ? 'active' : 'otherBranch',
      changes: checkedOut ? checkedOut.files.length : null,
      ahead: checkedOut
        ? checkedOut.ahead
        : tracked
          ? Number(/ahead (\d+)/.exec(ref?.tracking ?? '')?.[1] ?? 0)
          : null,
      behind: checkedOut
        ? checkedOut.behind
        : tracked
          ? Number(/behind (\d+)/.exec(ref?.tracking ?? '')?.[1] ?? 0)
          : null,
      upstreamGone,
    };
  });
}
