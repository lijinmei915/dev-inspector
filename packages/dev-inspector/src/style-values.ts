import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { normalizeColor } from './color-model';
import type { ContainerStyleOption, DevInspectorTokenConfig, TypographyStyleOption } from './config';

export type SizeAxis = 'width' | 'height';
export type SizeMode = 'fill' | 'hug' | 'fixed';
export type AlignProp = 'justify-content' | 'align-items';
export type ScopeMode = 'current' | 'component';
export type InspectorSectionKey = 'text' | 'layout' | 'shadow' | 'space';
export type SelectionLabelPlacement = 'top' | 'bottom' | 'inside';
export type FourSides = { top: string; right: string; bottom: string; left: string };
export type SpaceVariant = 'padding' | 'margin' | 'gap';

export type ShadowParts = {
  x: string;
  y: string;
  blur: string;
  spread: string;
  color: string;
};

export const BORDER_STYLE_OPTIONS = [
  { label: '─', value: 'solid', title: '实线' },
  { label: '┄', value: 'dashed', title: '虚线' },
  { label: '⋯', value: 'dotted', title: '点线' },
  { label: '✕', value: 'none', title: '无' },
];

export const SIZE_OPTIONS: { label: string; mode: SizeMode; value?: string }[] = [
  { label: 'Fill', mode: 'fill', value: '100%' },
  { label: 'Hug', mode: 'hug', value: 'fit-content' },
  { label: 'Fixed', mode: 'fixed' },
];

export const JUSTIFY_OPTIONS = [
  { label: '默认', value: 'normal' },
  { label: '左', value: 'flex-start' },
  { label: '中', value: 'center' },
  { label: '右', value: 'flex-end' },
  { label: '分散', value: 'space-between' },
];

export const ALIGN_ITEMS_OPTIONS = [
  { label: '默认', value: 'normal' },
  { label: '上', value: 'flex-start' },
  { label: '中', value: 'center' },
  { label: '下', value: 'flex-end' },
  { label: '拉伸', value: 'stretch' },
];

export const SECTION_RESET_PROPS: Record<InspectorSectionKey, string[]> = {
  text: ['font-size', 'font-weight', 'color'],
  layout: ['translate', 'width', 'height', 'min-height', 'max-height', 'justify-content', 'align-items'],
  shadow: ['box-shadow'],
  space: ['padding', 'margin', 'gap'],
};

export const DEFAULT_SHADOW_PARTS: ShadowParts = {
  x: '0px',
  y: '14px',
  blur: '42px',
  spread: '0px',
  color: 'rgba(15,23,42,0.08)',
};

export const EMPTY_CUSTOM_SHADOW_PARTS: ShadowParts = {
  x: '0px',
  y: '0px',
  blur: '0px',
  spread: '0px',
  color: 'rgba(15,23,42,0)',
};

export function calcDropPos(rect: DOMRect, dropHeight = 280, dropWidth = 280): { top: number; left: number } {
  const spaceBelow = window.innerHeight - rect.bottom;
  const top = spaceBelow >= dropHeight + 8 ? rect.bottom + 4 : rect.top - dropHeight - 4;
  const maxLeft = Math.max(8, window.innerWidth - dropWidth - 8);
  return { top: Math.max(8, top), left: Math.min(Math.max(8, rect.left), maxLeft) };
}

export function handleArrowKeyStep<T extends HTMLElement>(
  event: ReactKeyboardEvent<T>,
  onStep: (delta: number) => void,
  onEnter?: () => void,
) {
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault();
    onStep(event.key === 'ArrowUp' ? 1 : -1);
    return;
  }
  if (event.key === 'Enter') onEnter?.();
}

export function getTypographyToken(
  fontSize: string,
  fontWeight: string,
  color: string,
  typographyTokens: DevInspectorTokenConfig['typographyTokens'],
) {
  const normalizedColor = normalizeColor(color);
  return typographyTokens.find(token =>
    token.fontSize === fontSize.trim()
    && token.fontWeight === fontWeight.trim()
    && normalizeColor(token.color) === normalizedColor,
  ) ?? null;
}

export function getTypographyStyles(tokens: DevInspectorTokenConfig): TypographyStyleOption[] {
  return tokens.typographyStyles ?? [];
}

export function getContainerStyles(tokens: DevInspectorTokenConfig): ContainerStyleOption[] {
  return tokens.containerStyles ?? tokens.borderStyles ?? [];
}

