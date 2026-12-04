import { useEffect, useRef, useState } from 'react';
import { context, sameContext, send, type Model, type Summary, type T, type Act } from './model';
import { useIconFonts } from './file-icon';
import { Icon, IconButton, Menu, Section } from './controls';

import { FileGroup, type FileSelection } from './change-files';
import { groupFiles } from '../src/change-groups';
export function Changes({
  m,
  r,
  t,
  act,
  showJobs,
  activeActions,
}: {
  m: Model;
  r?: Summary;
  t: T;
  act: Act;
  showJobs: () => void;
  activeActions: Set<string>;
}) {
  const [text, setText] = useState(m.draft),
    [files, setFiles] = useState(m.files),
    [loading, setLoading] = useState(false);
  const [selection, setSelection] = useState<FileSelection>();
  const [toolbarPush, setToolbarPush] = useState(false);
  useIconFonts(m.iconFonts, m.iconRevision);
  const repaint = useRef(new Set<string>());
  const fileSnapshot = useRef(m.snapshot);
  const visibleFiles = fileSnapshot.current === m.snapshot ? files : m.files;
  const loaded = useRef(files.length);
  loaded.current = files.length;
  const previousTheme = useRef(m.iconRevision);
  const pending = useRef('');
  const generation = useRef('');
  const draft = useRef(m.draft);
  const [generating, setGenerating] = useState(false);
  const [feedback, setFeedback] = useState('');
  const writeDraft = (value: string) => {
    draft.current = value;
    setText(value);
    send('draft', { ...context(m), text: value });
  };
  const generate = () => {
    if (generation.current) return;
    setFeedback('');
    setGenerating(true);
    generation.current = send('generateMessage', context(m));
  };
  useEffect(() => {
    fileSnapshot.current = m.snapshot;
    setFiles(m.files);
    setLoading(false);
    pending.current = '';
    repaint.current.clear();
    generation.current = '';
    setGenerating(false);
    setFeedback('');
  }, [m.session, m.repo, m.snapshot, m.generation]);
  useEffect(() => {
    if (previousTheme.current === m.iconRevision) return;
    previousTheme.current = m.iconRevision;
    repaint.current.clear();
    setFiles((prev) => m.files.concat(prev.slice(m.files.length)));
    for (let offset = m.files.length; offset > 0 && offset < loaded.current; offset += 250)
      repaint.current.add(send('files', { ...context(m), offset }));
  }, [m.iconRevision]);
  useEffect(() => {
    const listen = (e: MessageEvent) => {
      const a = e.data;
      if (a.type === 'draftCleared' && a.repo === m.repo && draft.current === a.previous) {
        draft.current = '';
        setText('');
        generation.current = '';
        setGenerating(false);
        setFeedback('');
      }
      if (
        generation.current &&
        a.requestId === generation.current &&
        sameContext(a, m) &&
        (a.type === 'generateMessage' || a.type === 'readError')
      ) {
        generation.current = '';
        setGenerating(false);
        if (a.type === 'readError') setFeedback(a.message);
        else {
          writeDraft(a.text);
          setFeedback(a.local ? 'localSuggestion' : 'modelSuggestion');
        }
      }
      if (a.type === 'files' && repaint.current.delete(a.requestId) && sameContext(a, m)) {
        if (a.iconRevision === m.iconRevision)
          setFiles((prev) => [
            ...prev.slice(0, a.offset),
            ...a.files,
            ...prev.slice(a.offset + a.files.length),
          ]);
      }
      if (a.type === 'files' && a.requestId === pending.current && sameContext(a, m)) {
        if (a.iconRevision !== m.iconRevision) {
          pending.current = send('files', { ...context(m), offset: a.offset });
          return;
        }
        pending.current = '';
        setLoading(false);
        setFiles((prev) => (prev.length === a.offset ? prev.concat(a.files) : prev));
      }
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [m.repo, m.snapshot, m.generation, m.iconRevision]);
  const groups = [
    { label: 'conflict', key: 'conflict', side: 'conflict' },
    { label: 'stagedGroup', key: 'staged', side: 'staged' },
    { label: 'workingGroup', key: 'working', side: 'unstaged' },
  ] as const;
  const clean = !!r && !r.count && r.op === 'none' && !!m.snapshot;
  const push = clean && r?.push && r.push.count > 0 ? r.push : undefined;
  const canPushStaged = !!r?.counts[0] && !r.counts.slice(1).some(Boolean) && !r.ahead && r.op === 'none';
  const busy = activeActions.size > 0;
  const commitPush = activeActions.has('commitPush');
  const committing = activeActions.has('commit') || activeActions.has('amend') || commitPush;
  const pushing = activeActions.has('push') || activeActions.has('lease');
  useEffect(() => {
    if (!pushing) setToolbarPush(false);
  }, [pushing]);
  const primaryPush = !committing && (pushing ? !toolbarPush : !!push);
  const fetching = activeActions.has('fetch'),
    pulling = activeActions.has('pull');
  const networkBusy = fetching || pulling || pushing || commitPush;
  const canCommit = !!(
    text.trim() &&
    r &&
    (r.counts[0] > 0 || r.op === 'merge') &&
    !r.counts[3] &&
    m.snapshot
  );
  const commit = () => {
    if (canCommit && !busy) act('commit', { text });
  };
  const menu = ['action', 'restoreBackup'].map((k) => ({
    label: t(k),
    run: () => act(k),
  }));
  return (
    <Section
      name="changes"
      label={t('changes')}
      hint={r?.name}
      actions={
        <>
          {r && (
            <div className="transport-actions" role="group" aria-label={t('network')}>
              <IconButton
                name={fetching ? 'arrow-down' : 'cloud-download'}
                label={t('fetchButton')}
                disabled={networkBusy}
                busyLabel={fetching ? t('fetching') : undefined}
                motion="receive"
                onClick={() => act('fetch', { quick: true })}
              />
              {r.kind !== 'bare' && (
                <IconButton
                  name={pulling ? 'arrow-down' : 'repo-pull'}
                  label={t('pullButton')}
                  disabled={networkBusy}
                  busyLabel={pulling ? t('pulling') : undefined}
                  motion="receive"
                  onClick={() => act('pull', { quick: true })}
                />
              )}
              {(r.kind === 'bare' || (!primaryPush && (toolbarPush || (clean && !push)))) && (
                <IconButton
                  name={pushing ? 'arrow-up' : 'repo-push'}
                  label={t('pushButton')}
                  disabled={networkBusy}
                  busyLabel={pushing ? t('pushing') : undefined}
                  motion="send"
                  onClick={() => {
                    setToolbarPush(true);
                    act('push', { quick: true });
                  }}
                />
              )}
            </div>
          )}
          <Menu
            label={t('changesMenu')}
            items={[
              ...(r && !networkBusy && (r.kind === 'bare' || clean)
                ? [{ label: t('forcePush'), run: () => act('lease', { quick: true }) }]
                : []),
              ...menu,
              { label: t('jobs'), run: showJobs },
            ]}
          />
        </>
      }
    >
      {r && r.kind !== 'bare' ? (
        <>
          <div className="composer">
            <div className="message-field">
              <textarea
                aria-label={t('draft')}
                placeholder={t('draft')}
                rows={2}
                maxLength={65536}
                value={text}
                onChange={(e) => {
                  generation.current = '';
                  setGenerating(false);
                  setFeedback('');
                  writeDraft(e.target.value);
                }}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    commit();
                  }
                }}
              />
              <button
                type="button"
                className="icon-button generate-message"
                aria-label={t('generateMessage')}
                title={t('generateHint')}
                disabled={!m.snapshot || !r.counts[0] || !!r.counts[3] || generating}
                aria-busy={generating}
                data-motion={generating ? 'spin' : undefined}
                onClick={generate}
              >
                <Icon name={generating ? 'loading' : 'sparkle'} />
              </button>
            </div>
            {(generating || feedback) && (
              <small role="status" className="generation-note">
                {generating ? t('generating') : t(feedback)}
              </small>
            )}
            <div className="commit-split">
              {primaryPush ? (
                <button
                  className="primary push-primary"
                  disabled={busy}
                  aria-busy={pushing || undefined}
                  data-motion={pushing ? 'send' : undefined}
                  title={push && push.remote + '/' + push.branch}
                  onClick={() => act('push', { quick: true })}
                >
                  <Icon name={pushing ? 'arrow-up' : 'repo-push'} />
                  {pushing
                    ? t('pushing')
                    : t('pushCount').replace('{n}', push!.count.toLocaleString(m.language))}
                </button>
              ) : (
                <>
                  <button
                    className="primary"
                    disabled={!canCommit || busy}
                    onClick={commit}
                    aria-busy={committing || undefined}
                    data-motion={commitPush ? 'send' : committing ? 'spin' : undefined}
                  >
                    <Icon name={commitPush ? 'arrow-up' : committing ? 'loading' : 'check'} />
                    {t(commitPush ? 'committingAndPushing' : committing ? 'committing' : 'commitButton')}
                  </button>
                  <Menu
                    label={t('commitMenu')}
                    icon="chevron-down"
                    disabled={busy}
                    items={['amend', ...(canPushStaged ? ['commitPush'] : [])].map((k) => ({
                      label: t(k),
                      run: () => act(k, { text }),
                    }))}
                  />
                </>
              )}
            </div>
          </div>
          {r.op && r.op !== 'none' && (
            <div className="operation">
              <span>
                {t('running')} · {r.op}
              </span>
              <Menu
                label={t('action')}
                items={(r.op === 'merge' ? ['continue', 'abort'] : ['continue', 'skip', 'abort']).map(
                  (k) => ({ label: t(k), run: () => act(k) }),
                )}
              />
            </div>
          )}
          <div className="files-scroll">
            {groups.map((group) => {
              const rows = groupFiles(visibleFiles, group.side);
              const total = m.fileTotals?.[group.key] ?? rows.length;
              return (
                total > 0 && (
                  <FileGroup
                    key={group.key}
                    {...{ t, act, total }}
                    label={t(group.label)}
                    group={group.side}
                    stagingAll={activeActions.has('stageAll')}
                    files={rows}
                    selection={
                      selection?.group === group.side && selection.snapshot === m.snapshot
                        ? selection
                        : undefined
                    }
                    select={(ids, anchor) =>
                      setSelection({ ids, anchor, group: group.side, snapshot: m.snapshot })
                    }
                  />
                )
              );
            })}
            {r.count === 0 && (
              <p className="empty">
                <Icon name="check" /> {t('noChanges')}
              </p>
            )}
            {visibleFiles.length < m.total && (
              <button
                className="load-more"
                disabled={loading}
                onClick={() => {
                  setLoading(true);
                  pending.current = send('files', { ...context(m), offset: visibleFiles.length });
                }}
              >
                {t('loadMore')}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="empty">{t(r ? 'bareChanges' : 'noRepos')}</p>
      )}
    </Section>
  );
}
