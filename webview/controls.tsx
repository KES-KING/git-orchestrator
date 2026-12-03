import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

export function Icon({ name }: { name: string }) {
  return <span className={'codicon codicon-' + name} aria-hidden="true" />;
}
export function IconButton({ name, label, onClick }: { name: string; label: string; onClick: () => void }) {
  return (
    <button className="icon-button" type="button" title={label} aria-label={label} onClick={onClick}>
      <Icon name={name} />
    </button>
  );
}
export function Section({
  name,
  label,
  hint,
  actions,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const [expanded, setExpanded] = useState(true);
  const id = useId();
  return (
    <section className={'pane ' + name + (expanded ? '' : ' folded')} aria-label={label}>
      <header className="pane-header">
        <h2>
          <button aria-expanded={expanded} aria-controls={id} onClick={() => setExpanded(!expanded)}>
            <Icon name={expanded ? 'chevron-down' : 'chevron-right'} />
            {label}
            {hint && <small aria-hidden="true">{hint}</small>}
          </button>
        </h2>
        <div className="actions">{actions}</div>
      </header>
      <div className="pane-body" id={id} hidden={!expanded}>
        {children}
      </div>
    </section>
  );
}
export type MenuItem = { label: string; run: () => void };
export function Menu({
  label,
  items,
  icon = 'ellipsis',
}: {
  label: string;
  items: MenuItem[];
  icon?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null),
    menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const id = useId();
  const close = () => {
    menu.current?.hidePopover();
    trigger.current?.focus();
  };
  const toggle = () => {
    const list = menu.current,
      button = trigger.current;
    if (!list || !button) return;
    if (list.matches(':popover-open')) {
      close();
      return;
    }
    list.showPopover();
    const box = button.getBoundingClientRect();
    list.style.left =
      Math.max(3, Math.min(box.right - list.offsetWidth, innerWidth - list.offsetWidth - 3)) + 'px';
    list.style.top =
      Math.max(3, box.bottom + list.offsetHeight > innerHeight ? box.top - list.offsetHeight : box.bottom) +
      'px';
    list.querySelector('button')?.focus();
  };
  return (
    <>
      <button
        type="button"
        ref={trigger}
        className="icon-button menu-trigger"
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={toggle}
      >
        <Icon name={icon} />
      </button>
      <div
        id={id}
        ref={menu}
        popover="auto"
        className="popup-menu"
        role="menu"
        aria-label={label}
        onToggle={(e) => setOpen(e.currentTarget.matches(':popover-open'))}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            close();
          }
          if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
            e.preventDefault();
            const options = Array.from(e.currentTarget.querySelectorAll('button'));
            const i = options.indexOf(document.activeElement as HTMLButtonElement);
            const next =
              e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? options.length - 1
                  : (i + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
            options[next]?.focus();
          }
        }}
      >
        {items.map((item) => (
          <button
            key={item.label}
            role="menuitem"
            onClick={() => {
              close();
              item.run();
            }}
          >
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}
export function Dialog({
  title,
  close,
  closeLabel,
  children,
}: {
  title: string;
  close: () => void;
  closeLabel: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="dialog-head">
        <h2 id={id}>{title}</h2>
        <IconButton name="close" label={closeLabel} onClick={close} />
      </header>
      {children}
    </dialog>
  );
}
