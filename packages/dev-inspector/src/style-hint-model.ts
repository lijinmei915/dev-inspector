import { getPaddingBands } from './padding-geometry';
import type { OverlayRect, PaddingSide } from './padding-geometry';
import { getGapRegions, getMarginBands, getScaledRadius } from './style-hint-geometry';

export type HintKind = 'padding' | 'margin' | 'gap' | 'position' | 'size' | 'align' | 'background' | 'border' | 'radius' | 'shadow' | 'text' | 'appearance' | 'component';
export type HintRequest = { kind: HintKind; part: PaddingSide | 'all'; axis: 'x' | 'y' | 'all'; label: string; targetSelector?: string };
export type HintRegion = { rect: OverlayRect; label?: string; paint: 'fill' | 'outline' | 'guide'; radius?: string };
export type HintModel = { regions: HintRegion[]; badge: string; anchor: OverlayRect };
export const HINT_NAMES: Record<HintKind, string> = { padding: '内边距', margin: '外边距', gap: '元素间距', position: '位置', size: '尺寸', align: '对齐', background: '背景', border: '边框', radius: '圆角', shadow: '阴影', text: '文字', appearance: '外观', component: '组件属性' };
const sideNames = { top: '上', right: '右', bottom: '下', left: '左' };
const format = (value: number) => `${Number(value.toFixed(2))}px`;
const rectOf = (el: Element): OverlayRect => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
};
const gapPx = (value: string) => value === 'normal' ? 0 : /^\d*\.?\d+px$/.test(value) ? Number.parseFloat(value) : null;
const alignmentNames: Record<string, string> = { normal: '默认', start: '起点', end: '终点', 'flex-start': '起点', 'flex-end': '终点', center: '居中', stretch: '拉伸', baseline: '基线', 'space-between': '两端分布', 'space-around': '两侧均分', 'space-evenly': '等距分布' };
const alignmentName = (value: string) => alignmentNames[value] || value;

function readBox(target: Element, text = false) {
  const fragments = target.getClientRects().length;
  if (!target.isConnected || fragments === 0 || (!text && fragments !== 1)) return null;
  for (let el: Element | null = target; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.rotate && style.rotate !== 'none' && style.rotate !== '0deg') return null;
    if (style.scale?.split(/\s+/).some(value => Number(value) <= 0)) return null;
    if (style.transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(style.transform);
      if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0 || matrix.a <= 0 || matrix.d <= 0) return null;
    }
  }
  const cs = getComputedStyle(target);
  if (cs.visibility !== 'visible' || cs.contentVisibility === 'hidden') return null;
  const px = (prop: string) => Number.parseFloat(cs.getPropertyValue(prop)) || 0;
  const border = { top: px('border-top-width'), right: px('border-right-width'), bottom: px('border-bottom-width'), left: px('border-left-width') };
  const padding = { top: px('padding-top'), right: px('padding-right'), bottom: px('padding-bottom'), left: px('padding-left') };
  const width = Number.parseFloat(cs.width), height = Number.parseFloat(cs.height);
  const layoutWidth = Number.isFinite(width) ? (cs.boxSizing === 'border-box' ? width : width + border.left + border.right + padding.left + padding.right) : target instanceof HTMLElement ? target.offsetWidth : 0;
  const layoutHeight = Number.isFinite(height) ? (cs.boxSizing === 'border-box' ? height : height + border.top + border.bottom + padding.top + padding.bottom) : target instanceof HTMLElement ? target.offsetHeight : 0;
  const rect = rectOf(target);
  const geometry = getPaddingBands({ rect, layoutWidth, layoutHeight, border, padding });
  if (!geometry) return null;
  const sx = rect.width / layoutWidth, sy = rect.height / layoutHeight;
  const content = {
    left: geometry.inner.left + padding.left * sx, top: geometry.inner.top + padding.top * sy,
    width: Math.max(0, geometry.inner.width - (padding.left + padding.right) * sx),
    height: Math.max(0, geometry.inner.height - (padding.top + padding.bottom) * sy),
  };
  const corners = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map(value => getScaledRadius(value, layoutWidth, layoutHeight, sx, sy));
  const radius = `${corners.map(c => `${c.x}px`).join(' ')} / ${corners.map(c => `${c.y}px`).join(' ')}`;
  return { cs, px, rect, border, padding, layoutWidth, layoutHeight, sx, sy, geometry, content, radius, corners };
}

