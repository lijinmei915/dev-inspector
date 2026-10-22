import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { HINT_NAMES, readStyleHint } from './style-hint-model';
import type { HintKind, HintModel, HintRequest } from './style-hint-model';

function StyleOverlay({ target, request, panel }: { target: Element; request: HintRequest; panel: Element | null }) {
  const [model, setModel] = useState<HintModel | null>(null);
  useEffect(() => {
    let frame = 0, previous = '';
    const update = () => {
      const effectiveTarget = request.targetSelector ? document.querySelector(request.targetSelector) : target;
      const next = effectiveTarget ? readStyleHint(effectiveTarget, request) : null, serialized = JSON.stringify(next);
      if (serialized !== previous) { previous = serialized; setModel(next); }
      frame = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(frame);
  }, [target, request]);
  if (!model) return null;
  const limitX = Math.max(0, window.innerWidth), limitY = Math.max(0, window.innerHeight);
  let badgeLeft = Math.max(4, Math.min(model.anchor.left, limitX - 330));
  let badgeTop = Math.max(4, Math.min(model.anchor.top - 26, limitY - 30));
  const panelRect = panel?.getBoundingClientRect();
  if (panelRect && badgeLeft < panelRect.right && badgeLeft + 320 > panelRect.left && badgeTop < panelRect.bottom && badgeTop + 24 > panelRect.top) {
    if (panelRect.right + 328 <= limitX) badgeLeft = panelRect.right + 8;
    else if (panelRect.left >= 328) badgeLeft = panelRect.left - 328;
    else if (panelRect.bottom + 30 < limitY) badgeTop = panelRect.bottom + 4;
  }
  return createPortal(
    <div className="di-style-overlay" aria-hidden="true" data-di-style-hint={request.kind} data-di-hint-part={request.part}>
      {model.regions.map((region, index) => {
        const r = region.rect;
        // Keep the original rectangle/radius; clipping the overlay preserves geometry.
        if (r.left + r.width < 0 || r.top + r.height < 0 || r.left > limitX || r.top > limitY) return null;
        const x = Math.max(0, Math.min(limitX, r.left + r.width)) - Math.max(0, r.left);
        const y = Math.max(0, Math.min(limitY, r.top + r.height)) - Math.max(0, r.top);
        return (
          <div className={`di-style-region di-style-region--${region.paint}`} data-di-hint-region={region.paint} key={index}
            style={{ left: r.left, top: r.top, width: r.width, height: r.height, borderRadius: region.radius }}>
            {region.label && <span className="di-style-value" style={{ left: Math.max(0, -r.left) + x / 2, top: Math.max(0, -r.top) + y / 2 }}>{region.label}</span>}
          </div>
        );
      })}
      <span className="di-style-badge" style={{ left: badgeLeft, top: badgeTop }}>{model.badge}</span>
    </div>, document.body,
  );
}

export function StyleHint({ target, children }: { target: Element; children: ReactNode }) {
  const [hover, setHover] = useState<HintRequest | null>(null);
  const [focus, setFocus] = useState<HintRequest | null>(null);
  const owner = useRef<HTMLDivElement>(null);
  useEffect(() => {
    setHover(null); setFocus(null);
    const clear = () => { setHover(null); setFocus(null); };
    window.addEventListener('blur', clear);
    return () => window.removeEventListener('blur', clear);
  }, [target]);
  const getRequest = (el: EventTarget): HintRequest | null => {
    if (!(el instanceof Element)) return null;
    const field = el.closest<HTMLElement>('[data-di-hint]');
    if (!field || !owner.current?.contains(field)) return null;
    const kind = field.dataset.diHint as HintKind;
    if (!(kind in HINT_NAMES)) return null;
    const part = el.closest<HTMLElement>('[data-di-hint-part]')?.dataset.diHintPart;
    const axis = el.closest<HTMLElement>('[data-di-hint-axis]')?.dataset.diHintAxis;
    return { kind, part: part === 'top' || part === 'right' || part === 'bottom' || part === 'left' ? part : 'all', axis: axis === 'x' || axis === 'y' ? axis : 'all', label: field.dataset.diHintLabel || HINT_NAMES[kind], targetSelector: field.dataset.diHintTarget };
  };
  const activate = (setter: typeof setHover, next: HintRequest | null) => setter(prev => JSON.stringify(prev) === JSON.stringify(next) ? prev : next);
  return (
    <div ref={owner} className="di-style-hint-boundary"
      onPointerOver={event => activate(setHover, getRequest(event.target))}
      onPointerLeave={() => setHover(null)}
      onFocusCapture={event => {
        if (event.target.matches(':focus-visible')) { setHover(null); activate(setFocus, getRequest(event.target)); }
        else setFocus(null);
      }}
      onBlurCapture={event => { if (!owner.current?.contains(event.relatedTarget as Node | null)) setFocus(null); }}>
      {children}
      {(hover || focus) && <StyleOverlay target={target} request={(hover || focus)!} panel={owner.current?.querySelector('.di-panel') ?? null} />}
    </div>
  );
}