export function getTypographyStyle(
  fontSize: string,
  fontWeight: string,
  color: string,
  typographyStyles: TypographyStyleOption[],
  typographyTokens: DevInspectorTokenConfig['typographyTokens'],
): TypographyStyleOption | null {
  const matchedToken = getTypographyToken(fontSize, fontWeight, color, typographyTokens);
  const normalizedColor = normalizeColor(color);

  return (matchedToken
    ? typographyStyles.find(style => style.key === matchedToken.key)
    : null)
    ?? typographyStyles.find(style =>
      style.value === fontSize.trim()
      && style.fontWeight === fontWeight.trim()
      && normalizeColor(style.color) === normalizedColor,
    )
    ?? null;
}

export function getContainerStyle(
  backgroundColor: string,
  borderWidth: string,
  borderStyle: string,
  borderColor: string,
  borderRadius: string,
  containerStyles: ContainerStyleOption[],
): ContainerStyleOption | null {
  const normalizedBackground = normalizeColor(backgroundColor || 'transparent');
  const normalizedColor = normalizeColor(borderColor || 'transparent');
  const normalizedWidth = borderWidth.trim();
  const normalizedStyle = borderStyle.trim();
  const normalizedRadius = borderRadius.trim();

  return containerStyles.find(style =>
    normalizeColor(style.backgroundColor) === normalizedBackground
    && style.borderWidth === normalizedWidth
    && style.borderStyle === normalizedStyle
    && normalizeColor(style.borderColor) === normalizedColor
    && style.borderRadius === normalizedRadius,
  ) ?? null;
}

export function rgbToHex(rgb: string): string {
  const m = rgb.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
  if (!m) return rgb;
  return '#' + [m[1], m[2], m[3]].map(n => parseInt(n).toString(16).padStart(2, '0')).join('');
}

export function isTextEntryTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  return el.isContentEditable
    || tag === 'input'
    || tag === 'textarea'
    || tag === 'select'
    || !!el.closest('[contenteditable="true"]');
}

export function resolveColorValue(val: string): string {
  const normalized = normalizeColor(val || '');
  if (!normalized || normalized === 'transparent') return normalized || 'transparent';
  if (/^#[0-9a-f]{6}$/i.test(normalized) || /^rgba\([\d., ]+\)$/.test(normalized)) return normalized;
  if (typeof document === 'undefined' || !document.body || !CSS.supports('color', normalized)) return normalized;
  const direct = normalized.match(/^var\(\s*(--[\w-]+)\s*\)$/)?.[1];
  if (direct && !getComputedStyle(document.documentElement).getPropertyValue(direct).trim()) return normalized;
  const probe = document.createElement('div');
  probe.style.color = normalized;
  probe.style.position = 'fixed';
  probe.style.opacity = '0';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);
  const computed = normalizeColor(getComputedStyle(probe).color.trim());
  probe.remove();
  return computed || normalized;
}

export function isTransparentColor(val: string): boolean {
  return normalizeColor(val || 'transparent') === 'transparent';
}

export function formatColorDisplay(val: string): string {
  if (isTransparentColor(val)) return '透明';
  const m = val.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
  if (m) {
    const hex = '#' + [m[1], m[2], m[3]].map(n => parseInt(n).toString(16).padStart(2, '0')).join('');
    const alpha = Math.round(parseFloat(m[4]) * 100);
    return alpha < 100 ? `${hex} / ${alpha}%` : hex;
  }
  return val;
}

