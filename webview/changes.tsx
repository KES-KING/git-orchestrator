import { useEffect, useRef, useState } from 'react';
import {
  context,
  sameContext,
  send,
  type Model,
  type Summary,
  type T,
  type Act,
  type FileRow,
} from './model';
import { FileIcon, useIconFonts } from './file-icon';
import { Icon, IconButton, Menu, Section } from './controls';

function FileGroup({
  label,
  files,
  total,
  staged,
  t,
  act,
}: {
  label: string;
  files: FileRow[];
  total: number;
  staged: boolean;
  t: T;
  act: Act;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="file-group" aria-label={label}>
      <h3>
        <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
          {label} <small>{total}</small>
        </button>
      </h3>
      {expanded &&
        files.map((f) => {
          const side = staged ? 'staged' : f.conflict ? 'conflict' : f.untracked ? 'untracked' : 'unstaged';
          const invoke = (a: string) => act(a, { selection: [f.id], side });
          const stage = staged ? 'unstage' : 'stage',
            parts = f.label.split('/'),
            name = parts.pop();
          const status = f.conflict ? 'U' : f.untracked ? '?' : f.xy[staged ? 0 : 1];
          const items = [
            stage,
            ...(f.conflict ? ['editFile'] : [staged ? 'unstageLines' : 'stageLines']),
            'fileHistory',
          ].map((k) => ({ label: t(k), run: () => invoke(k) }));
          const showMenu = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.menu-trigger')?.click();
          return (
            <div
              className="file"
              key={f.id}
              onContextMenu={(e) => {
                e.preventDefault();
                showMenu(e.currentTarget);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                  e.preventDefault();
                  showMenu(e.currentTarget);
                }
              }}
            >
              <button
                className="file-link"
                aria-label={f.label}
                title={f.label}
                onClick={() => invoke('diff')}
              >
                <FileIcon mark={f.icon} />
                <span>{name}</span>
                <small>{parts.join('/')}</small>
              </button>
              <div className="row-actions">
                <IconButton name={staged ? 'remove' : 'add'} label={t(stage)} onClick={() => invoke(stage)} />
                <Menu label={t('fileMenu')} items={items} />
              </div>
              <code className={'file-status status-' + status}>{status}</code>
            </div>
          );
        })}
    </section>
  );
}
export function Changes({
  m,
  r,
  t,
  act,
  showJobs,
}: {
  m: Model;
  r?: Summary;
  t: T;
  act: Act;
  showJobs: () => void;
}) {
  const [text, setText] = useState(m.draft),
    [files, setFiles] = useState(m.files),
    [loading, setLoading] = useState(false);
  useIconFonts(m.iconFonts, m.iconRevision);
  const repaint = useRef(new Set<string>());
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
    { label: 'conflict', key: 'conflict', files: files.filter((f) => f.conflict) },
    { label: 'stagedGroup', key: 'staged', files: files.filter((f) => f.staged && !f.conflict) },
    {
      label: 'workingGroup',
      key: 'working',
      files: files.filter((f) => !f.conflict && (f.unstaged || f.untracked)),
    },
  ] as const;
  const canCommit = !!(
    text.trim() &&
    r &&
    (r.counts[0] > 0 || r.op === 'merge') &&
    !r.counts[3] &&
    m.snapshot
  );
  const commit = () => {
    if (canCommit) act('commit', { text });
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
                name="cloud-download"
                label={t('fetchButton')}
                onClick={() => act('fetch', { quick: true })}
              />
              {r.kind !== 'bare' && (
                <IconButton
                  name="repo-pull"
                  label={t('pullButton')}
                  onClick={() => act('pull', { quick: true })}
                />
              )}
              <IconButton
                name="repo-push"
                label={t('pushButton')}
                onClick={() => act('push', { quick: true })}
              />
            </div>
          )}
          <Menu
            label={t('changesMenu')}
            items={[
              ...(r ? [{ label: t('forcePush'), run: () => act('lease', { quick: true }) }] : []),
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
                onClick={generate}
              >
                <Icon name={generating ? 'loading codicon-modifier-spin' : 'sparkle'} />
              </button>
            </div>
            {(generating || feedback) && (
              <small role="status" className="generation-note">
                {generating ? t('generating') : t(feedback)}
              </small>
            )}
            <div className="commit-split">
              <button className="primary" disabled={!canCommit} onClick={commit}>
                <Icon name="check" />
                {t('commitButton')}
              </button>
              <Menu
                label={t('commitMenu')}
                icon="chevron-down"
                items={['amend', 'commitPush'].map((k) => ({ label: t(k), run: () => act(k, { text }) }))}
              />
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
              const total = m.fileTotals?.[group.key] ?? group.files.length;
              return (
                total > 0 && (
                  <FileGroup
                    key={group.key}
                    {...{ t, act, total }}
                    label={t(group.label)}
                    files={group.files}
                    staged={group.key === 'staged'}
                  />
                )
              );
            })}
            {r.count === 0 && (
              <p className="empty">
                <Icon name="check" /> {t('noChanges')}
              </p>
            )}
            {files.length < m.total && (
              <button
                className="load-more"
                disabled={loading}
                onClick={() => {
                  setLoading(true);
                  pending.current = send('files', { ...context(m), offset: files.length });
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
