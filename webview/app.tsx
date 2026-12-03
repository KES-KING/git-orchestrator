import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { translator } from '../src/strings';
import type { Commit, Query } from '../src/history';
import type { RecordEntry } from '../src/journal';
import type { TodoRow } from '../src/editor';
import type { Ref } from '../src/repository';
type T = (key: string) => string;
type FileRow = {
  id: string;
  label: string;
  xy: string;
  sub: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflict: boolean;
};
type Summary = {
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
  behind: number | null;
  at: number;
  fetchAt: number | null;
  op: string;
  pin?: boolean;
  group?: string;
  last?: string;
  error?: string;
};
type Edit = { id: string; rows?: TodoRow[]; text?: string };
interface Model {
  type: 'state';
  session: string;
  revision: number;
  repo: string;
  snapshot: string;
  generation: number;
  language: string;
  trusted: boolean;
  repos: Summary[];
  files: FileRow[];
  refs: Ref[];
  refTotal: number;
  total: number;
  draft: string;
  jobs: RecordEntry[];
  tab?: Tab;
  edit?: Edit;
}
type Tab = 'repos' | 'changes' | 'history' | 'refs' | 'jobs';
type Store = { tabs?: Record<string, Tab> };
declare function acquireVsCodeApi(): {
  postMessage: (m: unknown) => void;
  setState: (s: Store) => void;
  getState: () => Store | undefined;
};
const api = acquireVsCodeApi();
let seq = 0;
function send(type: string, payload: object = {}) {
  const id = String(++seq);
  api.postMessage({ v: 1, id, type, ...payload });
  return id;
}
const date = (stamp: number | null | undefined, lang: string) =>
  stamp ? new Date(stamp).toLocaleString(lang) : '—';
