import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
export type Outcome =
  | 'succeeded'
  | 'failed'
  | 'conflicted'
  | 'cancelled'
  | 'partially_completed'
  | 'outcome_unknown'
  | 'awaiting-user';
export interface Step {
  command: string;
  args: string[];
  at: number;
  ms: number;
  exit: number | null;
  kind: string;
  summary?: string;
}
export interface TargetResult {
  endpoint: string;
  ref: string;
  source: string;
  diagnosticCode?: string;
  expected: string | null;
  observed?: string | null;
  outcome: Outcome;
  verified: boolean;
}
export interface RecordEntry {
  id: string;
  repo: string;
  group?: string;
  action: string;
  at: number;
  finished?: number;
  phase: string;
  outcome?: Outcome;
  verified: boolean;
  steps: Step[];
  progress?: string;
  pendingCommits?: string[];
  targets?: TargetResult[];
  diagnosis?: ReturnType<typeof import('./diagnostics').diagnose>;
  before?: string | null;
  after?: string | null;
  indexAfter?: string;
  changedFiles?: number;
  changedRefs?: number;
  note?: string;
  recovery?: string;
}
export class Journal {
  entries: RecordEntry[] = [];
  private pending: Promise<void> = Promise.resolve();
  constructor(
    private dir: string,
    public changed: () => void = () => {},
  ) {}
  get file() {
    return path.join(this.dir, 'journal-v1.json');
  }
  async load() {
    let raw;
    try {
      raw = JSON.parse(await fs.readFile(this.file, 'utf8'));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw e;
    }
    if (raw.version === 0 && Array.isArray(raw.entries)) {
      // Legacy entries contain only operation identity and start time; their outcome must be observed again.
      this.entries = raw.entries
        .filter(
          (e: RecordEntry) =>
            e && /^[a-f0-9-]{36}$/.test(e.id) && /^[a-f0-9]{64}$/.test(e.repo) && Number.isFinite(e.at),
        )
        .map((e: RecordEntry) => ({
          id: e.id,
          repo: e.repo,
          at: e.at,
          action: 'recovery',
          phase: 'verifying',
          verified: false,
          steps: [],
        }));
      await this.save();
      return;
    }
    if (raw.version !== 1 || !Array.isArray(raw.entries)) throw new Error('JOURNAL_VERSION');
    this.entries = raw.entries;
    this.trim();
  }
  private trim() {
    this.entries = this.entries
      .filter((e) => !e.finished || e.finished > Date.now() - 7 * 86400000)
      .slice(-1200);
  }
  async save() {
    this.trim();
    this.changed();
    const work = async () => {
      await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
      let data = JSON.stringify({ version: 1, entries: this.entries });
      while (Buffer.byteLength(data) > 20 * 1024 * 1024) {
        const old = this.entries.findIndex((x) => x.finished);
        if (old < 0) throw new Error('JOURNAL_LIMIT');
        this.entries.splice(old, 1);
        data = JSON.stringify({ version: 1, entries: this.entries });
      }
      const tmp = this.file + '.' + randomUUID();
      await fs.writeFile(tmp, data, { mode: 0o600 });
      await fs.rename(tmp, this.file);
    };
    this.pending = this.pending.catch(() => {}).then(work);
    await this.pending;
  }
  async reconcile(repo: string, head: string | null, operation: string) {
    let changed = false;
    for (const e of this.entries)
      if (e.repo === repo && !e.finished) {
        e.phase = 'terminal';
        e.outcome = operation === 'none' ? 'outcome_unknown' : 'awaiting-user';
        e.finished = Date.now();
        e.after = head;
        e.note = 'REOPENED';
        changed = true;
      }
    if (changed) await this.save();
  }
  report(host: string, gitVersion: string) {
    // Only structural fields can leave the journal. Ref names, URLs, user text and paths are never exported.
    return JSON.stringify(
      {
        schema: 1,
        host,
        gitVersion,
        operations: this.entries.map((e) => ({
          id: e.id,
          repo: e.repo,
          group: e.group,
          action: e.action,
          at: e.at,
          finished: e.finished,
          phase: e.phase,
          outcome: e.outcome,
          verified: e.verified,
          diagnosis: e.diagnosis,
          steps: e.steps.map(({ command, at, ms, exit, kind }) => ({ command, at, ms, exit, kind })),
          targets: e.targets?.map(({ endpoint, outcome, verified }) => ({ endpoint, outcome, verified })),
        })),
      },
      null,
      2,
    );
  }
}
