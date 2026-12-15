import type { BoxSides, OverlayRect, PaddingSide } from './padding-geometry';

export function getMarginBands(rect: OverlayRect, margin: BoxSides, sx = 1, sy = 1) {
  return (['top', 'right', 'bottom', 'left'] as PaddingSide[]).map(side => {
    const value = margin[side];
    const horizontal = side === 'left' || side === 'right';
    const length = Math.abs(value) * (horizontal ? sx : sy);
    let band = { ...rect };
    if (side === 'top') band = { ...rect, top: value >= 0 ? rect.top - length : rect.top, height: length };
    if (side === 'bottom') band = { ...rect, top: value >= 0 ? rect.top + rect.height : rect.top + rect.height - length, height: length };
    if (side === 'left') band = { ...rect, left: value >= 0 ? rect.left - length : rect.left, width: length };
    if (side === 'right') band = { ...rect, left: value >= 0 ? rect.left + rect.width : rect.left + rect.width - length, width: length };
    return { side, value, rect: band, negative: value < 0 };
  });
}

// Measure neighboring layout boxes. Extra justification/margins are not all CSS gap.
export function getGapRegions(children: OverlayRect[], columnGap: number | null, rowGap: number | null, sx = 1, sy = 1) {
  const boxes = children.filter(rect => [rect.left, rect.top, rect.width, rect.height].every(Number.isFinite) && rect.width > 0 && rect.height > 0);
  const regions: Array<{ rect: OverlayRect; axis: 'x' | 'y'; actual: number; value: number; exact: boolean }> = [];
  for (const axis of ['x', 'y'] as const) {
    const start = axis === 'x' ? 'left' : 'top', length = axis === 'x' ? 'width' : 'height';
    const crossStart = axis === 'x' ? 'top' : 'left', crossLength = axis === 'x' ? 'height' : 'width';
    const scale = axis === 'x' ? sx : sy, expected = axis === 'x' ? columnGap : rowGap;
    if (!Number.isFinite(scale) || scale <= 0) continue;
    for (const a of boxes) {
      const end = a[start] + a[length];
      const candidates = boxes.filter(b => b !== a && b[start] >= end - 0.1 && Math.min(a[crossStart] + a[crossLength], b[crossStart] + b[crossLength]) - Math.max(a[crossStart], b[crossStart]) > 0.1);
      candidates.sort((a, b) => a[start] - b[start]);
      const b = candidates[0];
      if (!b || b[start] - end <= 0.1) continue;
      const low = Math.max(a[crossStart], b[crossStart]);
      const cross = Math.min(a[crossStart] + a[crossLength], b[crossStart] + b[crossLength]) - low;
      const rect = axis === 'x'
        ? { left: end, top: low, width: b.left - end, height: cross }
        : { left: low, top: end, width: cross, height: b.top - end };
      // A spanning/overlapping third item makes this a misleading filled region.
      if (boxes.some(c => c !== a && c !== b && Math.min(c.left + c.width, rect.left + rect.width) - Math.max(c.left, rect.left) > 0.1 && Math.min(c.top + c.height, rect.top + rect.height) - Math.max(c.top, rect.top) > 0.1)) continue;
      const actual = (b[start] - end) / scale;
      // Tolerate subpixel layout rounding, while retaining the measured geometry.
      const exact = expected !== null && Math.abs(actual - expected) <= 0.05;
      regions.push({ rect, axis, actual, value: exact && expected !== null ? expected : actual, exact });
      if (regions.length >= 80) return regions;
    }
  }
  return regions;
}

export function getScaledRadius(value: string, width: number, height: number, sx: number, sy: number) {
  const [x, y = x] = value.split(/\s+/);
  const radius = (part: string, basis: number) => part.endsWith('%') ? Number.parseFloat(part) * basis / 100 : Number.parseFloat(part) || 0;
  return { x: radius(x, width) * sx, y: radius(y, height) * sy };
}
