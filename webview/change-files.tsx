import { useState, type MouseEvent, type KeyboardEvent } from 'react';
import { deletionSide, selectionRanges, type ChangeGroup } from '../src/change-groups';
import { type T, type Act, type FileRow } from './model';
import { FileIcon } from './file-icon';
import { Icon, IconButton, Menu } from './controls';

export interface FileSelection {
  group: ChangeGroup;
  snapshot: string;
  ids: Set<string>;
  anchor: string;
}
export function FileGroup({
  label,
  group,
  files,
  total,
  selection,
  select,
  t,
  act,
  stagingAll,
}: {
  label: string;
  group: ChangeGroup;
  files: FileRow[];
  total: number;
  selection?: FileSelection;
  select: (ids: Set<string>, anchor: string) => void;
  t: T;
  act: Act;
  stagingAll: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const staged = group === 'staged',
    stage = staged ? 'unstage' : 'stage';
  const count = selection?.ids.size ?? 0;
  const batchLabel = t(staged ? 'unstageSelected' : 'stageSelected').replace('{n}', String(count));
  const applySelection = () => {
    if (selection?.ids.size) act(stage, { side: group, ranges: selectionRanges(files, selection.ids) });
  };
  const choose = (index: number, toggle: boolean, range: boolean) => {
    const id = files[index].id;
    if (range) {
      const anchor = selection ? files.findIndex((f) => f.id === selection.anchor) : -1;
      const start = anchor < 0 ? index : anchor;
      const ids = new Set(toggle ? selection?.ids : []);
      for (let i = Math.min(start, index); i <= Math.max(start, index); i++) ids.add(files[i].id);
      select(ids, files[start].id);
    } else if (toggle) {
      const ids = new Set(selection?.ids);
      if (ids.has(id)) ids.delete(id);
      else ids.add(id);
      select(ids, id);
    } else select(new Set([id]), id);
  };
  const navigate = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'Escape') {
      select(new Set(), '');
      return;
    }
    if (event.key === ' ') {
      event.preventDefault();
      choose(index, true, event.shiftKey);
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const next = index + (event.key === 'ArrowDown' ? 1 : -1);
    if (next < 0 || next >= files.length) return;
    if (event.shiftKey) {
      if (!selection?.anchor) {
        select(new Set([files[index].id, files[next].id]), files[index].id);
      } else choose(next, event.ctrlKey || event.metaKey, true);
    }
    event.currentTarget.closest('section')?.querySelectorAll<HTMLButtonElement>('.file-link')[next]?.focus();
  };
  return (
    <section className="file-group" aria-label={label}>
      <div className="file-group-header">
        <h3>
          <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
            <Icon name="chevron-right" />
            {label} <small>{total}</small>
          </button>
        </h3>
        {count > 1 && (
          <button
            className="selection-action"
            onClick={applySelection}
            title={batchLabel}
            aria-label={batchLabel}
          >
            <Icon name={staged ? 'remove' : 'add'} />
            {count}
          </button>
        )}
        {group === 'unstaged' && (
          <IconButton
            name={stagingAll ? 'loading' : 'add'}
            label={t('stageAll')}
            busyLabel={stagingAll ? t('stagingAll') : undefined}
            onClick={() => act('stageAll')}
          />
        )}
      </div>
      {expanded &&
        files.map((f, index) => {
          const side = staged ? 'staged' : f.conflict ? 'conflict' : f.untracked ? 'untracked' : 'unstaged';
          const invoke = (a: string) => act(a, { selection: [f.id], side });
          const picked = !!selection?.ids.has(f.id),
            multi = picked && count > 1;
          const apply = () => (multi ? applySelection() : invoke(stage));
          const restore = deletionSide(f) === group && f.canRestore !== false;
          const parts = f.label.split('/'),
            name = parts.pop();
          const status = f.conflict ? 'U' : f.untracked ? '?' : f.xy[staged ? 0 : 1];
          const items = [
            { label: multi ? batchLabel : t(stage), run: apply },
            ...[
              ...(restore ? ['restoreDeleted'] : []),
              ...(f.conflict ? ['editFile'] : [staged ? 'unstageLines' : 'stageLines']),
              'fileHistory',
            ].map((k) => ({ label: t(k), run: () => invoke(k) })),
          ];
          const showMenu = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('.menu-trigger')?.click();
          const click = (event: MouseEvent) => {
            const toggle = event.ctrlKey || event.metaKey;
            choose(index, toggle, event.shiftKey);
            if (!toggle && !event.shiftKey) invoke('diff');
          };
          return (
            <div
              className={'file' + (picked ? ' selected' : '')}
              key={f.id}
              onContextMenuCapture={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!picked) choose(index, false, false);
                showMenu(e.currentTarget);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
                  e.preventDefault();
                  e.stopPropagation();
                  showMenu(e.currentTarget);
                }
              }}
            >
              <button
                className="file-link"
                aria-label={f.label}
                aria-pressed={picked}
                title={f.label}
                onClick={click}
                onKeyDown={(e) => navigate(e, index)}
              >
                <FileIcon mark={f.icon} />
                <span>{name}</span>
                <small>{parts.join('/')}</small>
              </button>
              <div className="row-actions">
                {restore && (
                  <IconButton
                    name="discard"
                    label={t('restoreDeleted')}
                    onClick={() => invoke('restoreDeleted')}
                  />
                )}
                <IconButton
                  name={staged ? 'remove' : 'add'}
                  label={multi ? batchLabel : t(stage)}
                  onClick={apply}
                />
                <Menu contextual label={t('fileMenu')} items={items} />
              </div>
              <code className={'file-status status-' + status}>{status}</code>
            </div>
          );
        })}
    </section>
  );
}
