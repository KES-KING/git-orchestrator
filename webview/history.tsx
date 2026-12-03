import { useEffect, useMemo, useRef, useState } from 'react';
import type { Commit, Query } from '../src/history';
import type { CommitDetail, MergedCommit } from '../src/commit-detail';
import { context, sameContext, send, type Model, type Act, type T } from './model';
import { BranchList } from './repository-controls';
import { Activity } from './activity';
import { graphLayout, type GraphRow } from './graph';
import { Dialog, Icon, IconButton, Menu, Section } from './controls';

const rowHeight = 42;
function usePages<T>(m: Model, channel: 'history' | 'merged', params: object | null) {
  const key = JSON.stringify([m.session, m.repo, m.snapshot, m.generation, params]);
  const next = useRef<() => void>(() => {});
  const [page, setPage] = useState({
    key: '',
    rows: [] as T[],
    more: false,
    loading: true,
    error: '',
  });
  useEffect(() => {
    let rows: T[] = [],
      request = '',
      more = true;
    const update = (error = '') => setPage({ key, rows, more, loading: !!request, error });
    const load = () => {
      if (!params || !m.snapshot || request || !more) return;
      request = send(channel, {
        ...context(m),
        ...params,
        offset: rows.length,
      });
      update();
    };
    const receive = (e: MessageEvent) => {
      const a = e.data;
      if (!request || a.requestId !== request || !sameContext(a, m)) return;
      if (a.type === 'readError') {
        request = '';
        update(a.message);
        return;
      }
      if (a.type !== channel || a.offset !== rows.length) return;
      request = '';
      more = a.rows.length === 200;
      rows = rows.concat(a.rows);
      update();
    };
    next.current = load;
    window.addEventListener('message', receive);
    load();
    return () => {
      next.current = () => {};
      window.removeEventListener('message', receive);
    };
  }, [channel, key]);
  return {
    ...(page.key === key ? page : { rows: [] as T[], more: false, loading: !!params, error: '' }),
    next: () => next.current(),
  };
}
function refName(ref: string) {
  return ref.replace(/^refs\/(heads|remotes|tags)\//, '');
}
function timeAgo(value: string, formatter: Intl.RelativeTimeFormat) {
  const seconds = (Date.parse(value) - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return '';
  const number = Math.abs(seconds);
  const [unit, scale] =
    number < 3600
      ? (['minute', 60] as const)
      : number < 86400
        ? (['hour', 3600] as const)
        : (['day', 86400] as const);
  return formatter.format(Math.round(seconds / scale), unit);
}
function Lanes({ row, merge, count }: { row: GraphRow; merge: boolean; count: number }) {
  const x = (n: number) => 9 + n * 12;
  return (
    <svg
      className="lanes"
      aria-hidden="true"
      width={Math.min(108, x(count) + 1)}
      height={rowHeight}
      viewBox={'0 0 ' + (x(count) + 1) + ' ' + rowHeight}
      preserveAspectRatio="none"
    >
      {row.incoming && <path className={'ink-' + (row.color % 6)} d={'M' + x(row.lane) + ' 0V21'} />}
      {row.edges.map((e, i) => (
        <path
          className={'ink-' + (e.color % 6) + (e.boundary ? ' boundary' : '')}
          key={i}
          d={
            'M' +
            x(e.from) +
            ' ' +
            (e.from === row.lane ? '21' : '0') +
            ' V21 C' +
            x(e.from) +
            ' 32 ' +
            x(e.to) +
            ' 32 ' +
            x(e.to) +
            ' 42'
          }
        />
      ))}
      <circle className={'node ink-' + (row.color % 6)} cx={x(row.lane)} cy="21" r={merge ? 5 : 3.8} />
      {merge && <circle className="merge-core" cx={x(row.lane)} cy="21" r="2.2" />}
    </svg>
  );
}
function HistoryFilters({
  t,
  query,
  apply,
  close,
}: {
  t: T;
  query: Query;
  apply: (q: Query) => void;
  close: () => void;
}) {
  const [values, set] = useState(query);
  return (
    <Dialog title={t('filterGraph')} close={close} closeLabel={t('close')}>
      <form
        className="filters"
        onSubmit={(e) => {
          e.preventDefault();
          apply(Object.fromEntries(Object.entries(values).filter(([, v]) => !!v)));
        }}
      >
        {(['ref', 'author', 'message', 'path', 'since', 'until'] as const).map((k) => (
          <label key={k}>
            {t(k)}
            <input
              type={['since', 'until'].includes(k) ? 'date' : 'text'}
              value={values[k] ?? ''}
              onChange={(e) => set({ ...values, [k]: e.target.value })}
            />
          </label>
        ))}
        <footer>
          <button type="button" onClick={() => apply({})}>
            {t('resetFilters')}
          </button>
          <button className="primary">{t('filter')}</button>
        </footer>
      </form>
    </Dialog>
  );
}
function Incoming({ m, t, oid, select }: { m: Model; t: T; oid: string; select: (id: string) => void }) {
  const page = usePages<MergedCommit>(m, 'merged', { ref: oid });
  return (
    <details open className="detail-group">
      <summary>{t('introduced')}</summary>
      {page.loading && <small role="status">{t('loading')}</small>}
      {page.error && <small role="alert">{page.error}</small>}
      {!page.loading && !page.error && !page.rows.length && <small>{t('empty')}</small>}
      {page.rows.map((c) => (
        <button className="detail-link" key={c.oid} onClick={() => select(c.oid)}>
          <Icon name="git-commit" />
          <span>{c.subject || t('untitledCommit')}</span>
          <code>{c.oid.slice(0, 9)}</code>
        </button>
      ))}
      {page.more && (
        <button disabled={page.loading} onClick={page.next}>
          {t('loadMore')}
        </button>
      )}
    </details>
  );
}
function Combined({ m, t, oid }: { m: Model; t: T; oid: string }) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState<string>();
  useEffect(() => {
    if (!open) return;
    setText(undefined);
    const id = send('combined', { ...context(m), ref: oid });
    const receive = (e: MessageEvent) => {
      const a = e.data;
      if (a.requestId === id && sameContext(a, m)) setText(a.type === 'readError' ? a.message : a.text);
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [open, m.repo, m.snapshot, m.generation, oid]);
  return (
    <details className="detail-group" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t('combinedDiff')}</summary>
      {open && <pre>{text === undefined ? t('loading') : text || t('empty')}</pre>}
    </details>
  );
}
function Inspector({
  m,
  t,
  act,
  oid,
  select,
  close,
}: {
  m: Model;
  t: T;
  act: Act;
  oid: string;
  select: (id: string) => void;
  close: () => void;
}) {
  const [parent, setParent] = useState<string>();
  const [fileLimit, setFileLimit] = useState(100);
  const key = JSON.stringify([m.session, m.repo, m.snapshot, m.generation, oid, parent]);
  const [answer, setAnswer] = useState<{
    key: string;
    detail?: CommitDetail;
    error?: string;
  }>({ key: '' });
  useEffect(() => {
    if (!m.snapshot) return;
    const id = send('commitDetail', { ...context(m), ref: oid, parent });
    const onMessage = (e: MessageEvent) => {
      const a = e.data;
      if (a.requestId !== id || !sameContext(a, m)) return;
      if (a.type === 'commitDetail') setAnswer({ key, detail: a.detail });
      if (a.type === 'readError') setAnswer({ key, error: a.message });
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [key]);
  const d = answer.key === key ? answer.detail : undefined;
  const [title, ...body] = (d?.message ?? '').split('\n');
  return (
    <aside className="inspector" aria-label={t('chooseCommit')}>
      <header>
        <Icon name={d && d.parents.length > 1 ? 'git-merge' : 'git-commit'} />
        <strong>{title || t('chooseCommit')}</strong>
        <IconButton name="close" label={t('close')} onClick={close} />
      </header>
      {!d ? (
        <p role="status">{(answer.key === key && answer.error) || t('loading')}</p>
      ) : (
        <>
          {body.join('\n').trim() && <p className="commit-body">{body.join('\n').trim()}</p>}
          <dl>
            <dt>{t('author')}</dt>
            <dd>
              {d.author} &lt;{d.email}&gt;
            </dd>
            <dt>{t('datesAuthored')}</dt>
            <dd>
              <time dateTime={d.authorTime}>{d.authorTime.replace('T', ' ')}</time>
            </dd>
            <dt>{t('committedBy')}</dt>
            <dd>
              {d.committer} &lt;{d.committerEmail}&gt;
            </dd>
            <dt>{t('datesCommitted')}</dt>
            <dd>
              <time dateTime={d.time}>{d.time.replace('T', ' ')}</time>
            </dd>
            <dt>Commit</dt>
            <dd className="oid">
              <code>{d.oid}</code>
              <IconButton name="copy" label={t('copyOid')} onClick={() => act('copyOid', { ref: oid })} />
            </dd>
            <dt>{t('parents')}</dt>
            <dd>
              {d.parents.length
                ? d.parents.map((p) => (
                    <code key={p} title={p}>
                      {p.slice(0, 9)}{' '}
                    </code>
                  ))
                : t('rootCommit')}
            </dd>
            {d.refs.length > 0 && (
              <>
                <dt>{t('refs')}</dt>
                <dd>{d.refs.map(refName).join(', ')}</dd>
              </>
            )}
            <dt>{t('includedBranches')}</dt>
            <dd>{d.branches.map(refName).join(', ') || '—'}</dd>
          </dl>
          {d.parents.length > 1 && (
            <label className="choose-parent">
              {t('parentsAgainst')}
              <select
                aria-label={t('parentsAgainst')}
                value={d.parent ?? ''}
                onChange={(e) => setParent(e.target.value)}
              >
                {d.parents.map((p, i) => (
                  <option key={p} value={p}>
                    {i + 1} · {p.slice(0, 12)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {d.boundary ? (
            <p>{t('boundaryInfo')}</p>
          ) : (
            <details open className="detail-group">
              <summary>
                {t('commitFiles')} <small>{d.files.length}</small>
              </summary>
              {d.files.slice(0, fileLimit).map((f) => (
                <button
                  key={f.id}
                  className="detail-link"
                  title={f.previous ? f.previous + ' → ' + f.label : f.label}
                  onClick={() =>
                    act('historyDiff', {
                      ref: oid,
                      parent: d.parent ?? undefined,
                      selection: [f.id],
                    })
                  }
                >
                  <Icon name="file" />
                  <span>{f.label}</span>
                  <code>{f.status}</code>
                </button>
              ))}
              {d.files.length > fileLimit && (
                <button className="load-more" onClick={() => setFileLimit(fileLimit + 100)}>
                  {t('loadMore')}
                </button>
              )}
            </details>
          )}
          {d.parents.length > 1 && !d.boundary && <Combined {...{ m, t, oid }} />}
          {d.parents.length > 1 && !d.boundary && <Incoming {...{ m, t, oid, select }} />}
        </>
      )}
    </aside>
  );
}
export function Graph({ m, t, act, repoName }: { m: Model; t: T; act: Act; repoName?: string }) {
  const repo = m.repos.find((r) => r.id === m.repo);
  const [branchesOpen, setBranchesOpen] = useState(false);
  const branchTrigger = useRef<HTMLButtonElement>(null);
  const [query, setQuery] = useState<Query>({}),
    [filters, setFilters] = useState(false);
  const [oid, select] = useState(''),
    [scroll, setScroll] = useState(0),
    [height, setHeight] = useState(360);
  const viewport = useRef<HTMLDivElement>(null);
  const activityBox = useRef<HTMLDivElement>(null);
  const [activityHeight, setActivityHeight] = useState(0);
  const relativeTime = useMemo(
    () => new Intl.RelativeTimeFormat(m.language, { numeric: 'auto' }),
    [m.language],
  );
  const page = usePages<Commit>(m, 'history', m.repo && m.snapshot ? { query } : null);
  const filtered = Object.keys(query).length > 0;
  const graph = useMemo(() => graphLayout(page.rows, page.more, filtered), [page.rows, page.more, filtered]);
  const laneCount = useMemo(() => graph.reduce((max, row) => Math.max(max, row.count), 1), [graph]);
  const start = Math.max(
    0,
    Math.min(page.rows.length - 1, Math.floor((scroll - activityHeight) / rowHeight) - 3),
  );
  const end = Math.min(page.rows.length, start + Math.ceil(height / rowHeight) + 7);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const resize = new ResizeObserver(() => {
      setHeight(el.clientHeight);
      setActivityHeight(activityBox.current?.offsetHeight ?? 0);
    });
    resize.observe(el);
    if (activityBox.current) resize.observe(activityBox.current);
    return () => resize.disconnect();
  }, []);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      const a = e.data;
      if (a.repo !== m.repo || a.snapshot !== m.snapshot) return;
      if (a.type === 'fileHistory') {
        setQuery({ path: a.path });
        select('');
      }
      if (a.type === 'inspectCommit') select(a.oid);
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [m.repo, m.snapshot]);
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = 0;
    setScroll(0);
  }, [query, m.repo]);
  const focusRow = (i: number) => {
    if (i < 0 || i >= page.rows.length || !viewport.current) return;
    const el = viewport.current;
    const top = activityHeight + i * rowHeight;
    if (top < el.scrollTop || top + rowHeight > el.scrollTop + el.clientHeight) {
      el.scrollTop = Math.max(0, top - Math.floor(el.clientHeight / 2));
      setScroll(el.scrollTop);
    }
    requestAnimationFrame(() => el.querySelector<HTMLButtonElement>('[data-row="' + i + '"]')?.focus());
  };
  const items = ['allRefs', 'compare', 'interactive', 'reflog'].map((k) => ({
    label: t(k),
    run: () => act(k),
  }));
  return (
    <Section
      name="history"
      label={t('graph')}
      hint={repoName}
      actions={
        <>
          {repo && repo.kind !== 'bare' && (
            <button
              ref={branchTrigger}
              type="button"
              className="branch-trigger"
              title={t('branchSwitch')}
              aria-label={t('branchSwitch') + ' · ' + (repo.branch ?? t('detached'))}
              aria-expanded={branchesOpen}
              aria-controls={branchesOpen ? 'branch-options' : undefined}
              onClick={() => setBranchesOpen(!branchesOpen)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setBranchesOpen(true);
                }
                if (e.key === 'Escape') setBranchesOpen(false);
              }}
            >
              <Icon name="git-branch" />
              <span>{repo.branch ?? t(repo.head ? 'detached' : 'unborn')}</span>
              <Icon name={branchesOpen ? 'chevron-up' : 'chevron-down'} />
            </button>
          )}
          <IconButton
            name={filtered ? 'filter-filled' : 'filter'}
            label={t('filterGraph')}
            onClick={() => setFilters(true)}
          />
          <Menu label={t('graphMenu')} items={items} />
        </>
      }
    >
      {branchesOpen && (
        <BranchList
          m={m}
          t={t}
          act={act}
          current={repo?.branch}
          close={() => setBranchesOpen(false)}
          trigger={branchTrigger.current}
        />
      )}
      {filtered && (
        <button
          className="filter-summary"
          aria-label={t('resetFilters') + ' · ' + Object.values(query).join(', ')}
          title={t('resetFilters')}
          onClick={() => setQuery({})}
        >
          <Icon name="close" />
          {Object.values(query).join(' · ')}
        </button>
      )}
      <div
        className="graph-list"
        ref={viewport}
        aria-label={t('graph')}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
      >
        <div ref={activityBox}>
          <Activity m={m} t={t} shallow={repo?.shallow ?? false} />
        </div>
        {!page.rows.length && (
          <p className="empty" role="status">
            {page.error || t(page.loading && m.repo ? 'loading' : m.repo ? 'nothing' : 'noRepos')}
          </p>
        )}
        <svg className="spacer" aria-hidden="true" width="1" height={start * rowHeight} />
        {page.rows.slice(start, end).map((c, n) => {
          const i = start + n,
            g = graph[i],
            subject = c.subject || t('untitledCommit');
          return (
            <button
              className={'commit-row' + (oid === c.oid ? ' selected' : '')}
              key={c.oid}
              data-row={i}
              aria-label={subject}
              aria-pressed={oid === c.oid}
              title={[subject, c.author + ' · ' + c.authorTime, c.oid, ...c.refs.map(refName)].join('\n')}
              aria-description={[
                c.author,
                c.authorTime,
                c.oid,
                ...c.refs,
                ...(c.parents.length > 1 ? [t('mergedNode')] : []),
                t('parents') + ' ' + c.parents.join(', '),
              ].join(' · ')}
              onKeyDown={(e) => {
                if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) {
                  e.preventDefault();
                  focusRow(
                    e.key === 'Home'
                      ? 0
                      : e.key === 'End'
                        ? page.rows.length - 1
                        : i + (e.key === 'ArrowDown' ? 1 : -1),
                  );
                }
              }}
              onClick={() => select(c.oid)}
            >
              <Lanes row={g} count={laneCount} merge={c.parents.length > 1} />
              <span className="commit-copy">
                <span className="subject-line">
                  <strong>{subject}</strong>
                  {c.refs
                    .filter((x) => x !== 'HEAD')
                    .slice(0, 2)
                    .map((ref, j) => (
                      <span
                        key={ref}
                        title={ref}
                        className={
                          'ref-tip ' +
                          (j ? 'secondary ' : '') +
                          (ref.startsWith('refs/tags/')
                            ? 'tag'
                            : ref.startsWith('refs/remotes/')
                              ? 'remote'
                              : 'local')
                        }
                      >
                        <Icon name={ref.startsWith('refs/tags/') ? 'tag' : 'git-branch'} />
                        {refName(ref)}
                      </span>
                    ))}
                  {c.refs.includes('HEAD') && !c.refs.some((ref) => ref.startsWith('refs/heads/')) && (
                    <span className="head-ref" title="HEAD">
                      HEAD
                    </span>
                  )}
                </span>
                <span className="byline">
                  {c.author} · {timeAgo(c.authorTime || c.time, relativeTime)}{' '}
                  <code>{c.oid.slice(0, 9)}</code>
                </span>
              </span>
              <code className="wide-oid">{c.oid.slice(0, 9)}</code>
            </button>
          );
        })}
        <svg className="spacer" aria-hidden="true" width="1" height={(page.rows.length - end) * rowHeight} />
        {page.more && (
          <button className="load-more" disabled={page.loading} onClick={page.next}>
            {t(page.loading ? 'loading' : 'loadMore')}
          </button>
        )}
        {page.error && !!page.rows.length && <p role="alert">{page.error}</p>}
      </div>
      {oid && (
        <Inspector
          key={oid}
          {...{ m, t, act, oid, select }}
          close={() => {
            select('');
            viewport.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
          }}
        />
      )}
      {filters && (
        <HistoryFilters
          {...{ t, query }}
          close={() => setFilters(false)}
          apply={(q) => {
            setQuery(q);
            setFilters(false);
          }}
        />
      )}
    </Section>
  );
}
