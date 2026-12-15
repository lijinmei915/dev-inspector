import { useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { calcPanelPos } from '../style-values';

export function usePanelDrag(initialEl: Element) {
  const [panelPos, setPanelPos] = useState(() => calcPanelPos(initialEl.getBoundingClientRect()));
  const dragRef = useRef<{ sx: number; sy: number; sl: number; st: number } | null>(null);

  function onDragStart(e: ReactMouseEvent) {
    if ((e.target as Element).closest('button, input, textarea')) return;
    e.preventDefault();
    dragRef.current = { sx: e.clientX, sy: e.clientY, sl: panelPos.left, st: panelPos.top };
    const onMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      const left = Math.max(0, Math.min(window.innerWidth - 380, dragRef.current.sl + ev.clientX - dragRef.current.sx));
      const top = Math.max(0, Math.min(window.innerHeight - 60, dragRef.current.st + ev.clientY - dragRef.current.sy));
      setPanelPos({ left, top });
    };
    const onUp = () => {
      dragRef.current = null;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  return { panelPos, setPanelPos, onDragStart };
}
