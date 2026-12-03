import type { FileMark, IconFont } from '../src/file-icons';
import type { RecordEntry } from '../src/journal';
import type { TodoRow } from '../src/editor';
import type { TaskRow } from '../src/tasks';
export type T = (key: string) => string;
export type FileRow = {
  id: string;
  label: string;
  icon?: FileMark;
  xy: string;
  sub: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflict: boolean;
  canRestore?: boolean;
};
export type Summary = {
  id: string;
  name: string;
  path: string;
  host: string;
  kind: string;
  shallow: boolean;
  partial: boolean;
  branch: string | null;
  head: string | null;
  count: number;
  counts: number[];
  upstream: string | null;
  ahead: number | null;
  push?: import('../src/push-target').OutgoingPush;
  behind: number | null;
  at: number;
  fetchAt: number | null;
  op: string;
  pin?: boolean;
  group?: string;
  last?: string;
  error?: string;
};
export type Edit = { id: string; rows?: TodoRow[]; text?: string };
export interface Model {
  type: 'state';
  session: string;
  revision: number;
  repo: string;
  snapshot: string;
  historyId: string;
  generation: number;
  language: string;
  trusted: boolean;
  repos: Summary[];
  tasks?: { count: number; active?: { id: string; name: string; members: TaskRow[] } };
  files: FileRow[];
  total: number;
  iconRevision: number;
  iconFonts: IconFont[];
  fileTotals?: Record<'conflict' | 'staged' | 'working', number>;
  draft: string;
  jobs: RecordEntry[];
  edit?: Edit;
}
declare function acquireVsCodeApi(): { postMessage: (m: unknown) => void };
const api = acquireVsCodeApi();
const sessionId = crypto.randomUUID();
let seq = 0;
export function send(type: string, payload: object = {}) {
  const id = sessionId + '-' + ++seq;
  api.postMessage({ v: 1, id, type, ...payload });
  return id;
}
export const date = (stamp: number | null | undefined, lang: string) =>
  stamp ? new Date(stamp).toLocaleString(lang) : '—';
export type Act = (key: string, extra?: object) => void;

export function context(m: Model) {
  return { repo: m.repo, snapshot: m.snapshot, generation: m.generation };
}
export function sameContext(a: { repo?: string; snapshot?: string; generation?: number }, m: Model) {
  return a.repo === m.repo && a.snapshot === m.snapshot && a.generation === m.generation;
}