type Act = (key: string, extra?: object) => void;
function Tools({ t, act, items }: { t: T; act: Act; items: string[] }) {
  return (
    <div className="tools">
      {items.map((k) => (
        <button key={k} onClick={() => act(k)}>
          {t(k)}
        </button>
      ))}
    </div>
  );
}
function Repos({ m, t, act, select }: { m: Model; t: T; act: Act; select: (id: string) => void }) {
  const [term, setTerm] = useState(''),
    [filter, setFilter] = useState('all');
  const rows = m.repos
    .filter(
      (r) =>
        (r.name + ' ' + r.path + ' ' + (r.group ?? ''))
          .toLocaleLowerCase()
          .includes(term.toLocaleLowerCase()) &&
        (filter === 'all' ||
          (filter === 'dirty' && r.count > 0) ||
          (filter === 'outgoing' && (r.ahead ?? 0) > 0) ||
          (filter === 'errors' &&
            (!!r.error || ['failed', 'outcome_unknown', 'partially_completed'].includes(r.last ?? ''))) ||
          (filter === 'running' &&
            (r.op !== 'none' ||
              ['running', 'queued', 'validating', 'awaiting-user'].includes(r.last ?? '')))),
    )
    .sort(
      (a, b) =>
        Number(!!b.pin) - Number(!!a.pin) ||
        (a.group ?? '').localeCompare(b.group ?? '') ||
        a.name.localeCompare(b.name),
    );
  return (
    <>
      <div className="toolbar">
        <input
          type="search"
          aria-label={t('search')}
          placeholder={t('search')}
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <select aria-label={t('filter')} value={filter} onChange={(e) => setFilter(e.target.value)}>
          {['all', 'dirty', 'outgoing', 'errors', 'running'].map((k) => (
            <option key={k} value={k}>
              {t(k)}
            </option>
          ))}
        </select>
        <Tools {...{ t, act }} items={['add', 'init', 'clone']} />
      </div>
      <div className="repo-list">
        {rows.map((r) => (
          <article key={r.id} className={r.id === m.repo ? 'repo selected' : 'repo'}>
            <div>
              <button className="repo-link" aria-label={r.name} title={r.path} onClick={() => select(r.id)}>
                {r.pin ? '★ ' : ''}
                {r.name}
              </button>
              <span className="branch">{r.branch ?? t(r.head ? 'detached' : 'unborn')}</span>
              {r.group && <span>{r.group}</span>}
            </div>
            <p className="path">
              {r.host} · {r.path}
            </p>
            <p>
              {['staged', 'unstaged', 'untracked', 'conflict'].map((k, i) => (
                <span className="metric" key={k}>
                  {t(k)} <b>{r.counts[i]}</b>
                </span>
              ))}
            </p>
            <p>
              {r.upstream ? r.upstream + ' ↑' + (r.ahead ?? '—') + ' ↓' + (r.behind ?? '—') : t('noUpstream')}{' '}
              · {t('lastFetch')} {date(r.fetchAt, m.language)}
            </p>
            <small>
              {t('observed')} {date(r.at, m.language)}
              {r.last ? ' · ' + t(r.last) : ''}
              {r.error ? ' · ' + r.error : ''}
            </small>
          </article>
        ))}
      </div>
      {!rows.length && <p>{t(m.repos.length ? 'nothing' : 'noRepos')}</p>}
      {m.repos.length > 0 && (
        <Tools {...{ t, act }} items={['pin', 'group', 'batchFetch', 'batchPush', 'timeline']} />
      )}
    </>
  );
}
function Pager({
  offset,
  count,
  size,
  t,
  set,
}: {
  offset: number;
  count: number;
  size: number;
  t: T;
  set: (n: number) => void;
}) {
  return (
    <div className="pager">
      <button disabled={offset === 0} onClick={() => set(offset - size)}>
        {t('previous')}
      </button>
      <span>
        {t('page')} {1 + Math.floor(offset / size)}
      </span>
      <button disabled={offset + size >= count} onClick={() => set(offset + size)}>
        {t('next')}
      </button>
    </div>
  );
}
function Changes({ m, t, act, ctx }: { m: Model; t: T; act: Act; ctx: () => object }) {
  const [files, setFiles] = useState(m.files),
    [offset, setOffset] = useState(0),
    [text, setText] = useState(m.draft);
  const pending = useRef(''),
    draftRef = useRef(m.draft),
    server = useRef(m.draft);
  useEffect(() => {
    setFiles(m.files);
    setOffset(0);
    pending.current = '';
  }, [m.session, m.snapshot, m.generation]);
  useEffect(() => {
    if (server.current !== m.draft) {
      server.current = m.draft;
      if (!m.draft) {
        setText('');
        draftRef.current = '';
      }
    }
  }, [m.draft]);
  useEffect(() => {
    const read = (e: MessageEvent) => {
      const a = e.data;
      if (
        a.type === 'files' &&
        a.repo === m.repo &&
        a.snapshot === m.snapshot &&
        a.generation === m.generation &&
        a.requestId === pending.current
      ) {
        setFiles(a.files);
        setOffset(a.offset);
      }
    };
    window.addEventListener('message', read);
    return () => window.removeEventListener('message', read);
  }, [m.repo, m.snapshot, m.generation]);
  return (
    <>
      <Tools t={t} act={act} items={['stage', 'unstage', 'stashCreate', 'action']} />
      {(['conflict', 'staged', 'unstaged', 'untracked'] as const).map((side) => {
        const rows = files.filter((f) => f[side]);
        return (
          <section key={side}>
            <h3>
              {t(side)} <span>{rows.length}</span>
            </h3>
            {rows.map((f) => (
              <div className="file" key={f.id}>
                <code>{f.xy}</code>
                <button className="path-link" onClick={() => act('diff', { selection: [f.id], side })}>
                  {f.label}
                </button>
                {f.sub.startsWith('S') && <code>{f.sub}</code>}
                <div className="tools">
                  {[
                    side === 'staged' ? 'unstage' : 'stage',
                    ...(side === 'conflict'
                      ? ['editFile']
                      : [side === 'staged' ? 'unstageLines' : 'stageLines']),
                    'fileHistory',
                  ].map((key) => (
                    <button key={key} onClick={() => act(key, { selection: [f.id], side })}>
                      {t(key)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {!rows.length && <small>{t('empty')}</small>}
          </section>
        );
      })}
      {m.total > 250 && (
        <Pager
          offset={offset}
          count={m.total}
          size={250}
          t={t}
          set={(n) => {
            pending.current = send('files', { ...ctx(), offset: n });
          }}
        />
      )}
      <label className="block">
        {t('draft')}
        <textarea
          aria-label={t('draft')}
          value={text}
          rows={4}
          maxLength={65536}
          onChange={(e) => {
            setText(e.target.value);
            draftRef.current = e.target.value;
            send('draft', { ...ctx(), text: e.target.value });
          }}
        />
      </label>
      <Tools t={t} act={act} items={['commit', 'amend', 'commitPush', 'push']} />
    </>
  );
}
interface GraphRow {
  lane: number;
  edges: [number, number][];
  count: number;
}
function layout(rows: Commit[]): GraphRow[] {
  const visible = new Set(rows.map((r) => r.oid));
  let lanes: string[] = [];
  return rows.map((row) => {
    if (!lanes.includes(row.oid)) lanes.push(row.oid);
    const lane = lanes.indexOf(row.oid);
    const before = [...lanes],
      next = lanes.filter((id) => id !== row.oid);
    let pos = lane;
    for (const parent of row.parents)
      if (visible.has(parent) && !next.includes(parent)) next.splice(pos++, 0, parent);
    const edges: [number, number][] = before.flatMap((id, i) =>
      id === row.oid
        ? row.parents.map((p) => [i, visible.has(p) ? next.indexOf(p) : i] as [number, number])
        : [[i, next.indexOf(id)] as [number, number]],
    );
    lanes = next;
    return { lane, edges, count: Math.max(1, before.length, next.length) };
  });
}
function HistoryView({
  m,
  t,
  act,
  ctx,
  startPath,
}: {
  m: Model;
  t: T;
  act: Act;
  ctx: () => object;
  startPath: string;
}) {
  const [inputs, setInputs] = useState<Query>({ path: startPath }),
    [query, setQuery] = useState<Query>({ path: startPath }),
    [offset, setOffset] = useState(0),
    [rows, setRows] = useState<Commit[]>([]),
    [loading, setLoading] = useState(true),
    [error, setError] = useState('');
  const [scroll, setScroll] = useState(0),
    viewport = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setInputs({ path: startPath });
    setQuery({ path: startPath });
    setOffset(0);
  }, [startPath]);
  useEffect(() => {
    setLoading(true);
    setError('');
    setRows([]);
    setScroll(0);
    if (viewport.current) viewport.current.scrollTop = 0;
    const request = send('history', { ...ctx(), query, offset });
    const handler = (e: MessageEvent) => {
      const a = e.data;
      if (
        a.requestId !== request ||
        a.snapshot !== m.snapshot ||
        a.generation !== m.generation ||
        a.repo !== m.repo
      )
        return;
      if (a.type === 'history') setRows(a.rows);
      if (a.type === 'readError') setError(a.message);
      setLoading(false);
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, [m.session, m.repo, m.snapshot, m.generation, query, offset]);
  const graph = useMemo(() => layout(rows), [rows]),
    ids = useMemo(() => new Set(rows.map((r) => r.oid)), [rows]);
  const rowHeight = 64,
    start = Math.max(0, Math.floor(scroll / rowHeight) - 3),
    end = Math.min(rows.length, start + 20);
  const spacer = (h: number) => <svg height={h} width="1" aria-hidden="true" className="spacer" />;
  return (
    <>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          setOffset(0);
          setQuery({ ...inputs });
        }}
      >
        {(['ref', 'author', 'since', 'until', 'message', 'path'] as const).map((k) => (
          <label key={k}>
            {t(k)}
            <input
              type={k === 'since' || k === 'until' ? 'date' : 'text'}
              value={inputs[k] ?? ''}
              onChange={(e) => setInputs({ ...inputs, [k]: e.target.value })}
            />
          </label>
        ))}
        <button>{t('filter')}</button>
      </form>
      <Tools t={t} act={act} items={['compare', 'interactive', 'reflog']} />
      {error && <p role="alert">{error}</p>}
      {loading ? <p role="status">{t('loading')}</p> : !rows.length && <p>{t('empty')}</p>}
      <div
        className="graph-list"
        aria-label={t('graph')}
        tabIndex={0}
        ref={viewport}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
      >
        {spacer(start * rowHeight)}
        {rows.slice(start, end).map((r, i) => {
          const gr = graph[start + i],
            x = (n: number) => 6 + 11 * n,
            boundary = r.parents.filter((p) => !ids.has(p));
          return (
            <div className="commit" key={r.oid}>
              <svg
                aria-hidden="true"
                width={Math.min(158, x(gr.count))}
                height={64}
                viewBox={'0 0 ' + x(gr.count) + ' 64'}
                preserveAspectRatio="none"
              >
                <path d={'M' + x(gr.lane) + ' 0 V31'} />
                {gr.edges.map(([a, b], j) => (
                  <path
                    key={j}
                    d={
                      'M' +
                      x(a) +
                      ' ' +
                      (a === gr.lane ? 31 : 0) +
                      ' C' +
                      x(a) +
                      ' 38 ' +
                      x(b) +
                      ' 44 ' +
                      x(b) +
                      ' 64'
                    }
                  />
                ))}
                <circle cx={x(gr.lane)} cy={31} r={4} />
              </svg>
              <div>
                <button className="path-link" onClick={() => act('detail', { ref: r.oid })}>
                  {r.subject || r.oid.slice(0, 9)}
                </button>{' '}
                <code>{r.oid.slice(0, 9)}</code>
                <small>
                  {r.author} · {date(Date.parse(r.time), m.language)} · {r.refs.join(', ')}
                </small>
                <small title={r.parents.join(' ')}>
                  {t('parents')} {r.parents.map((p) => p.slice(0, 8)).join(', ') || '∅'}
                  {boundary.length ? ' · ↘ ' + t('boundary') : ''}
                </small>
              </div>
            </div>
          );
        })}
        {spacer((rows.length - end) * rowHeight)}
      </div>
      <Pager
        t={t}
        offset={offset}
        count={offset + rows.length + (rows.length === 200 ? 1 : 0)}
        size={200}
        set={setOffset}
      />
    </>
  );
}
function Jobs({ m, t, act, ctx }: { m: Model; t: T; act: Act; ctx: () => object }) {
  const jobs = m.jobs.filter((e) => e.repo === m.repo || e.group);
  return (
    <>
      <Tools t={t} act={act} items={['export', 'clear', 'check']} />
      {!jobs.length && <p>{t('empty')}</p>}
      {jobs.map((j) => (
        <details className="job" key={j.id}>
          <summary>
            {t(j.action)} · {t(j.outcome ?? j.phase)}{' '}
            <small>
              {date(j.at, m.language)} · {m.repos.find((r) => r.id === j.repo)?.name ?? j.repo.slice(0, 8)}
            </small>
          </summary>
          <p>
            {j.id}
            {j.progress ? ' · ' + j.progress : ''}
            {j.group ? ' · ' + t('group') + ' ' + j.group : ''}
          </p>
          <p>
            {j.before?.slice(0, 12) ?? '∅'} → {j.after?.slice(0, 12) ?? '∅'} · {t('verified')}{' '}
            {t(j.verified ? 'yes' : 'no')}
          </p>
          {j.pendingCommits?.length ? (
            <p>
              {t('queued')} · {j.pendingCommits.join(' ')}
            </p>
          ) : null}
          {j.recovery && (
            <p>
              {t('recovery')} <code>{j.recovery}</code>
            </p>
          )}
          {j.note && (
            <p>
              {t(j.note)}{' '}
              {j.after && j.repo === m.repo && (
                <button onClick={() => act('detail', { ref: j.after })}>{t('detail')}</button>
              )}
            </p>
          )}
          {j.diagnosis && (
            <div className="diagnosis">
              <b>{t('facts')}</b>
              <p>
                {j.diagnosis.code} · {j.diagnosis.kind} · exit {j.diagnosis.exit ?? '—'} ·{' '}
                {j.diagnosis.operation} · {j.diagnosis.evidence?.join(', ')}
              </p>
              <b>{t('hypothesis')}</b>
              <p>{t('uncertain')}</p>
              <b>{t('nextCheck')}</b>
              <p>
                {t('diag_' + j.diagnosis.code) === 'diag_' + j.diagnosis.code
                  ? t('diag_GENERIC')
                  : t('diag_' + j.diagnosis.code)}
              </p>
            </div>
          )}
          <ol>
            {j.steps.map((s, i) => (
              <li key={i}>
                <code>
                  git {s.command} {s.args.join(' ')}
                </code>{' '}
                · {s.kind} {s.exit ?? '—'} · {s.ms} ms {s.summary}
              </li>
            ))}
          </ol>
          {j.targets?.map((x, i) => (
            <p key={i}>
              <code>
                {x.endpoint} · {x.source.slice(0, 10)} → {x.ref}
              </code>{' '}
              · {t(x.outcome)} · {x.observed?.slice(0, 10) ?? '∅'}
            </p>
          ))}
          {j.repo === m.repo && !j.finished && (
            <button onClick={() => send('cancel', { ...ctx(), job: j.id })}>{t('cancel')}</button>
          )}
          {j.repo === m.repo &&
            j.finished &&
            j.outcome !== 'succeeded' &&
            ['push', 'lease', 'fetch', 'commitPush', 'pushTag'].includes(j.action) && (
              <button onClick={() => act('retry', { job: j.id })}>{t('retry')}</button>
            )}
        </details>
      ))}
    </>
  );
}
function Editor({ edit, t }: { edit: Edit; t: T }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [rows, setRows] = useState(edit.rows ?? []),
    [text, setText] = useState(edit.text ?? '');
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  const move = (i: number, to: number) => {
    if (to < 0 || to >= rows.length || rows[i].block !== rows[to].block) return;
    const a = [...rows];
    [a[i], a[to]] = [a[to], a[i]];
    setRows(a);
  };
  const end = (ok: boolean) =>
    send('editor', {
      editId: edit.id,
      ...(ok ? (edit.rows ? { rows: rows.map(({ verb, oid }) => ({ verb, oid })) } : { text }) : {}),
    });
  return (
    <dialog
      ref={dialog}
      aria-labelledby="editor-title"
      onCancel={(e) => {
        e.preventDefault();
        end(false);
      }}
    >
      <h2 id="editor-title">{t(edit.rows ? 'todo' : 'editor')}</h2>
      {edit.rows ? (
        <ol>
          {rows.map((r, i) => (
            <li key={r.oid}>
              <code>{r.oid.slice(0, 10)}</code> {r.subject}{' '}
              <select
                aria-label={t('action') + ' ' + r.oid.slice(0, 10)}
                value={r.verb}
                onChange={(e) => setRows(rows.map((x, n) => (n === i ? { ...x, verb: e.target.value } : x)))}
              >
                {['pick', 'reword', 'edit', 'squash', 'fixup', 'drop'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
              <button disabled={rows[i - 1]?.block !== r.block} onClick={() => move(i, i - 1)}>
                {t('up')}
              </button>
              <button disabled={rows[i + 1]?.block !== r.block} onClick={() => move(i, i + 1)}>
                {t('down')}
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <textarea
          aria-label={t('message')}
          rows={12}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      <div className="tools">
        <button onClick={() => end(true)}>{t('confirm')}</button>
        <button onClick={() => end(false)}>{t('cancel')}</button>
      </div>
    </dialog>
  );
}
function App() {
  const [m, setM] = useState<Model>(),
    [tab, setTab] = useState<Tab>('repos'),
    [err, setErr] = useState(''),
    [startPath, setPath] = useState(''),
    [pending, setPending] = useState('');
  const [offline, setOffline] = useState(false);
  const request = useRef(''),
    current = useRef<Model | undefined>(undefined),
    tabs = useRef(api.getState()?.tabs ?? {}),
    focus = useRef<HTMLHeadingElement>(null);
  function navigate(target: Tab, id = current.current?.repo ?? '') {
    setTab(target);
    tabs.current[id] = target;
    api.setState({ tabs: tabs.current });
    const model = current.current;
    if (model?.repo)
      send('view', {
        repo: model.repo,
        snapshot: model.snapshot,
        generation: model.generation,
        text: target,
      });
  }
  useEffect(() => {
    let lastReply = Date.now(),
      lost = false;
    const heartbeat = () => {
      if (document.hidden) return;
      send('ping');
      if (Date.now() - lastReply > 20000) {
        lost = true;
        setOffline(true);
      }
    };
    const visibility = () => {
      if (!document.hidden) {
        lastReply = Date.now();
        heartbeat();
      }
    };
    const timer = window.setInterval(heartbeat, 6000);
    document.addEventListener('visibilitychange', visibility);
    const listener = (e: MessageEvent) => {
      const a = e.data;
      if (!a || typeof a !== 'object') return;
      lastReply = Date.now();
      if (lost) {
        lost = false;
        setOffline(false);
        const state = current.current;
        if (state?.trusted)
          send('act', {
            repo: state.repo,
            snapshot: state.snapshot,
            generation: state.generation,
            action: 'refresh',
          });
        else send('ready');
      }
      if (a.type === 'state') {
        const previous = current.current;
        if (previous && previous.session === a.session && previous.revision >= a.revision) return;
        if (previous?.session !== a.session) setErr('');
        if (previous?.repo !== a.repo) {
          setTab(tabs.current[a.repo] ?? a.tab ?? 'repos');
          setPath('');
          setErr('');
        }
        current.current = a;
        setM(a);
        setPending('');
      } else if (a.type === 'done' && a.requestId === request.current) {
        setPending('');
      } else if (a.type === 'error') {
        setErr(a.message);
        setPending('');
      } else if (
        a.type === 'fileHistory' &&
        a.repo === current.current?.repo &&
        a.snapshot === current.current?.snapshot
      ) {
        setPath(a.path);
        navigate('history');
      }
    };
    window.addEventListener('message', listener);
    send('ready');
    return () => {
      window.removeEventListener('message', listener);
      document.removeEventListener('visibilitychange', visibility);
      window.clearInterval(timer);
    };
  }, []);
  const t = translator(m?.language ?? navigator.language),
    r = m?.repos.find((x) => x.id === m.repo);
  const ctx = () => ({ repo: m?.repo ?? '', snapshot: m?.snapshot ?? '', generation: m?.generation ?? 0 });
  const act: Act = (action, extra = {}) => {
    setErr('');
    setPending(t(action));
    request.current = send('act', { ...ctx(), action, ...extra });
  };
  const select = (id: string) => {
    tabs.current[id] = 'changes';
    setTab('changes');
    send('select', { repo: id });
  };
  useEffect(() => {
    document.documentElement.lang = m?.language ?? 'en';
  }, [m?.language]);
  if (!m)
    return (
      <main>
        <p role="status">{t(offline ? 'disconnected' : 'loading')}</p>
      </main>
    );
  if (!m.trusted)
    return (
      <main>
        <h1>Git Orchestrator</h1>
        <p>{t('untrusted')}</p>
      </main>
    );
  return (
    <>
      {offline && (
        <p className="notice" role="alert">
          {t('disconnected')}
        </p>
      )}
      <main inert={offline} aria-busy={offline}>
        <header>
          <div>
            <h1>Git Orchestrator</h1>
            {r && (
              <p className="context" title={r.path}>
                {r.host} <span>/</span> {r.name} <span>/</span>{' '}
                {r.branch ?? t(r.head ? 'detached' : 'unborn')}
              </p>
            )}
          </div>
          <button onClick={() => act('refresh')}>{t('refresh')}</button>
        </header>
        <nav aria-label={t('context')}>
          {(['repos', 'changes', 'history', 'refs', 'jobs'] as Tab[]).map((k) => (
            <button
              key={k}
              aria-current={tab === k ? 'page' : undefined}
              disabled={!r && k !== 'repos' && k !== 'jobs'}
              onClick={() => {
                navigate(k);
                setPending('');
                requestAnimationFrame(() => focus.current?.focus());
              }}
            >
              {t(k)}
            </button>
          ))}
        </nav>
        <div className="section-title">
          <h2 tabIndex={-1} ref={focus}>
            {t(tab)}
          </h2>
          {r && (
            <select
              aria-label={t('selectRepo')}
              value={m.repo}
              onChange={(e) => {
                tabs.current[e.target.value] = tab;
                send('select', { repo: e.target.value });
              }}
            >
              {m.repos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} · {x.branch ?? 'HEAD'}
                </option>
              ))}
            </select>
          )}
        </div>
        {err && (
          <p className="notice" role="alert">
            {err} <button onClick={() => setErr('')}>{t('close')}</button>
          </p>
        )}
        {pending && <small role="status">{pending}</small>}
        {r && tab !== 'repos' && (
          <p className="meta">
            {r.path} · {t('observed')} {date(r.at, m.language)}
            {r.shallow ? ' · ' + t('shallow') : ''}
            {r.partial ? ' · ' + t('partial') : ''}
            {r.error ? ' · ' + r.error : ''}
          </p>
        )}
        {r?.op && r.op !== 'none' && (
          <aside>
            <b>
              {t('running')} · {r.op}
            </b>
            <Tools
              {...{ t, act }}
              items={r.op === 'merge' ? ['continue', 'abort'] : ['continue', 'skip', 'abort']}
            />
          </aside>
        )}
        {tab === 'repos' && <Repos {...{ m, t, act, select }} />}
        {tab === 'changes' && r && <Changes key={r.id} {...{ m, t, act, ctx }} />}
        {tab === 'history' && r && <HistoryView key={r.id} {...{ m, t, act, ctx, startPath }} />}
        {tab === 'refs' && r && (
          <>
            <Tools
              {...{ t, act }}
              items={['branchCreate', 'branchSwitch', 'merge', 'fetch', 'pull', 'push', 'action']}
            />
            <ul className="refs">
              {m.refs.map((ref) => (
                <li key={ref.name}>
                  <button onClick={() => act('detail', { ref: ref.name })}>{ref.name}</button>
                  <code>{ref.oid.slice(0, 12)}</code>
                  <small>
                    {ref.type} {ref.upstream}
                  </small>
                </li>
              ))}
            </ul>
            {m.refTotal > m.refs.length && (
              <button onClick={() => act('allRefs')}>
                {t('refs')} · {m.refs.length} / {m.refTotal}
              </button>
            )}
            <Tools {...{ t, act }} items={['worktreeList', 'subInfo', 'lfsInfo', 'terminal']} />
          </>
        )}
        {tab === 'jobs' && <Jobs {...{ m, t, act, ctx }} />}
        {m.edit && <Editor key={m.edit.id} edit={m.edit} t={t} />}
      </main>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
