import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { translator } from '../src/strings';
import { context, date, send, type Model, type Edit, type Act, type T } from './model';
import { Icon, Section, Menu, Dialog } from './controls';
import { Graph, type GraphFocus } from './history';
import type { Query } from '../src/history';
import { RepoDetails } from './repository-controls';
import { Changes } from './changes';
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
type PendingAction = { id: string; repo: string; action: string };
function App() {
  const [graphFocus, setGraphFocus] = useState<GraphFocus>();
  const [m, setM] = useState<Model>(),
    [err, setError] = useState(''),
    [offline, setOffline] = useState(false);
  const [filter, setFilter] = useState(false),
    [term, setTerm] = useState(''),
    [scope, setScope] = useState('all'),
    [jobs, setJobs] = useState(false),
    [expandedRepo, setExpandedRepo] = useState('');
  const current = useRef<Model | undefined>(undefined);
  const requests = useRef<PendingAction[]>([]);
  const [pending, setPending] = useState(requests.current);
  const updatePending = (next: PendingAction[]) => {
    requests.current = next;
    setPending(next);
  };
  useEffect(() => {
    let last = Date.now(),
      lost = false;
    const heartbeat = () => {
      if (document.hidden) return;
      send('ping');
      if (Date.now() - last > 20000) {
        lost = true;
        setOffline(true);
      }
    };
    const visibility = () => {
      if (!document.hidden) {
        last = Date.now();
        heartbeat();
      }
    };
    const timer = window.setInterval(heartbeat, 6000);
    const receive = (e: MessageEvent) => {
      const a = e.data;
      if (!a || typeof a !== 'object') return;
      last = Date.now();
      if (lost) {
        lost = false;
        setOffline(false);
        updatePending([]);
        const model = current.current;
        if (model?.trusted) send('act', { ...context(model), action: 'refresh' });
        else send('ready');
      }
      if (a.type === 'state') {
        const prev = current.current;
        if (prev && prev.session === a.session && prev.revision >= a.revision) return;
        setGraphFocus((focus) =>
          focus &&
          a.repo === focus.repo &&
          a.repos.find((repo: Model['repos'][number]) => repo.id === focus.repo)?.branch !== focus.branch
            ? undefined
            : focus,
        );
        if (a.repo !== prev?.repo || a.session !== prev?.session) {
          setError('');
          setJobs(false);
          if (a.session !== prev?.session) updatePending([]);
        }
        current.current = a;
        setM(a);
      } else if (a.type === 'error') {
        if (!a.repo || a.repo === current.current?.repo) setError(a.message);
      } else if (a.type === 'done' && requests.current.some((r) => r.id === a.requestId)) {
        updatePending(requests.current.filter((r) => r.id !== a.requestId));
      }
    };
    window.addEventListener('message', receive);
    document.addEventListener('visibilitychange', visibility);
    send('ready');
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('message', receive);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    document.documentElement.lang = m?.language ?? 'en';
  }, [m?.language]);
  const language = m?.language ?? navigator.language;
  const t = useMemo(() => translator(language), [language]);
  const heading = <h1 className="sr-only">Git Orchestrator</h1>;
  if (!m || !m.trusted)
    return (
      <main>
        {heading}
        <p className="empty" role="status">
          {t(m ? 'untrusted' : 'loading')}
        </p>
      </main>
    );
  const r = m.repos.find((v) => v.id === m.repo);
  const localPending = pending.filter((p) => p.repo === m.repo);
  const activeActions = new Set([
    ...localPending.map((p) => p.action),
    ...m.jobs.filter((job) => job.repo === m.repo && !job.finished).map((job) => job.action),
  ]);
  const act: Act = (action, extra = {}) => {
    if (
      ['commit', 'amend', 'commitPush', 'push', 'lease', 'fetch', 'pull', 'stageAll'].includes(action) &&
      requests.current.some((p) => p.repo === m.repo && p.action === action)
    )
      return;
    setError('');
    const id = send('act', { ...context(m), action, ...extra });
    updatePending([...requests.current, { id, repo: m.repo, action }]);
  };
  const select = (id: string) => {
    if (id !== m.repo) setGraphFocus(undefined);
    setExpandedRepo((open) => (open === id && m.repo === id ? '' : id));
    send('select', { repo: id });
  };
  const preview = (repo: string, query: Query) => {
    send('select', { repo });
    setGraphFocus({ repo, branch: m.repos.find((item) => item.id === repo)?.branch, query });
  };
  const task = m.tasks?.active;
  const repos = m.repos
    .filter((repo) => !task || task.members.some((member) => member.target === repo.id))
    .filter(
      (repo) =>
        [repo.name, repo.path, repo.group ?? '']
          .join(' ')
          .toLocaleLowerCase()
          .includes(term.toLocaleLowerCase()) &&
        (scope === 'all' ||
          (scope === 'dirty' && repo.count > 0) ||
          (scope === 'outgoing' && (repo.ahead ?? 0) > 0) ||
          (scope === 'errors' &&
            (repo.error || ['failed', 'outcome_unknown', 'partially_completed'].includes(repo.last ?? ''))) ||
          (scope === 'running' &&
            (repo.op !== 'none' ||
              ['running', 'queued', 'validating', 'awaiting-user'].includes(repo.last ?? '')))),
    )
    .sort(
      (a, b) =>
        Number(!!b.pin) - Number(!!a.pin) ||
        (a.group ?? '').localeCompare(b.group ?? '') ||
        a.name.localeCompare(b.name),
    );
  const repoActions = [
    'add',
    ...(r ? ['removeRepo'] : []),
    'init',
    'saveTask',
    ...(m.tasks?.count ? ['chooseTask'] : []),
    ...(task ? ['editTask', 'removeTask'] : []),
    'clone',
    ...(r ? ['pin', 'group', 'terminal', 'action', 'batchFetch', 'batchPush', 'timeline'] : []),
  ].map((k) => ({ label: t(k), run: () => act(k) }));
  return (
    <main className="sidebar" aria-label="Git Orchestrator">
      {heading}
      {offline && (
        <p className="notice" role="alert">
          {t('disconnected')}
        </p>
      )}
      {err && (
        <div className="notice" role="alert">
          {err}
          <button onClick={() => setError('')}>{t('close')}</button>
        </div>
      )}
      <span className="sr-only" role="status">
        {localPending.length ? t(localPending[localPending.length - 1].action) : ''}
      </span>
      <div className="workspace" inert={offline}>
        <Section
          name="repos"
          label={t('repos')}
          hint={String(m.repos.length)}
          actions={
            <>
              <button
                className="icon-button"
                aria-label={t('search')}
                aria-expanded={filter}
                title={t('search')}
                onClick={() => {
                  setFilter(!filter);
                  if (filter) {
                    setScope('all');
                    setTerm('');
                  }
                }}
              >
                <Icon name="search" />
              </button>
              <Menu label={t('repoMenu')} items={repoActions} />
            </>
          }
        >
          {task && (
            <button className="task-heading" onClick={() => act('chooseTask')} title={t('chooseTask')}>
              <Icon name="list-tree" />
              <strong>{task.name}</strong>
              <Icon name="chevron-down" />
            </button>
          )}
          {filter && (
            <div className="repo-filter">
              <input
                autoFocus
                type="search"
                aria-label={t('search')}
                placeholder={t('search')}
                value={term}
                onChange={(e) => setTerm(e.target.value)}
              />
              <select aria-label={t('filter')} value={scope} onChange={(e) => setScope(e.target.value)}>
                {['all', 'dirty', 'outgoing', 'errors', 'running'].map((v) => (
                  <option key={v} value={v}>
                    {t(v)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="repo-list">
            {repos.map((repo) => {
              const branch = repo.branch ?? t(repo.head ? 'detached' : 'unborn');
              const desc = [
                repo.host,
                repo.path,
                repo.group,
                repo.upstream && repo.upstream + ' ↑' + (repo.ahead ?? 0) + ' ↓' + (repo.behind ?? 0),
                repo.fetchAt && t('lastFetch') + ' ' + date(repo.fetchAt, m.language),
                repo.shallow && t('shallow'),
                repo.partial && t('partial'),
                repo.error || (repo.last && t(repo.last)),
              ]
                .filter(Boolean)
                .join('\n');
              const expanded = expandedRepo === repo.id && m.repo === repo.id;
              return (
                <Fragment key={repo.id}>
                  <div className={'repo-entry' + (repo.id === m.repo ? ' selected' : '')}>
                    <button
                      aria-expanded={expanded}
                      aria-controls={expanded ? 'repo-details-' + repo.id : undefined}
                      className={'repo-row' + (repo.id === m.repo ? ' selected' : '')}
                      aria-label={repo.name}
                      aria-pressed={repo.id === m.repo}
                      aria-description={branch + ' · ' + desc}
                      title={desc}
                      onClick={() => select(repo.id)}
                    >
                      <Icon name="chevron-right" />
                      <Icon name={repo.pin ? 'pinned' : 'repo'} />
                      <span className="repo-copy">
                        <strong>{repo.name}</strong>
                        <small>
                          <Icon name="git-branch" />
                          {branch}
                        </small>
                      </span>
                      <span
                        className={'repo-count ' + (repo.count ? 'dirty' : 'clean')}
                        title={repo.error || (repo.count ? t('changes') : t('cleanTree'))}
                      >
                        {repo.error ? <Icon name="warning" /> : repo.count || <Icon name="check" />}
                      </span>
                    </button>
                    {repo.upstream &&
                      (['outgoing', 'incoming'] as const).map((direction) => {
                        const count = direction === 'outgoing' ? repo.ahead : repo.behind;
                        if (!count) return null;
                        const label =
                          t(direction === 'outgoing' ? 'outgoingPreview' : 'incomingPreview') +
                          ' · ' +
                          repo.upstream +
                          ' · ' +
                          count;
                        return (
                          <button
                            key={direction}
                            className="sync-count"
                            aria-label={label}
                            title={label}
                            onClick={() => preview(repo.id, { direction })}
                          >
                            {direction === 'outgoing' ? '↑' : '↓'}
                            {count}
                          </button>
                        );
                      })}
                  </div>
                  {task?.members
                    .filter((member) => member.target === repo.id)
                    .map((member) => (
                      <button
                        key={member.repo}
                        className="task-member"
                        disabled={member.state === 'missingBranch' || member.state === 'unavailable'}
                        onClick={() => preview(repo.id, { ref: member.ref })}
                      >
                        <span>
                          <Icon name="git-branch" /> {member.ref.slice(11)}
                        </span>
                        <small>
                          {member.state === 'active'
                            ? member.changes
                              ? member.changes +
                                ' ' +
                                t(member.changes === 1 ? 'changedFile' : 'changedFiles')
                              : t('cleanTree')
                            : t(member.state)}
                          {' · '}
                          {member.ahead !== null
                            ? '↑' + member.ahead + ' ↓' + member.behind
                            : t(member.upstreamGone ? 'upstreamGone' : 'taskNoUpstream')}
                        </small>
                      </button>
                    ))}
                  {expanded && <RepoDetails m={m} t={t} id={'repo-details-' + repo.id} />}
                </Fragment>
              );
            })}
            {task?.members
              .filter((member) => !m.repos.some((r) => r.id === member.target))
              .map((member) => (
                <p className="task-member" key={member.repo}>
                  {member.label} · {member.ref.slice(11)}
                  <small>{t('unavailable')}</small>
                </p>
              ))}
          </div>
          {r && !r.host.startsWith('local@') && (
            <small className="remote-host" title={r.path}>
              <Icon name="remote" />
              {r.host}
            </small>
          )}
          {!repos.length && <p className="empty">{t(m.repos.length ? 'nothing' : 'noRepos')}</p>}
        </Section>
        <Graph
          key={JSON.stringify([m.session, m.repo, r?.branch, r?.kind])}
          {...{ m, t, act, offline }}
          repoName={r?.name}
          focus={graphFocus?.repo === m.repo && graphFocus.branch === r?.branch ? graphFocus : undefined}
        />
        <Changes
          key={'c' + m.session + m.repo}
          {...{ m, r, t, act }}
          activeActions={activeActions}
          showJobs={() => setJobs(true)}
        />
      </div>
      {jobs && (
        <Dialog title={t('jobs')} closeLabel={t('close')} close={() => setJobs(false)}>
          <Jobs {...{ m, t, act }} ctx={() => context(m)} />
        </Dialog>
      )}
      {m.edit && <Editor key={m.edit.id} edit={m.edit} t={t} />}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<App />);
