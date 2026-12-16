import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, ChevronUp, LocateFixed, X } from 'lucide-react';

export type SelectionChipLevel = { el: Element; name: string; size: string };

export type SelectionChipModel = {
  name: string;
  recordOnly: boolean;
  /** Source is a project-shared file (layout, menu config): editable after its impact is confirmed. */
  shared?: boolean;
  /** Hover note explaining the state (shared impact, missing or read-only source). */
  note?: string;
  /** Why the object can't take a prompt, in plain words, plus the button label when an ancestor can. */
  lock?: { reason: 'repeated' | 'missing' | 'external'; text: string; action?: string };
  /** Nearest ancestor with its own source, offered when the current object can't be edited. */
  editableParent?: SelectionChipLevel;
  /** Locked object the user came from after jumping to `editableParent`. */
  origin?: { el: Element; name: string };
  /** Ancestors from the outermost object down to the current selection (inclusive). */
  levels: SelectionChipLevel[];
  disabled?: boolean;
  onSelect: (el: Element) => void;
  /** Jump to `editableParent` and remember the locked object as `origin`. */
  onEnterParent?: () => void;
  onClear: () => void;
  onPreview: (el: Element | null) => void;
  onLocate: () => void;
};

/** Scope chip for the floating toolbar: name ⌄ opens the level menu, × returns to the whole page. */
export function SelectionChip({ model, offscreen, side }: { model: SelectionChipModel; offscreen: boolean; side: 'above' | 'below' }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const { name, recordOnly, shared, note, levels, disabled, onSelect, onClear, onPreview, onLocate } = model;
  const parent = levels.length > 1 ? levels[levels.length - 2] : null;
  const current = levels[levels.length - 1]?.el;

  useEffect(() => { setOpen(false); onPreview(null); }, [current]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!open) return;
    requestAnimationFrame(() => menu.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true }));
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && (menu.current?.contains(target) || trigger.current?.contains(target))) return;
      close(false);
    };
    window.addEventListener('pointerdown', dismiss, true);
    return () => window.removeEventListener('pointerdown', dismiss, true);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  function close(restoreFocus: boolean) {
    setOpen(false);
    onPreview(null);
    if (restoreFocus) trigger.current?.focus({ preventScroll: true });
  }
  function pick(action: () => void) {
    setOpen(false);
    onPreview(null);
    action();
  }
  function handleMenuKey(event: KeyboardEvent<HTMLDivElement>) {
    if (!open) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    event.stopPropagation();
    const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') || []);
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length];
    next?.focus();
  }

  if (offscreen) {
    return <div className="di-design-chip" data-record-only={recordOnly || undefined}>
      <button type="button" className="di-design-chip__name" title={`${name} 不在可视区域，点击定位`} aria-label={`定位 ${name}`} onClick={onLocate}>
        <span>{name}</span><LocateFixed size={13} aria-hidden="true" />
      </button>
    </div>;
  }

  return <div className="di-design-chip" data-record-only={recordOnly || undefined} onKeyDown={handleMenuKey}>
    <button ref={trigger} type="button" className="di-design-chip__name" disabled={disabled}
      title={note ? `${name} · ${note}` : `${name} · 选择层级`}
      aria-label={`选区层级：${name}${note ? `，${note}` : ''}`} aria-haspopup="menu" aria-expanded={open}
      onClick={() => (open ? close(false) : setOpen(true))}>
      {(recordOnly || shared) && <span className="di-design-chip__dot" data-kind={recordOnly ? 'locked' : 'shared'} aria-hidden="true" />}
      <span>{name}</span>
      {open ? <ChevronUp size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
    </button>
    <button type="button" className="di-design-chip__clear" title="清除选区，返回整页（Esc）" aria-label="清除选区，返回整页" disabled={disabled} onClick={onClear}>
      <X size={12} strokeWidth={2.4} aria-hidden="true" />
    </button>
    {open && <div ref={menu} className="di-design-popover di-design-chip__menu" data-side={side} role="menu" aria-label="选区层级"
      onPointerLeave={() => onPreview(null)}>
      <button type="button" role="menuitem" disabled={!parent} onClick={() => parent && pick(() => onSelect(parent.el))}
        onPointerEnter={() => onPreview(parent?.el || null)} onFocus={() => onPreview(parent?.el || null)}>
        选择上一层<kbd>Alt+↑</kbd>
      </button>
      <div className="di-design-menu-divider" />
      {levels.map((level, index) => {
        const isCurrent = index === levels.length - 1;
        return <button key={index} type="button" role="menuitemradio" aria-checked={isCurrent}
          className={isCurrent ? 'di-design-chip__current' : undefined}
          onClick={() => pick(() => (isCurrent ? undefined : onSelect(level.el)))}
          onPointerEnter={() => onPreview(isCurrent ? null : level.el)} onFocus={() => onPreview(isCurrent ? null : level.el)}>
          <span className="di-design-chip__level">{level.name}</span>
          <small>{level.size}</small>
        </button>;
      })}
      <div className="di-design-menu-divider" />
      <button type="button" role="menuitem" onClick={() => pick(onClear)} onPointerEnter={() => onPreview(null)} onFocus={() => onPreview(null)}>
        回到整页<kbd>Esc</kbd>
      </button>
    </div>}
  </div>;
}
