import { randomUUID } from 'node:crypto';
import { Git, GitError, hash, type RunOptions } from './git';
import { snapshot, identify, fileProof } from './repository';
import { type Plan, type Step } from './planner';
import { guardIgnored } from './ignored';
import { Journal, type RecordEntry } from './journal';
import { Recovery } from './recovery';
import { diagnose, diagnosticFacts } from './diagnostics';
import { send, pushOutcome } from './remote';
import { editorSession, type EditorUI } from './editor';
export function commandName(args: string[]) {
  let i = 0;
  while (args[i] === '-c') i += 2;
  return args[i] ?? 'git';
}
export function describeStep(step: Step) {
  if (step.type === 'git' || step.type === 'commit')
    return 'git ' + step.args.map((a) => JSON.stringify(a)).join(' ');
  if (step.type === 'push')
    return (
      'git push ' +
      step.push.remote +
      ' ' +
      (step.push.lease ? '--force-with-lease ' : '') +
      step.push.source +
      ':' +
      step.push.ref
    );
  if (step.type === 'backup') return 'backup · ' + step.paths.length;
  if (step.type === 'refBackup') return 'backup ref · ' + step.oid;
  return step.type + ' ' + step.id;
}
export class Engine {
  private lanes = new Map<string, Promise<unknown>>();
  private plans = new Map<string, Plan>();
  private jobs = new Map<string, AbortController>();
  constructor(
    public g: Git,
    public journal: Journal,
    public recovery: Recovery,
    private helper: string,
    private ui: EditorUI,
  ) {}
  register(plan: Plan) {
    for (const [id, p] of this.plans) if (p.expires < Date.now()) this.plans.delete(id);
    if (this.plans.size >= 100) this.plans.delete(this.plans.keys().next().value!);
    this.plans.set(plan.id, plan);
    return plan;
  }
  cancel(id: string) {
    this.jobs.get(id)?.abort();
  }
  dispose() {
    for (const c of this.jobs.values()) c.abort();
    this.plans.clear();
  }
  async execute(id: string, reviewToken: string, group?: string) {
    this.g.assertTrusted();
    const plan = this.plans.get(id);
    if (!plan || plan.token !== reviewToken || plan.expires < Date.now()) throw new Error('STALE_PLAN');
    this.plans.delete(id);
    const lane = plan.s.repo.repositoryId,
      ctrl = new AbortController();
    const entry: RecordEntry = {
      id,
      repo: plan.s.repo.id,
      action: plan.action,
      before: plan.s.head,
      at: Date.now(),
      phase: 'queued',
      verified: false,
      steps: [],
      group,
      note: plan.background ? 'backgroundFetch' : undefined,
    };
    this.jobs.set(id, ctrl);
    this.journal.entries.push(entry);
    const previous = this.lanes.get(lane) ?? Promise.resolve();
    const task = previous.catch(() => {}).then(() => this.run(plan, entry, ctrl.signal));
    this.lanes.set(lane, task);
    task.catch(() => {});
    try {
      await this.journal.save();
      return await task;
    } finally {
      if (this.lanes.get(lane) === task) this.lanes.delete(lane);
      this.jobs.delete(id);
    }
  }
  private async run(plan: Plan, e: RecordEntry, signal: AbortSignal) {
    const repo = plan.s.repo,
      root = repo.root;
    let completed = 0,
      editor: Awaited<ReturnType<typeof editorSession>> | undefined;
    const phase = async (value: string) => {
      e.phase = value;
      await this.journal.save();
    };
    const confirmProofs = async () => {
      for (const [raw, proof] of plan.proofs)
        if ((await fileProof(repo, raw)) !== proof) throw new Error('STALE_DIFF');
    };
    const run = async (args: string[], opts: RunOptions = {}) => {
      this.g.assertTrusted();
      const flags = args
        .slice(1)
        .map((a) =>
          /^--?[a-z][a-z-]*(=|$)/i.test(a) ? a.split('=')[0] : a === '--' ? '--' : '#' + hash(a).slice(0, 8),
        );
      const step = {
        command: commandName(args),
        args: flags,
        at: Date.now(),
        ms: 0,
        exit: null as number | null,
        kind: 'running',
        summary: undefined as string | undefined,
      };
      e.steps.push(step);
      if (e.steps.length > 300) e.steps.shift();
      await this.journal.save();
      let last = 0;
      try {
        const actual = await this.g.run(root, args, {
          ...opts,
          priority: plan.background ? 0 : 3,
          signal,
          progress: (message) => {
            e.progress = message;
            if (Date.now() - last > 250) {
              last = Date.now();
              this.journal.changed();
            }
          },
          env: {
            ...opts.env,
            ...(opts.network && editor
              ? {
                  GIT_ASKPASS: editor.env.GIT_ASKPASS,
                  GO_EDITOR_RUNTIME: editor.env.GO_EDITOR_RUNTIME,
                  GO_EDITOR_HELPER: editor.env.GO_EDITOR_HELPER,
                  ELECTRON_RUN_AS_NODE: '1',
                  GO_EDITOR_TOKEN: editor.env.GO_EDITOR_TOKEN,
                  GO_EDITOR_PORT: editor.env.GO_EDITOR_PORT,
                }
              : {}),
          },
        });
        step.ms = actual.ms;
        step.exit = actual.code;
        step.kind = actual.kind;
        step.summary = e.progress;
        return actual;
      } catch (err) {
        step.ms = Date.now() - step.at;
        step.kind = err instanceof GitError ? err.result.kind : 'interrupted';
        throw err;
      } finally {
        delete e.progress;
        await this.journal.save();
      }
    };
    const must = async (args: string[], opts?: RunOptions) => {
      const result = await run(args, opts);
      if (result.code !== 0 || result.kind !== 'exit') throw new GitError(result);
      return result;
    };
    try {
      await phase('validating');
      if (signal.aborted) throw new Error('CANCELLED');
      const identity = await identify(this.g, repo.host, root);
      if (identity.id !== repo.id || identity.root !== root || identity.repositoryId !== repo.repositoryId)
        throw new Error('IDENTITY_CHANGED');
      if (plan.expires < Date.now() || (await snapshot(this.g, repo)).id !== plan.s.id)
        throw new Error('STALE_PLAN');
      await confirmProofs();
      for (const check of plan.checks) await check();
      await phase('running');
      if (
        !plan.background &&
        plan.steps.some((st) => st.type === 'push' || (st.type === 'git' && (st.editor || st.opts?.network)))
      ) {
        const waiting =
          <T>(fn: () => Promise<T>) =>
          async () => {
            await phase('awaiting-user');
            try {
              return await fn();
            } finally {
              if (!e.finished) await phase('running');
            }
          };
        editor = await editorSession(
          repo,
          this.helper,
          {
            todo: (r, a) => waiting(() => this.ui.todo(r, a))(),
            message: (m, a) => waiting(() => this.ui.message(m, a))(),
            credential: (p, a) => waiting(() => this.ui.credential(p, a))(),
          },
          signal,
        );
      }
      for (const step of plan.steps) {
        if (signal.aborted) throw new Error('CANCELLED');
        if (step.type === 'git') {
          if (['reset', 'restore', 'clean', 'apply'].includes(commandName(step.args))) await confirmProofs();
          if (plan.action === 'pull' && commandName(step.args) !== 'fetch') {
            const state = await snapshot(this.g, repo),
              oid = await this.g.text(root, ['rev-parse', '--verify', 'FETCH_HEAD^{commit}']);
            if (
              oid !== step.args.at(-1) ||
              state.head !== plan.s.head ||
              state.files.length ||
              state.operation !== 'none'
            )
              throw new Error('STALE_PLAN');
          }
          if (plan.action === 'pull' && commandName(step.args) === 'rebase' && plan.s.head) {
            const oid = step.args.at(-1)!;
            await guardIgnored(this.g, root, plan.s.head, oid, [oid + '..' + plan.s.head]);
          }
          if (plan.action === 'commitPush' && e.note === 'HOOK_CHANGED_COMMIT') break;
          await must(step.args, {
            ...step.opts,
            env: plan.background
              ? { GIT_ASKPASS: 'false', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never' }
              : step.editor
                ? editor?.env
                : undefined,
          });
        } else if (step.type === 'commit') {
          const tree = await this.g.text(root, ['write-tree']);
          await must(step.args, { input: step.message });
          const [head, newTree, body] = await Promise.all([
            this.g.text(root, ['rev-parse', 'HEAD']),
            this.g.text(root, ['show', '-s', '--format=%T', 'HEAD']),
            this.g.bytes(root, ['cat-file', 'commit', 'HEAD']),
          ]);
          e.after = head;
          const sep = body.indexOf('\n\n'),
            actual = body.subarray(sep + 2).toString();
          if (tree !== newTree || actual.replace(/\n$/, '') !== step.message.replace(/\n$/, '')) {
            e.note = 'HOOK_CHANGED_COMMIT';
            completed++;
            if (plan.action === 'commitPush') e.outcome = 'partially_completed';
            break;
          }
        } else if (step.type === 'push') {
          if (plan.action === 'commitPush') {
            const current = await snapshot(this.g, repo);
            if (current.head !== e.after || current.branch !== plan.s.branch) throw new Error('STALE_PLAN');
            step.push.source = e.after!;
          }
          e.targets = await this.g.withNetworkEnv(editor?.env ?? {}, () =>
            send(this.g, plan.s, step.push, run, signal),
          );
          e.outcome = pushOutcome(e.targets);
          if (completed && e.outcome !== 'succeeded') e.outcome = 'partially_completed';
          if (e.outcome === 'succeeded' && step.push.setUpstream) {
            const branch = step.push.sourceRef.slice('refs/heads/'.length);
            await must(['config', '--local', 'branch.' + branch + '.remote', step.push.remote]);
            await must(['config', '--local', 'branch.' + branch + '.merge', step.push.ref]);
          }
          if (e.outcome !== 'succeeded') {
            const code =
              e.targets.find((t) => t.diagnosticCode)?.diagnosticCode ??
              (e.targets.some((t) => t.outcome === 'failed') ? 'PUSH_REJECTED' : 'REMOTE_UNVERIFIED');
            e.diagnosis = diagnose(new Error(code));
            e.diagnosis.code = code;
          }
        } else if (step.type === 'backup') {
          e.recovery = await this.recovery.capture(plan.s, step.paths);
          await this.journal.save();
          continue;
        } else if (step.type === 'refBackup') {
          e.recovery = await this.recovery.ref(repo, step.oid);
          await this.journal.save();
          continue;
        } else if (step.type === 'restore') await this.recovery.restore(repo, step.id);
        else await this.recovery.remove(repo, step.id);
        completed++;
      }
      await phase('verifying');
      const next = await snapshot(this.g, repo);
      e.after = next.head;
      e.indexAfter = next.index;
      e.changedFiles = next.files.length;
      const beforeRefs = new Map(plan.s.refs.map((r) => [r.name, r.oid])),
        afterNames = new Set(next.refs.map((r) => r.name));
      e.changedRefs =
        next.refs.filter((r) => beforeRefs.get(r.name) !== r.oid).length +
        plan.s.refs.filter((r) => !afterNames.has(r.name)).length;
      if (next.files.some((f) => f.conflict)) e.outcome = 'conflicted';
      else if (
        next.operation !== 'none' &&
        ['rebase', 'interactive', 'continue', 'skip', 'cherryPick', 'revert', 'merge'].includes(plan.action)
      )
        e.outcome = 'awaiting-user';
      else if (plan.post && !(await plan.post(next))) e.outcome = 'outcome_unknown';
      else e.outcome ??= 'succeeded';
      e.verified = e.outcome === 'succeeded';
    } catch (error) {
      const next = await snapshot(this.g, repo).catch(() => undefined);
      e.after = next?.head;
      if (['cherryPick', 'revert'].includes(plan.action))
        e.pendingCommits = plan.steps
          .slice(e.steps.length)
          .flatMap((st) =>
            st.type === 'git' ? st.args.filter((a) => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(a)) : [],
          );
      e.diagnosis = await diagnosticFacts(this.g, repo, error, next, plan.action);
      const kind = error instanceof GitError ? error.result.kind : null;
      if (next?.files.some((f) => f.conflict)) e.outcome = 'conflicted';
      else if (signal.aborted || editor?.cancelled || kind === 'cancelled') e.outcome = 'cancelled';
      else if (
        completed === 0 &&
        e.steps.length &&
        next &&
        next.head === plan.s.head &&
        next.index !== plan.s.index
      )
        e.outcome = 'outcome_unknown';
      else if (
        kind === 'timeout' ||
        kind === 'signal' ||
        kind === 'stdin' ||
        kind === 'limit' ||
        !next ||
        (next.head !== plan.s.head && !completed)
      )
        e.outcome = 'outcome_unknown';
      else e.outcome = completed ? 'partially_completed' : 'failed';
    } finally {
      editor?.close();
      e.finished = Date.now();
      await phase('terminal');
    }
    return e;
  }
}
export async function createRepo(
  g: Git,
  journal: Journal,
  host: string,
  target: string,
  url: string | undefined,
  branch: string,
  review: () => Promise<boolean>,
  auth?: NodeJS.ProcessEnv,
) {
  const { emptyTarget } = await import('./planner');
  const { endpoint, token } = await import('./git');
  const path = await import('node:path');
  g.assertTrusted();
  await emptyTarget(target);
  if (url) endpoint(url);
  if (branch) await g.bytes(path.dirname(target), ['check-ref-format', 'refs/heads/' + token(branch)]);
  if (!(await review())) return;
  g.assertTrusted();
  await emptyTarget(target);
  const e: RecordEntry = {
    id: randomUUID(),
    repo: hash(host, target),
    action: url ? 'clone' : 'init',
    phase: 'running',
    at: Date.now(),
    steps: [],
    verified: false,
  };
  journal.entries.push(e);
  await journal.save();
  try {
    let args = url
      ? ['clone', ...(branch ? ['--branch', branch] : []), '--', url, target]
      : ['init', ...(branch ? ['--initial-branch=' + branch] : []), '--', target];
    const r = await g.run(path.dirname(target), args, { network: !!url, env: auth });
    e.steps.push({ command: args[0], args: [], at: e.at, ms: r.ms, exit: r.code, kind: r.kind });
    if (r.code !== 0 || r.kind !== 'exit') throw new GitError(r);
    const repo = await identify(g, host, target);
    if (repo.root !== target) throw new Error('WRONG_TARGET');
    e.repo = repo.id;
    e.outcome = 'succeeded';
    e.verified = true;
    return repo;
  } catch (err) {
    e.outcome = 'failed';
    e.diagnosis = diagnose(err);
    throw err;
  } finally {
    e.phase = 'terminal';
    e.finished = Date.now();
    await journal.save();
  }
}