function layoutChildren(target: Element) {
  return Array.from(target.children).filter(child => {
    const cs = getComputedStyle(child);
    return !['absolute', 'fixed'].includes(cs.position) && cs.display !== 'contents' && cs.visibility === 'visible' && child.getClientRects().length === 1;
  }).slice(0, 100).map(rectOf).filter(rect => rect.width > 0 && rect.height > 0);
}

function textRegions(target: Element): HintRegion[] {
  const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
  const regions: HintRegion[] = [];
  for (let node = walker.nextNode(), count = 0; node && count < 80; node = walker.nextNode(), count++) {
    if (!node.textContent?.trim() || !node.parentElement) continue;
    const parent = node.parentElement;
    const component = parent.closest('[data-component]');
    if (component && component !== target && target.contains(component)) continue;
    const cs = getComputedStyle(parent);
    if (cs.visibility !== 'visible' || cs.display === 'none') continue;
    const range = document.createRange(); range.selectNodeContents(node);
    for (const r of Array.from(range.getClientRects())) {
      if (r.width > 0 && r.height > 0) regions.push({ rect: { left: r.left, top: r.top, width: r.width, height: r.height }, paint: 'fill' });
      if (regions.length >= 160) return regions;
    }
  }
  return regions;
}

export function readStyleHint(target: Element, request: HintRequest): HintModel | null {
  const box = readBox(target, request.kind === 'text');
  if (!box) return null;
  const { cs, px, rect, border, layoutWidth, layoutHeight, sx, sy, geometry, content, radius } = box;
  const outline: HintRegion = { rect, paint: 'outline', radius };
  const model: HintModel = { regions: [outline], badge: request.label || HINT_NAMES[request.kind], anchor: rect };
  const filterSide = (side: PaddingSide) => request.part === 'all' || request.part === side;
  if (request.kind === 'padding' || request.kind === 'border' || request.kind === 'margin') {
    const bands = request.kind === 'padding' ? geometry.bands : request.kind === 'border'
      ? getPaddingBands({ rect, layoutWidth, layoutHeight, border: { top: 0, right: 0, bottom: 0, left: 0 }, padding: border })!.bands
      : getMarginBands(rect, { top: px('margin-top'), right: px('margin-right'), bottom: px('margin-bottom'), left: px('margin-left') }, sx, sy);
    const chosen = bands.filter(band => filterSide(band.side));
    model.regions = chosen.filter(band => band.rect.width > 0 && band.rect.height > 0).map(band => ({ rect: band.rect, label: `${sideNames[band.side]} ${format(band.value)}${band.value < 0 ? '（负外边距）' : ''}`, paint: band.value < 0 ? 'guide' : 'fill' }));
    if (!model.regions.length) model.regions.push(outline);
    model.badge = `${HINT_NAMES[request.kind]}${request.part === 'all' ? '' : sideNames[request.part]}${chosen.every(band => band.value === 0) ? '：0' : request.kind === 'margin' ? '（计算值；可能折叠）' : ''}`;
  } else if (request.kind === 'gap') {
    const regions = getGapRegions(layoutChildren(target), gapPx(cs.columnGap), gapPx(cs.rowGap), sx, sy);
    model.regions = regions.map(region => ({ rect: region.rect, paint: region.exact ? 'fill' : 'guide', label: region.exact ? `间距 ${format(region.actual)}` : `实际间隔 ${format(region.actual)}` }));
    model.badge = `元素间距：行 ${cs.rowGap} / 列 ${cs.columnGap}${regions.some(region => !region.exact) ? '（虚线含其他分布空间）' : ''}`;
    if (!model.regions.length) { model.regions.push(outline); model.badge += ' · 无可显示间隔'; }
  } else if (request.kind === 'size') {
    model.badge = `尺寸（边框盒）：W ${format(layoutWidth)} / H ${format(layoutHeight)}`;
    if (request.axis !== 'y') model.regions.push({ rect: { ...rect, height: 0 }, paint: 'guide', label: `W ${format(layoutWidth)}` });
    if (request.axis !== 'x') model.regions.push({ rect: { ...rect, width: 0 }, paint: 'guide', label: `H ${format(layoutHeight)}` });
  } else if (request.kind === 'position') {
    model.badge = `页面位置：X ${format(rect.left + window.scrollX)} / Y ${format(rect.top + window.scrollY)}`;
    if (request.axis !== 'y' && rect.left > 0) model.regions.push({ rect: { left: 0, top: rect.top, width: rect.left, height: 0 }, paint: 'guide' });
    if (request.axis !== 'x' && rect.top > 0) model.regions.push({ rect: { left: rect.left, top: 0, width: 0, height: rect.top }, paint: 'guide' });
  } else if (request.kind === 'align') {
    model.regions = [{ rect: content, paint: 'guide' }, ...layoutChildren(target).slice(0, 24).map(rect => ({ rect, paint: 'outline' as const }))];
    model.badge = cs.display.includes('flex')
      ? `对齐：主轴 ${alignmentName(cs.justifyContent)} / 交叉轴 ${alignmentName(cs.alignItems)}`
      : `对齐：列分布 ${alignmentName(cs.justifyContent)} / 行对齐 ${alignmentName(cs.alignItems)}`;
  } else if (request.kind === 'background') {
    const clip = cs.backgroundClip.split(',')[0].trim();
    const area = clip === 'content-box' ? content : clip === 'padding-box' ? geometry.inner : rect;
    const empty = cs.backgroundColor === 'rgba(0, 0, 0, 0)' && cs.backgroundImage === 'none';
    model.regions = [{ rect: area, radius: clip === 'border-box' ? radius : undefined, paint: empty || clip === 'text' ? 'outline' : 'fill' }];
    model.badge = `背景作用区域：${empty ? '透明' : cs.backgroundColor}${clip !== 'border-box' ? ` · ${clip}` : ''}`;
  } else if (request.kind === 'radius') {
    model.badge = `圆角：${cs.borderRadius}`;
    // Corner guides follow the actual (possibly elliptical) CSS radius.
    model.regions.push(...box.corners.map((corner, index) => ({
      rect: { left: rect.left + (index === 1 || index === 2 ? rect.width - corner.x : 0), top: rect.top + (index >= 2 ? rect.height - corner.y : 0), width: corner.x, height: corner.y },
      paint: 'guide' as const,
    })));
  } else if (request.kind === 'shadow') {
    model.badge = cs.boxShadow === 'none' ? '阴影：无' : cs.boxShadow.includes('inset') ? '阴影作用对象（含内阴影）' : '外阴影：围绕当前元素轮廓生效';
  } else if (request.kind === 'text') {
    model.regions = textRegions(target);
    if (!model.regions.length) model.regions.push(outline);
    model.badge = `${request.label || '文字'}：${cs.fontSize} / ${cs.fontWeight} / ${cs.lineHeight} · ${cs.color}`;
  } else if (request.kind === 'component') {
    model.badge = `${request.label || '组件属性'}：${target.getAttribute('data-component') || target.tagName.toLowerCase()}`;
  } else {
    model.badge = `外观作用于此对象 · 背景 ${cs.backgroundColor} · 边框 ${cs.borderTopWidth} · 圆角 ${cs.borderRadius}`;
  }
  return model;
}
