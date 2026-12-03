import { useEffect, useState } from 'react';
import { context, sameContext, send, type Model, type T, type Act } from './model';
import { Icon, IconButton } from './controls';
import type { TreeComparison } from '../src/commit-detail';
import type { Commit } from '../src/history';

export function Comparison({
  m,
  t,
  act,
  base,
  target,
  close,
}: {
  m: Model;
  t: T;
  act: Act;
  base: Commit;
  target: Commit;
  close: () => void;
}) {
  const from = base.oid,
    to = target.oid;
  const key = JSON.stringify([m.session, m.repo, m.snapshot, m.generation, from, to]);
  const [answer, set] = useState<{ key: string; value?: TreeComparison; error?: string }>();
  const [limit, more] = useState(100);
  useEffect(() => {
    const id = send('comparePair', { ...context(m), ref: to, parent: from });
    const receive = ({ data }: MessageEvent) => {
      if (data.requestId !== id || !sameContext(data, m)) return;
      if (data.type === 'comparePair') set({ key, value: data.comparison });
      if (data.type === 'readError') set({ key, error: data.message });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [key]);
  const data = answer?.key === key ? answer : undefined,
    result = data?.value;
  return (
    <aside className="inspector comparison" aria-label={t('pairResult')}>
      <header>
        <Icon name="git-compare" />
        <strong>{t('pairResult')}</strong>
        <IconButton name="close" label={t('close')} onClick={close} />
      </header>
      <dl className="compare-range">
        {[base, target].map((revision, index) => (
          <div key={revision.oid}>
            <dt>{t(index === 0 ? 'compareFrom' : 'compareTo')}</dt>
            <dd>
              <code title={revision.oid}>{revision.oid.slice(0, 9)}</code>
              <span title={revision.subject}>{revision.subject || t('untitledCommit')}</span>
            </dd>
          </div>
        ))}
      </dl>
      {result ? (
        <>
          <p className="compare-totals">
            {result.files.length} {t(result.files.length === 1 ? 'changedFile' : 'changedFiles')}{' '}
            <span className="plus">+{result.added}</span> <span className="minus">−{result.deleted}</span>
          </p>
          {result.files.slice(0, limit).map((f) => (
            <button
              key={f.id}
              className="detail-link compare-file"
              title={f.previous ? f.previous + ' → ' + f.label : f.label}
              onClick={() => act('pairDiff', { ref: to, parent: from, selection: [f.id] })}
            >
              <code>{f.status}</code>
              <span>{f.previous ? f.previous + ' → ' + f.label : f.label}</span>
              {f.added === null ? (
                <small>{t('binary')}</small>
              ) : (
                <small>
                  <b className="plus">+{f.added}</b> <b className="minus">−{f.deleted}</b>
                </small>
              )}
            </button>
          ))}
          {result.files.length > limit && (
            <button className="load-more" onClick={() => more((n) => n + 100)}>
              {t('loadMore')}
            </button>
          )}
        </>
      ) : (
        <p role="status">{data?.error || t('loading')}</p>
      )}
    </aside>
  );
}