export function isColorDark(val: string): boolean {
  if (isTransparentColor(val)) return false;
  const m = val.match(/^#([0-9a-f]{6})$/i);
  if (!m) return true;
  const r = parseInt(m[1].slice(0, 2), 16);
  const g = parseInt(m[1].slice(2, 4), 16);
  const b = parseInt(m[1].slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

const shadowValueCache = new Map<string, string>();

export function canonicalizeShadowValue(val: string): string {
  const raw = (val || 'none').trim() || 'none';
  if (shadowValueCache.has(raw)) return shadowValueCache.get(raw)!;
  if (typeof document === 'undefined' || !document.body) return raw;
  const probe = document.createElement('div');
  probe.style.boxShadow = raw;
  probe.style.position = 'fixed';
  probe.style.opacity = '0';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);
  const normalized = getComputedStyle(probe).boxShadow.trim() || raw;
  probe.remove();
  shadowValueCache.set(raw, normalized);
  return normalized;
}

export function formatShadowDisplay(val: string): string {
  if (!val || val === 'none') return 'none';
  return val.replace(/(-?\d+(?:\.\d+)?)px\b/gi, '$1').replace(/\s+/g, ' ');
}

export function normalizeShadowLengthInput(input: string): string {
  const raw = input.trim();
  if (!raw) return '0px';
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return `${raw}px`;
  return raw;
}

export function parseShadowParts(value: string): ShadowParts {
  const raw = (value || 'none').trim();
  if (!raw || raw === 'none') return { ...DEFAULT_SHADOW_PARTS };
  const colorPattern = /(rgba?\([^)]+\)|hsla?\([^)]+\)|#[0-9a-f]{3,8}\b|var\([^)]+\)|\b(?:black|white|transparent)\b)/i;
  const colorMatch = raw.match(colorPattern);
  const color = colorMatch?.[0] ?? DEFAULT_SHADOW_PARTS.color;
  const remainder = raw
    .replace(colorPattern, '')
    .replace(/\binset\b/i, '')
    .split(/\s*,\s*/)[0]
    .trim();
  const parts = remainder.match(/-?\d*\.?\d+(?:px|rem|em|%)?/g) ?? [];
  return {
    x: normalizeShadowLengthInput(parts[0] ?? DEFAULT_SHADOW_PARTS.x),
    y: normalizeShadowLengthInput(parts[1] ?? DEFAULT_SHADOW_PARTS.y),
    blur: normalizeShadowLengthInput(parts[2] ?? DEFAULT_SHADOW_PARTS.blur),
    spread: normalizeShadowLengthInput(parts[3] ?? DEFAULT_SHADOW_PARTS.spread),
    color,
  };
}

export function buildShadowValue(parts: ShadowParts): string {
  return `${normalizeShadowLengthInput(parts.x)} ${normalizeShadowLengthInput(parts.y)} ${normalizeShadowLengthInput(parts.blur)} ${normalizeShadowLengthInput(parts.spread)} ${parts.color}`;
}

export function getShadowDisplay(
  val: string,
  authoredVal: string,
  shadowTokens: DevInspectorTokenConfig['shadowTokens'],
): { label: string; sub: string; isHardcoded: boolean } {
  const authoredVar = authoredVal.match(/var\((--[^),\s]+)/)?.[1];
  const normalized = canonicalizeShadowValue(val);
  const matched = shadowTokens.find(token => token.cssVar === authoredVar)
    ?? shadowTokens.find(token => canonicalizeShadowValue(token.value) === normalized);

  if (matched) {
    return {
      label: matched.label,
      sub: matched.cssVar,
      isHardcoded: false,
    };
  }

  return {
    label: val === 'none' ? '无' : '自定义',
    sub: formatShadowDisplay(val),
    isHardcoded: val !== 'none',
  };
}

export function getShadowChangeDisplay(
  val: string,
  authoredVal: string,
  shadowTokens: DevInspectorTokenConfig['shadowTokens'],
): string {
  const display = getShadowDisplay(val, authoredVal, shadowTokens);
  if (display.label === '无') return display.label;
  if (display.isHardcoded) return `${display.label}（${display.sub}）`;
  return display.label;
}

export function getComputedColor(el: Element, prop: string): string {
  return normalizeColor(getComputedStyle(el).getPropertyValue(prop).trim());
}

export function getComputedRadius(el: Element): string {
  return getComputedStyle(el).getPropertyValue('border-radius').trim();
}

export function getComputedPadding(el: Element): string {
  const cs = getComputedStyle(el);
  const t = cs.paddingTop, r = cs.paddingRight, b = cs.paddingBottom, l = cs.paddingLeft;
  if (t === r && r === b && b === l) return t;
  return `${t} ${r} ${b} ${l}`;
}

export function getComputedMargin(el: Element): string {
  const cs = getComputedStyle(el);
  const t = cs.marginTop, r = cs.marginRight, b = cs.marginBottom, l = cs.marginLeft;
  if (t === r && r === b && b === l) return t;
  return `${t} ${r} ${b} ${l}`;
}

export function parseTranslate(val: string): { x: number; y: number } {
  const raw = (val || 'none').trim();
  if (!raw || raw === 'none') return { x: 0, y: 0 };
  const parts = raw.split(/\s+/);
  const toNum = (v?: string) => v ? Number.parseFloat(v) || 0 : 0;
  return { x: toNum(parts[0]), y: toNum(parts[1]) };
}

export function getElementDocumentPosition(el: Element): { x: number; y: number } {
  const rect = el.getBoundingClientRect();
  return {
    x: rect.left + window.scrollX,
    y: rect.top + window.scrollY,
  };
}

export function getPositionBase(el: Element, translate: { x: number; y: number }): { x: number; y: number } {
  const pos = getElementDocumentPosition(el);
  return {
    x: pos.x - translate.x,
    y: pos.y - translate.y,
  };
}

export function formatTranslate(pos: { x: number; y: number }): string {
  return `${Math.round(pos.x)}px ${Math.round(pos.y)}px`;
}

export function formatPositionRecord(pos: { x: number; y: number }): string {
  return `X ${Math.round(pos.x)}px / Y ${Math.round(pos.y)}px`;
}

export function normalizeCssSize(v: string): string {
  const raw = v.trim();
  if (!raw) return 'auto';
  if (/^-?\d+(\.\d+)?$/.test(raw)) return `${raw}px`;
  const appendedPxNumber = raw.match(/px(-?\d+(?:\.\d+)?)$/i);
  if (appendedPxNumber) return `${appendedPxNumber[1]}px`;
  return raw;
}

export function getNumericCssValue(value: string, fallback = 0): number {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function isFlexGridDisplay(display: string): boolean {
  return display.includes('flex') || display.includes('grid');
}

export function getAuthoredStyleValue(el: Element, prop: string): string {
  const inline = (el as HTMLElement).style.getPropertyValue(prop).trim();
  if (inline) return inline;
  let found = '';
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules)) {
          if (!(rule instanceof CSSStyleRule)) continue;
          if (!rule.style.getPropertyValue(prop)) continue;
          if (el.matches(rule.selectorText)) found = rule.style.getPropertyValue(prop).trim();
        }
      } catch { /* ignore */ }
    }
  } catch {}
  return found;
}

