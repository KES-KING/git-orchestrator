import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import type { CommitActivity, HistoryScope } from '../src/history';
import { context, send, type Model, type T } from './model';

const dayMs = 86400000;
const weekday = (day: number) => new Date(day * dayMs).getUTCDay();
const level = (count: number) => (count === 0 ? 0 : count === 1 ? 1 : count < 4 ? 2 : count < 8 ? 3 : 4);
const rangeLabels = ['0', '1', '2–3', '4–7', '8+'];
const isoDay = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10);
type DayFilter = { onDay: (date: string, count: number) => void; appliedDay?: string };

function Calendar({
  activity,
  language,
  shallow,
  scope,
  onDay,
  appliedDay,
  t,
}: {
  activity: CommitActivity;
  language: string;
  shallow: boolean;
  scope: string;
  t: T;
} & DayFilter) {
  const counts = useMemo(() => new Map(activity.days), [activity]);
  const first = activity.days[0][0],
    last = activity.days[activity.days.length - 1][0];
  const short = last - first < 7;
  const weekStart = language.startsWith('tr') ? 1 : 0;
  const origin = short ? first : first - ((weekday(first) - weekStart + 7) % 7);
  const stride = short ? 1 : 7;
  const columns = Math.floor((last - origin) / stride) + 1;
  const id = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0),
    [left, setLeft] = useState(0);
  const [selection, setSelection] = useState(last);
  const [hover, setHover] = useState<number>();
  const active = Math.max(first, Math.min(last, selection));
  const applied = appliedDay ? Date.parse(appliedDay) / dayMs : undefined;
  const activeColumn = Math.floor((active - origin) / stride);
  const shown = hover !== undefined && hover >= first && hover <= last ? hover : active;
  const formats = useMemo(
    () => ({
      range: new Intl.DateTimeFormat(language, {
        timeZone: 'UTC',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
      full: new Intl.DateTimeFormat(language, { timeZone: 'UTC', dateStyle: 'full' }),
      month: new Intl.DateTimeFormat(language, { timeZone: 'UTC', month: 'short' }),
      weekday: new Intl.DateTimeFormat(language, { timeZone: 'UTC', weekday: 'short' }),
      number: new Intl.NumberFormat(language),
    }),
    [language],
  );
  const countText = (n: number) =>
    n === 1 ? t('activityOne') : t('activityCount').replace('{n}', formats.number.format(n));
  const dayText = (d: number) => formats.full.format(d * dayMs) + ' · ' + countText(counts.get(d) ?? 0);
  const compact = short && columns === 1;
  const step = short ? 38 : Math.max(8, Math.min(15, Math.floor(width / columns)));
  const size = short ? 12 : step - 2;
  const style = { '--activity-step': step + 'px', '--activity-size': size + 'px' } as CSSProperties;
  const stripWidth = columns * step;
  const visibleStart = Math.max(0, Math.min(columns - 1, Math.floor(left / step)) - 2);
  const visibleEnd = Math.min(columns, Math.ceil((left + width) / step) + 2);
  const visible: number[] = [];
  for (let c = visibleStart; c < visibleEnd; c++) visible.push(c);
  // Keep the keyboard's active descendant in the accessibility tree when the user scrolls away.
  if (activeColumn < visibleStart) visible.unshift(activeColumn);
  else if (activeColumn >= visibleEnd) visible.push(activeColumn);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [compact]);
  const anchored = useRef(true);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (anchored.current) el.scrollLeft = el.scrollWidth - el.clientWidth;
    setLeft(el.scrollLeft);
  }, [width, stripWidth, compact]);
  const choose = (day: number) => {
    const next = Math.min(last, Math.max(first, day));
    setSelection(next);
    setHover(undefined);
    const el = scroller.current;
    if (!el) return;
    const start = Math.floor((next - origin) / stride) * step;
    if (start < el.scrollLeft) el.scrollLeft = start;
    else if (start + step > el.scrollLeft + el.clientWidth) el.scrollLeft = start + step - el.clientWidth;
    setLeft(el.scrollLeft);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onDay(isoDay(active), counts.get(active) ?? 0);
      return;
    }
    const targets: Record<string, number> = {
      ArrowLeft: active - stride,
      ArrowRight: active + stride,
      ArrowUp: active - 1,
      ArrowDown: active + 1,
      Home: first,
      End: last,
    };
    if (!Object.hasOwn(targets, e.key)) return;
    e.preventDefault();
    choose(targets[e.key]);
  };
  const cellDay = (target: EventTarget | null) => {
    const value =
      target instanceof Element ? target.closest<HTMLElement>('[data-day]')?.dataset.day : undefined;
    return value === undefined ? undefined : Number(value);
  };
  const monthLabel = (col: number) => {
    const start = Math.max(first, origin + stride * col);
    if (short) return formats.weekday.format(start * dayMs);
    const date = new Date(start * dayMs);
    const prev = new Date(Math.max(first, start - 7) * dayMs);
    if (col && date.getUTCMonth() === prev.getUTCMonth()) return '';
    // Leave space for the next month when the history starts in the last few days of a month.
    if (col === 0 && columns > 3 && new Date((origin + 14) * dayMs).getUTCMonth() !== date.getUTCMonth())
      return '';
    if (columns > 54 && date.getUTCMonth() === 0) return String(date.getUTCFullYear());
    return formats.month.format(date);
  };
  const caption = formats.range.formatRange(first * dayMs, last * dayMs);
  if (compact)
    return (
      <figure className="activity-calendar activity-single" aria-label={t('commitActivity')} title={scope}>
        <div
          role="grid"
          tabIndex={0}
          aria-label={t('commitActivity')}
          aria-rowcount={1}
          onClick={() => onDay(isoDay(first), activity.total)}
          onKeyDown={onKey}
          aria-colcount={1}
          aria-activedescendant={id + '-' + first}
        >
          <div role="row">
            <div
              role="gridcell"
              className="activity-single-day"
              id={id + '-' + first}
              data-day={first}
              data-count={activity.total}
              data-filtered={appliedDay === isoDay(first) || undefined}
              aria-label={dayText(first)}
              title={dayText(first)}
            >
              <span className="activity-square" data-level={level(activity.total)} />
              <strong>{countText(activity.total)}</strong>
              <time dateTime={new Date(first * dayMs).toISOString().slice(0, 10)}>
                {formats.full.format(first * dayMs)}
              </time>
            </div>
          </div>
        </div>
        {shallow && <small>{t('activityShallow')}</small>}
      </figure>
    );
  return (
    <figure
      className={'activity-calendar' + (short ? ' activity-short' : '')}
      aria-label={t('commitActivity')}
      style={style}
    >
      <figcaption title={scope}>
        <strong>{countText(activity.total)}</strong>
        <span>{caption}</span>
      </figcaption>
      <div className="activity-chart">
        {!short && (
          <div className="activity-weekdays" aria-hidden="true">
            {Array.from({ length: 7 }, (_, r) => {
              const d = origin + r,
                wd = weekday(d);
              return <span key={r}>{[1, 3, 5].includes(wd) ? formats.weekday.format(d * dayMs) : ''}</span>;
            })}
          </div>
        )}
        <div
          className="activity-scroll"
          ref={scroller}
          tabIndex={0}
          role="grid"
          aria-label={t('commitActivity')}
          aria-describedby={id + '-keys'}
          aria-rowcount={short ? 1 : 7}
          aria-colcount={columns}
          aria-activedescendant={id + '-' + active}
          onKeyDown={onKey}
          onScroll={(e) => {
            const el = e.currentTarget;
            anchored.current = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
            setLeft(el.scrollLeft);
            setHover(undefined);
          }}
          onPointerOver={(e) => {
            if (e.pointerType !== 'touch') setHover(cellDay(e.target));
          }}
          onPointerLeave={() => setHover(undefined)}
          onClick={(e) => {
            const day = cellDay(e.target);
            if (day !== undefined) {
              choose(day);
              onDay(isoDay(day), counts.get(day) ?? 0);
              e.currentTarget.focus({ preventScroll: true });
            }
          }}
        >
          <div className="activity-strip" style={{ width: stripWidth }}>
            <div className="activity-months" aria-hidden="true">
              {visible.map((col) => (
                <span key={col} style={{ left: col * step }}>
                  {monthLabel(col)}
                </span>
              ))}
            </div>
            {Array.from({ length: short ? 1 : 7 }, (_, r) => (
              <div role="row" aria-rowindex={r + 1} className="activity-row" key={r}>
                {visible.map((col) => {
                  const day = origin + col * stride + r;
                  if (day < first || day > last) return null;
                  const n = counts.get(day) ?? 0,
                    label = dayText(day);
                  return (
                    <span
                      role="gridcell"
                      aria-colindex={col + 1}
                      aria-selected={day === active}
                      aria-label={label}
                      className="activity-day"
                      data-day={day}
                      data-count={n}
                      data-filtered={day === applied || undefined}
                      data-level={level(n)}
                      data-pointed={hover === day || undefined}
                      id={id + '-' + day}
                      key={col}
                      title={label}
                      style={{ left: col * step }}
                    >
                      <i className="activity-square" data-level={level(n)} />
                      {short && <span aria-hidden="true">{formats.number.format(n)}</span>}
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="activity-footer">
        <span className="activity-detail">
          {formats.range.format(shown * dayMs)} · {countText(counts.get(shown) ?? 0)}
        </span>
        {!short && (
          <span className="activity-legend" aria-hidden="true">
            {t('activityLess')}
            {rangeLabels.map((label, i) => (
              <i className="activity-square" data-level={i} key={i} title={label} />
            ))}
            {t('activityMore')}
          </span>
        )}
      </div>
      {shallow && <small>{t('activityShallow')}</small>}
      <span className="sr-only" id={id + '-keys'}>
        {scope}. {t('activityKeys')}
      </span>
    </figure>
  );
}

const ActivityChart = memo(Calendar);
export function useActivity(m: Model, scope: HistoryScope, reference: string | undefined, revision: string) {
  const key = JSON.stringify([m.session, m.repo, m.historyId, scope, reference]);
  const [result, setResult] = useState<{
    key: string;
    revision: string;
    activity?: CommitActivity;
    error?: string;
  }>();
  useEffect(() => {
    if (!m.repo || !m.historyId) return;
    const id = send('activity', {
      ...context(m),
      historyId: m.historyId,
      scope,
      ...(reference && { ref: reference }),
    });
    const receive = ({ data }: MessageEvent) => {
      if (data.requestId !== id || data.repo !== m.repo || data.historyId !== m.historyId) return;
      if (data.type === 'activity') setResult({ key, revision, activity: data.activity });
      if (data.type === 'readError') setResult({ key, revision, error: data.message });
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [key, revision]);
  const current = result?.key === key ? result : undefined;
  return { ...current, loading: !!m.historyId && current?.revision !== revision };
}
export function Activity({
  m,
  t,
  shallow,
  current,
  label,
  onDay,
  appliedDay,
}: { m: Model; t: T; shallow: boolean; current: ReturnType<typeof useActivity>; label: string } & DayFilter) {
  if (!m.repo || !m.historyId) return null;
  if (!current?.activity?.total)
    return (
      <p className="activity-status" role="status">
        {t('commitActivity')} · {current?.error ?? t(current?.activity ? 'activityEmpty' : 'loading')}
      </p>
    );
  return (
    <ActivityChart
      activity={current.activity}
      language={m.language}
      scope={label}
      {...{ shallow, t, onDay, appliedDay }}
    />
  );
}
