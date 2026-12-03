import { useEffect, useRef, useState } from 'react';
import type { RepositoryInfo } from '../src/repo-info';
import type { branchOptions } from '../src/branches';
import { context, sameContext, send, type Model, type T, type Act } from './model';
import { Icon } from './controls';

type Answers = {
  repoInfo: { info: RepositoryInfo };
  branches: { branches: ReturnType<typeof branchOptions> };
};
function useDetails<K extends keyof Answers>(m: Model, type: K) {
  const key = JSON.stringify([m.session, m.repo, m.generation, m.snapshot, type]);
  const [answer, set] = useState<{ key: string; data?: Answers[K]; error?: string }>();
  const retry = useRef<() => void>(() => {});
  useEffect(() => {
    if (!m.snapshot) return;
    let id: string;
    const request = (signIn = false) => {
      set({ key });
      id = send(type, { ...context(m), ...(signIn && { signIn: true }) });
    };
    const receive = ({ data }: MessageEvent) => {
      if (data.requestId !== id || !sameContext(data, m)) return;
      if (data.type === type) set({ key, data });
      else if (data.type === 'readError') set({ key, error: data.message });
    };
    window.addEventListener('message', receive);
    retry.current = () => request(true);
    request();
    return () => {
      window.removeEventListener('message', receive);
      retry.current = () => {};
    };
  }, [key]);
  return { ...(answer?.key === key ? answer : {}), signIn: () => retry.current() };
}

export function RepoDetails({ m, t, id }: { m: Model; t: T; id: string }) {
  const { data, error, signIn } = useDetails(m, 'repoInfo');
  const info = data?.info;
  const time = (value: string | null) =>
    value ? (
      <time dateTime={value} title={new Date(value).toLocaleString(m.language)}>
        {new Date(value).toLocaleDateString(m.language, { day: 'numeric', month: 'short', year: 'numeric' })}
      </time>
    ) : (
      <span aria-label={t('dateUnknown')}>—</span>
    );
  return (
    <div className="repo-details slide-in" id={id} role="region" aria-label={t('repoDetails')}>
      {!info ? (
        <small role="status">{error || t('loading')}</small>
      ) : (
        <>
          <div className="owner-line">
            <Icon
              name={
                info.ownerType === 'Organization'
                  ? 'organization'
                  : info.ownerType === 'User'
                    ? 'account'
                    : 'repo'
              }
            />
            <span>
              <strong>{info.owner ?? t('unknownOwner')}</strong>
              {info.owner && (
                <small>
                  {t(
                    info.ownerType === 'User'
                      ? 'ownerUser'
                      : info.ownerType === 'Organization'
                        ? 'ownerOrg'
                        : 'unknownOwnerType',
                  )}
                </small>
              )}
            </span>
          </div>
          <dl
            className="repo-timeline"
            aria-label={t('repoTimeline')}
            data-span={
              info.start && info.end ? (info.start === info.end ? 'instant' : 'interval') : 'partial'
            }
          >
            <div data-known={!!info.start}>
              <dt>{t(info.source === 'github' ? 'repoCreated' : 'firstCommit')}</dt>
              <dd>{time(info.start)}</dd>
            </div>
            <div data-known={!!info.end}>
              <dt>{t(info.source === 'github' ? 'lastPush' : 'lastCommit')}</dt>
              <dd>{time(info.end)}</dd>
            </div>
          </dl>
          {info.canSignIn && (
            <button className="text-action" onClick={signIn}>
              {t('githubSignIn')}
            </button>
          )}
        </>
      )}
    </div>
  );
}

export function BranchList({
  m,
  t,
  current,
  act,
  close,
  trigger,
}: {
  m: Model;
  t: T;
  current?: string | null;
  act: Act;
  close: () => void;
  trigger: HTMLButtonElement | null;
}) {
  const { data, error } = useDetails(m, 'branches');
  const [filter, setFilter] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const branches = data?.branches ?? [];
  const visible = branches.filter((b) => b.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  useEffect(() => {
    if (data)
      (
        list.current?.querySelector<HTMLElement>('input, [aria-checked="true"]') ??
        list.current?.querySelector('button')
      )?.focus({ preventScroll: true });
  }, [data]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!list.current?.contains(e.target as Node) && !trigger?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [trigger, close]);
  const finish = () => {
    close();
    trigger?.focus();
  };
  return (
    <div
      className="branch-list slide-in"
      id="branch-options"
      ref={list}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish();
          return;
        }
        if (
          !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key) ||
          (e.target instanceof HTMLInputElement && ['Home', 'End'].includes(e.key))
        )
          return;
        const rows = Array.from(list.current?.querySelectorAll('button') ?? []);
        const i = rows.indexOf(document.activeElement as HTMLButtonElement);
        e.preventDefault();
        rows[
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? rows.length - 1
              : (i + (e.key === 'ArrowUp' ? -1 : 1) + rows.length) % rows.length
        ]?.focus();
      }}
    >
      {branches.length > 9 && (
        <input
          type="search"
          aria-label={t('searchBranch')}
          placeholder={t('searchBranch')}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
      )}
      {!visible.length && <small role="status">{error || t(!data ? 'loading' : 'nothing')}</small>}
      <div role="menu" aria-label={t('branchSwitch')}>
        {visible.map((b) => {
          const active = !b.remote && b.name === current;
          return (
            <button
              role="menuitemradio"
              className="branch-option"
              aria-checked={active}
              key={b.ref}
              title={b.ref}
              onClick={() => {
                finish();
                if (!active) act('branchSwitch', { ref: b.ref });
              }}
            >
              <Icon name={b.remote ? 'cloud' : 'git-branch'} />
              <span>{b.name}</span>
              {active && <Icon name="check" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
