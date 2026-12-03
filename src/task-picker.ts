import * as v from 'vscode';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { many, pick, Dismissed } from './dialogs';
import type { Snapshot } from './repository';
import { taskRows, type TaskState, type BranchTask, type TaskMember } from './tasks';

export class WorkspaceTasks {
  private value: TaskState;
  private busy = false;
  constructor(
    private store: v.Memento,
    private states: ReadonlyMap<string, Snapshot>,
    private t: (key: string) => string,
  ) {
    this.value = store.get<TaskState>('branchTasks.v1') ?? { tasks: [] };
  }
  summary(hidden: readonly string[] = []) {
    const active = this.value.tasks.find((task) => task.id === this.value.active);
    return {
      count: this.value.tasks.length,
      active: active && {
        id: active.id,
        name: active.name,
        members: taskRows(active, this.states).filter(
          (m) => !hidden.includes(m.repo) && !hidden.includes(m.target),
        ),
      },
    };
  }
  refsFor(repo: string) {
    return (
      this.value.tasks
        .find((task) => task.id === this.value.active)
        ?.members.filter((member) => member.repo === repo)
        .map((member) => member.ref) ?? []
    );
  }
  async revealRepository(id: string) {
    const active = this.summary().active;
    if (!active || active.members.some((m) => m.repo === id || m.target === id)) return;
    const next = { tasks: this.value.tasks };
    await this.store.update('branchTasks.v1', next);
    this.value = next;
  }
  async manage(action: string) {
    if (this.busy) return;
    this.busy = true;
    try {
      const previous = this.value.tasks.find((task) => task.id === this.value.active);
      let next: TaskState;
      if (action === 'chooseTask') {
        const choice = await pick(this.t('chooseTask'), [
          { label: this.t('allRepos'), id: '' },
          ...this.value.tasks.map((task) => ({
            label: task.name,
            id: task.id,
            description: String(task.members.length) + ' ' + this.t('repos'),
          })),
        ]);
        next = { ...this.value, active: choice.id };
      } else if (action === 'removeTask' && previous) {
        if (
          (await v.window.showWarningMessage(
            this.t('removeTask') + ' · ' + previous.name,
            { modal: true },
            this.t('confirm'),
          )) !== this.t('confirm')
        )
          return;
        next = { tasks: this.value.tasks.filter((task) => task.id !== previous.id) };
      } else if (action === 'saveTask' || (action === 'editTask' && previous)) {
        const editing = action === 'editTask' ? previous : undefined;
        const name = await v.window.showInputBox({
          title: this.t('taskName'),
          value: editing?.name,
          ignoreFocusOut: true,
          validateInput: (value) =>
            value.trim() &&
            value.trim().length <= 100 &&
            !this.value.tasks.some(
              (task) =>
                task.id !== editing?.id && task.name.toLocaleLowerCase() === value.trim().toLocaleLowerCase(),
            )
              ? undefined
              : this.t('taskUnique'),
        });
        if (!name?.trim()) throw new Dismissed();
        const choices = [...this.states.values()]
          .filter((s) => s.refs.some((r) => r.name.startsWith('refs/heads/')))
          .map((s) => ({
            label: path.basename(s.repo.root),
            description: s.repo.root,
            id: s.repo.id,
            picked: !!editing?.members.some((member) => member.repo === s.repo.id),
          }));
        for (const member of editing?.members ?? [])
          if (!choices.some((row) => row.id === member.repo))
            choices.push({
              label: member.label,
              description: this.t('unavailable'),
              id: member.repo,
              picked: true,
            });
        if (!choices.length) {
          void v.window.showInformationMessage(this.t('noTaskBranches'));
          return;
        }
        const selected = await many(this.t('taskRepos'), choices);
        const members: TaskMember[] = [];
        for (const row of selected) {
          const s = this.states.get(row.id),
            old = editing?.members.find((member) => member.repo === row.id);
          const options =
            s?.refs
              .filter((r) => r.name.startsWith('refs/heads/'))
              .map((r) => ({ label: r.name.slice(11), ref: r.name })) ?? [];
          if (!options.length && old) {
            members.push(old);
            continue;
          }
          const current = old?.ref ?? 'refs/heads/' + s?.branch;
          options.sort(
            (a, b) => Number(b.ref === current) - Number(a.ref === current) || a.label.localeCompare(b.label),
          );
          const branch = await pick(this.t('taskBranch') + ' · ' + row.label, options);
          members.push({ repo: row.id, label: row.label, ref: branch.ref });
        }
        const task: BranchTask = { id: editing?.id ?? randomUUID(), name: name.trim(), members };
        next = { tasks: [...this.value.tasks.filter((item) => item.id !== task.id), task], active: task.id };
      } else return;
      await this.store.update('branchTasks.v1', next);
      this.value = next;
    } finally {
      this.busy = false;
    }
  }
}
