import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { getSelectionHint, getSelectionName } from './selection-interaction';

// Selection frames live on their own overlay so host overflow cannot clip them and
// objects larger than the viewport still show all four edges (clamped inward).
type Frame = {
  kind: 'hover' | 'selected' | 'preview';
  left: number; top: number; width: number; height: number;
  recordOnly: boolean;
  clipped: { left: boolean; top: boolean; right: boolean; bottom: boolean };
};
type HoverLabel = { left: number; top: number; text: string; hint: string | null; recordOnly: boolean };
type SelectedTag = { left: number; top: number; text: string; inside: boolean };
type OverlayModel = { frames: Frame[]; hoverLabel: HoverLabel | null; tag: SelectedTag | null };

const HOST_ROOT = 'html, body, body > #root, body > #app';

export function SelectionOverlay({ hoverEl, hoverRecordOnly, selectedRecordOnly, selectedName = null, previewEl = null }: {
  hoverEl: Element | null; hoverRecordOnly: boolean; selectedRecordOnly: boolean;
  /** Passive name tag on the selected frame; controls live in the toolbar chip. */
  selectedName?: string | null;
  /** Level hovered in the chip menu, drawn as a dashed preview frame. */
  previewEl?: Element | null;
}) {
  const [model, setModel] = useState<OverlayModel>({ frames: [], hoverLabel: null, tag: null });
  useEffect(() => {
    let frame = 0, previous = '';
    const update = () => {
      const limitX = Math.max(0, window.innerWidth), limitY = Math.max(0, window.innerHeight);
      const frames: Frame[] = [];
      const selected = new Set<Element>();
      document.querySelectorAll('.di-selected').forEach(element => {
        if (!element.closest('.di-panel') && !element.matches(HOST_ROOT)) selected.add(element);
      });
      const addFrame = (element: Element, kind: Frame['kind']) => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        if (rect.right < 0 || rect.bottom < 0 || rect.left > limitX || rect.top > limitY) return;
        const left = Math.max(0, rect.left - 2), top = Math.max(0, rect.top - 2);
        const right = Math.min(limitX, rect.right + 2), bottom = Math.min(limitY, rect.bottom + 2);
        frames.push({
          kind, left, top, width: right - left, height: bottom - top,
          recordOnly: kind === 'hover' ? hoverRecordOnly : kind === 'selected' && selectedRecordOnly,
          clipped: { left: rect.left - 2 < 0, top: rect.top - 2 < 0, right: rect.right + 2 > limitX, bottom: rect.bottom + 2 > limitY },
        });
      };
      selected.forEach(element => addFrame(element, 'selected'));
      const primary = frames.find(item => item.kind === 'selected');
      let tag: SelectedTag | null = null;
      if (selectedName && primary) {
        const width = Math.min(240, selectedName.length * 12 + 14);
        const inside = primary.top < 20;
        tag = { text: selectedName, inside, left: Math.max(0, Math.min(primary.left, limitX - width)), top: inside ? primary.top + 2 : primary.top - 18 };
      }
      if (previewEl?.isConnected && !selected.has(previewEl) && !previewEl.matches(HOST_ROOT)) addFrame(previewEl, 'preview');
      const hoverVisible = hoverEl?.isConnected && !selected.has(hoverEl) && !hoverEl.closest('.di-panel') && !hoverEl.matches(HOST_ROOT);
      let hoverLabel: HoverLabel | null = null;
      if (hoverVisible && hoverEl) {
        addFrame(hoverEl, 'hover');
        const rect = hoverEl.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0 && rect.right >= 0 && rect.bottom >= 0 && rect.left <= limitX && rect.top <= limitY) {
          const text = `${getSelectionName(hoverEl)} · ${Math.round(rect.width)}×${Math.round(rect.height)}`;
          const labelWidth = Math.min(320, text.length * 11 + 24);
          const left = Math.max(4, Math.min(Math.max(0, rect.left), limitX - labelWidth - 4));
          let top = Math.max(0, rect.top) - 26;
          if (top < 4) top = Math.min(limitY - 26, Math.max(0, rect.top) + 4);
          hoverLabel = { left, top, text, hint: getSelectionHint(hoverEl), recordOnly: hoverRecordOnly };
        }
      }
      const next: OverlayModel = { frames, hoverLabel, tag };
      const serialized = JSON.stringify(next);
      if (serialized !== previous) { previous = serialized; setModel(next); }
      frame = requestAnimationFrame(update);
    };
    update();
    return () => cancelAnimationFrame(frame);
  }, [hoverEl, hoverRecordOnly, selectedRecordOnly, selectedName, previewEl]);
  return createPortal(
    <div className="di-selection-overlay" aria-hidden="true">
      {model.frames.map((frame, index) => (
        <div
          key={`${frame.kind}-${index}`}
          className={`di-selection-frame di-selection-frame--${frame.kind}${frame.recordOnly ? ' di-selection-frame--record-only' : ''}`}
          data-di-selection-frame={frame.kind}
          style={{
            left: frame.left, top: frame.top, width: frame.width, height: frame.height,
            borderLeftStyle: frame.clipped.left ? 'dashed' : undefined,
            borderTopStyle: frame.clipped.top ? 'dashed' : undefined,
            borderRightStyle: frame.clipped.right ? 'dashed' : undefined,
            borderBottomStyle: frame.clipped.bottom ? 'dashed' : undefined,
          }}
        />
      ))}
      {model.tag && (
        <span className={`di-selection-tag${model.tag.inside ? ' di-selection-tag--inside' : ''}`} style={{ left: model.tag.left, top: model.tag.top }}>{model.tag.text}</span>
      )}
      {model.hoverLabel && (
        <span className="di-hover-label" style={{ left: model.hoverLabel.left, top: model.hoverLabel.top }}>
          <span className="di-hover-label__name">{model.hoverLabel.text}</span>
          {model.hoverLabel.hint && <span className="di-hover-label__hint">{model.hoverLabel.hint}</span>}
          {model.hoverLabel.recordOnly && <span className="di-hover-label__record">仅记录</span>}
        </span>
      )}
    </div>,
    document.body,
  );
}