export function inferSizeMode(el: Element, axis: SizeAxis, computedSize: string): SizeMode {
  const cs = getComputedStyle(el);
  const authored = getAuthoredStyleValue(el, axis).toLowerCase();
  const display = cs.display.trim();
  const flexGrow = Number.parseFloat(cs.flexGrow) || 0;

  if (authored) {
    if (authored === 'auto') return axis === 'height' ? 'hug' : 'fill';
    if (authored.includes('fit-content') || authored.includes('max-content') || authored.includes('min-content')) return 'hug';
    if (authored.includes('%') || authored.includes('vw') || authored.includes('vh') || flexGrow > 0) return 'fill';
    return 'fixed';
  }

  if (axis === 'width') {
    if (flexGrow > 0) return 'fill';
    if (display === 'block' && el.parentElement) {
      const parentWidth = el.parentElement.getBoundingClientRect().width;
      const selfWidth = el.getBoundingClientRect().width;
      if (parentWidth > 0 && selfWidth / parentWidth > 0.88) return 'fill';
    }
    if (display.startsWith('inline')) return 'hug';
  }

  if (axis === 'height' && !getAuthoredStyleValue(el, 'min-height') && computedSize !== '0px') {
    return 'hug';
  }

  return 'fixed';
}

export function sizeValueForMode(mode: SizeMode, current: string): string {
  if (mode === 'fill') return '100%';
  if (mode === 'hug') return 'fit-content';
  return current || '0px';
}

