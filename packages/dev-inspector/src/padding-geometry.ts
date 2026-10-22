export type PaddingSide = 'top' | 'right' | 'bottom' | 'left';
export type BoxSides = Record<PaddingSide, number>;
export type OverlayRect = { left: number; top: number; width: number; height: number };

// Rect is viewport geometry; padding/borders/layout sizes are untransformed CSS px.
export function getPaddingBands(input: {
  rect: OverlayRect;
  layoutWidth: number;
  layoutHeight: number;
  border: BoxSides;
  padding: BoxSides;
}) {
  const { rect, layoutWidth, layoutHeight, border, padding } = input;
  const values = [rect.left, rect.top, rect.width, rect.height, layoutWidth, layoutHeight, ...Object.values(border), ...Object.values(padding)];
  if (values.some(value => !Number.isFinite(value)) || layoutWidth <= 0 || layoutHeight <= 0 || rect.width <= 0 || rect.height <= 0) return null;
  const sx = rect.width / layoutWidth, sy = rect.height / layoutHeight;
  const inner = {
    left: rect.left + Math.max(0, border.left) * sx,
    top: rect.top + Math.max(0, border.top) * sy,
    width: Math.max(0, rect.width - (Math.max(0, border.left) + Math.max(0, border.right)) * sx),
    height: Math.max(0, rect.height - (Math.max(0, border.top) + Math.max(0, border.bottom)) * sy),
  };
  const top = Math.min(inner.height, Math.max(0, padding.top) * sy);
  const bottom = Math.min(inner.height - top, Math.max(0, padding.bottom) * sy);
  const left = Math.min(inner.width, Math.max(0, padding.left) * sx);
  const right = Math.min(inner.width - left, Math.max(0, padding.right) * sx);
  const middle = Math.max(0, inner.height - top - bottom);
  const bands: Array<{ side: PaddingSide; value: number; rect: OverlayRect }> = [
    { side: 'top', value: padding.top, rect: { ...inner, height: top } },
    { side: 'right', value: padding.right, rect: { left: inner.left + inner.width - right, top: inner.top + top, width: right, height: middle } },
    { side: 'bottom', value: padding.bottom, rect: { ...inner, top: inner.top + inner.height - bottom, height: bottom } },
    { side: 'left', value: padding.left, rect: { left: inner.left, top: inner.top + top, width: left, height: middle } },
  ];
  return { inner, bands };
}