export function formatSizeDisplay(value: string): string {
  const raw = value.trim();
  const pxMatch = raw.match(/^(-?\d+(?:\.\d+)?)px$/i);
  if (!pxMatch) return raw;
  const rounded = Math.round(Number.parseFloat(pxMatch[1]) * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded.toFixed(0) : rounded.toFixed(1)}px`;
}

export function formatLengthControlValue(value: string): string {
  const raw = formatSizeDisplay(value || '').trim();
  const pxMatch = raw.match(/^(-?\d+(?:\.\d+)?)px$/i);
  return pxMatch ? pxMatch[1] : raw;
}

export function formatFontSizeControlValue(value: string): string {
  const raw = formatSizeDisplay(value || '').trim();
  if (!raw || raw === '—') return raw || '—';
  const pxMatch = raw.match(/^(-?\d+(?:\.\d+)?)px$/i);
  return pxMatch ? `${pxMatch[1]}px` : raw;
}

export function displaySizeValue(cssValue: string, current: string): string {
  if (!cssValue || cssValue === '100%' || cssValue === 'fit-content') return formatLengthControlValue(current || '0px');
  return formatLengthControlValue(cssValue);
}

export function getOneLineHugHeight(el: Element | null): number {
  if (!(el instanceof HTMLElement)) return 0;
  const hasText = (el.textContent ?? '').trim().length > 0;
  const isTextControl = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLButtonElement;
  if (!hasText && !isTextControl) return 0;

  const cs = getComputedStyle(el);
  const fontSize = Number.parseFloat(cs.fontSize) || 0;
  const lineHeight = cs.lineHeight === 'normal'
    ? fontSize * 1.2
    : Number.parseFloat(cs.lineHeight) || fontSize * 1.2;
  const paddingY = (Number.parseFloat(cs.paddingTop) || 0) + (Number.parseFloat(cs.paddingBottom) || 0);
  const borderY = (Number.parseFloat(cs.borderTopWidth) || 0) + (Number.parseFloat(cs.borderBottomWidth) || 0);
  return Math.ceil(lineHeight + paddingY + borderY);
}

export function clampHeightToOneLine(cssValue: string, el: Element | null): string {
  const px = cssValue.match(/^(-?\d+(?:\.\d+)?)px$/i);
  if (!px) return cssValue;
  const minH = getOneLineHugHeight(el);
  if (!minH) return cssValue;
  return `${Math.max(Number.parseFloat(px[1]), minH)}px`;
}

export function normalizeSpacingInput(
  input: string,
  spaceSteps: DevInspectorTokenConfig['spaceSteps'],
): string {
  const raw = input.trim();
  if (!raw) return '0px';

  const step = spaceSteps.find(s => s.label.toLowerCase() === raw.toLowerCase());
  if (step) return step.val;

  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return `${raw}px`;
  return raw;
}

export function normalizeCssLengthInput(input: string): string {
  const raw = input.trim();
  if (!raw) return '';
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) return `${raw}px`;
  return raw;
}

export function supportsCssValue(prop: string, value: string): boolean {
  return typeof CSS === 'undefined' || CSS.supports(prop, value);
}

export function isNegativeSpacingValue(value: string): boolean {
  return /^-\d/.test(value.trim());
}

export function calcPanelPos(rect: DOMRect): { top: number; left: number } {
  const W = 380;
  const maxH = window.innerHeight * 0.9;
  let left = rect.right + 16;
  let top = rect.top;
  if (left + W > window.innerWidth - 8) left = Math.max(8, rect.left - W - 16);
  top = Math.min(top, window.innerHeight - maxH - 8);
  top = Math.max(8, top);
  return { top, left };
}

export function calcSelectionLabelPos(rect: DOMRect, text: string, extraHeight = 0): { top: number; left: number; placement: SelectionLabelPlacement } {
  const labelH = 30 + extraHeight;
  const gap = 8;
  const margin = 8;
  const labelW = Math.min(260, Math.max(96, text.length * 13 + 28));
  const panelRect = document.querySelector('.di-panel')?.getBoundingClientRect() ?? null;
  const clampLeft = (left: number) => Math.min(
    Math.max(left, margin + labelW / 2),
    window.innerWidth - margin - labelW / 2,
  );
  const intersectsPanel = (top: number, left: number) => {
    if (!panelRect) return false;
    const box = {
      left: left - labelW / 2,
      right: left + labelW / 2,
      top,
      bottom: top + labelH,
    };
    return box.left < panelRect.right
      && box.right > panelRect.left
      && box.top < panelRect.bottom
      && box.bottom > panelRect.top;
  };
  const centerLeft = clampLeft(rect.left + rect.width / 2);
  const candidates: Array<{ placement: SelectionLabelPlacement; top: number; left: number }> = [
    { placement: 'top', top: rect.top - labelH - gap, left: centerLeft },
    { placement: 'bottom', top: rect.bottom + gap, left: centerLeft },
  ];
  const visibleCandidate = candidates.find(candidate =>
    candidate.top >= margin
    && candidate.top + labelH <= window.innerHeight - margin
    && !intersectsPanel(candidate.top, candidate.left)
  );
  if (visibleCandidate) return visibleCandidate;

  const insideLeft = clampLeft(
    rect.width >= labelW + 16 ? rect.left + labelW / 2 + 8 : rect.left + rect.width / 2,
  );
  const insideTop = Math.min(
    Math.max(rect.top + 8, margin),
    window.innerHeight - labelH - margin,
  );
  return { placement: 'inside', top: insideTop, left: insideLeft };
}

export function matchPreset<T extends { value: string }>(presets: T[], val: string): T | null {
  const px = val.replace(/\s/g, '');
  return presets.find(p => p.value === px || p.value === val) ?? null;
}

export function resizeTextareaToContent(el: HTMLTextAreaElement) {
  el.style.height = 'auto';
  el.style.height = `${el.scrollHeight}px`;
}

export function parseFourSides(val: string): FourSides {
  const p = (val || '0px').trim().split(/\s+/);
  if (p.length === 1) return { top: p[0], right: p[0], bottom: p[0], left: p[0] };
  if (p.length === 2) return { top: p[0], right: p[1], bottom: p[0], left: p[1] };
  if (p.length === 3) return { top: p[0], right: p[1], bottom: p[2], left: p[1] };
  return { top: p[0], right: p[1], bottom: p[2], left: p[3] };
}

export function joinFourSides(s: FourSides): string {
  if (s.top === s.right && s.right === s.bottom && s.bottom === s.left) return s.top;
  if (s.top === s.bottom && s.left === s.right) return `${s.top} ${s.right}`;
  return `${s.top} ${s.right} ${s.bottom} ${s.left}`;
}

export function formatSpaceShort(value: string): string {
  const normalized = normalizeSpacingInput(value || '0px', []);
  return normalized.replace(/px$/i, '');
}

export function formatSpaceRecordShort(value: string): string {
  return normalizeSpacingInput(value || '0px', []);
}

export function isZeroLengthValue(value: string): boolean {
  const normalized = normalizeSpacingInput(value || '0px', []).trim();
  return /^-?0(?:\.0+)?(?:px|rem|em|%)?$/i.test(normalized);
}

export function getSpaceStepMatch(
  variant: SpaceVariant,
  value: string,
  spaceSteps: DevInspectorTokenConfig['spaceSteps'],
) {
  if (variant === 'gap') {
    const normalized = normalizeSpacingInput(value, spaceSteps);
    return spaceSteps.find(step => step.val === normalized) ?? null;
  }
  const sides = parseFourSides(value);
  const isUniform = sides.top === sides.right && sides.right === sides.bottom && sides.bottom === sides.left;
  return isUniform ? spaceSteps.find(step => step.val === sides.top) ?? null : null;
}

export function isEmptySpaceValue(variant: SpaceVariant, value: string): boolean {
  if (variant === 'gap') return isZeroLengthValue(value);
  const sides = parseFourSides(value);
  return Object.values(sides).every(isZeroLengthValue);
}

export function getSpaceSummary(variant: SpaceVariant, value: string): string {
  if (variant === 'gap') return isEmptySpaceValue(variant, value) ? '' : `gap ${formatSpaceShort(value)}`;
  const sides = parseFourSides(value);
  const entries = [
    ['上', sides.top],
    ['右', sides.right],
    ['下', sides.bottom],
    ['左', sides.left],
  ].filter(([, sideValue]) => !isZeroLengthValue(sideValue));
  return entries.map(([label, sideValue]) => `${label}${formatSpaceShort(sideValue)}`).join(' / ');
}

export function getSpaceRecordSummary(variant: SpaceVariant, value: string): string {
  if (variant === 'gap') return isEmptySpaceValue(variant, value) ? '' : `gap ${formatSpaceRecordShort(value)}`;
  const sides = parseFourSides(value);
  const entries = [
    ['上', sides.top],
    ['右', sides.right],
    ['下', sides.bottom],
    ['左', sides.left],
  ].filter(([, sideValue]) => !isZeroLengthValue(sideValue));
  return entries.map(([label, sideValue]) => `${label}${formatSpaceRecordShort(sideValue)}`).join(' / ');
}

export function getCompactAxisInputWidth(label: string, value: string): number {
  const text = String(value || '0');
  const leftPadding = label.length > 1 ? 42 : 25;
  const rightPadding = 9;
  const valueWidth = Math.max(8, text.length * 7.5);
  const minWidth = label.length > 1 ? 66 : 52;
  return Math.ceil(Math.min(96, Math.max(minWidth, leftPadding + valueWidth + rightPadding)));
}
