import { getUniqueElementSelector } from './selection';
import {
  getClasses,
  getComponentClasses,
  getComponentDisplayName,
  getInspectorComponentMeta,
  getStateClasses,
  isStateClass,
} from './component-identity';
import type { InspectorComponentMeta } from './component-identity';
import {
  formatColorDisplay,
  formatLengthControlValue,
  getComputedMargin,
  getComputedPadding,
  getNumericCssValue,
  getSpaceSummary,
  isFlexGridDisplay,
  isTransparentColor,
  isZeroLengthValue,
  resolveColorValue,
  rgbToHex,
} from './style-values';
import type { ScopeMode } from './style-values';

export type ComponentElementInfo = {
  key: string;
  label: string;
  text: string;
  style: string;
  spacing: string;
};

const UNSAFE_GLOBAL_TAGS = new Set([
  'a', 'aside', 'button', 'div', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'img', 'input', 'label', 'li', 'main', 'ol', 'p', 'path', 'section',
  'span', 'strong', 'svg', 'textarea', 'ul',
]);

const TEXT_ONLY_TAGS = new Set([
  'a',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'label',
  'p',
  'span',
  'strong',
]);

const TEXT_SEMANTIC_CLASS_RE = /(^|[-_])(caption|copy|desc|description|eyebrow|heading|label|subtitle|text|title)([-_]|$)/i;
const STRUCTURAL_CONTAINER_CLASS_RE = /(^|[-_])(area|block|card|container|content|group|grid|item|layout|list|panel|row|section|shell|stack|zone)([-_]|$)/i;
const PAGE_SHELL_CLASS_RE = /(^|[-_])(app|page|root|screen|shell|workspace)([-_]|$)/i;

const TEXT_GROUP_EXCLUDED_SELECTOR = [
  'button',
  'input',
  'textarea',
  'select',
  'img',
  'svg',
  'video',
  'canvas',
  '[role="button"]',
  '[contenteditable="true"]',
].join(',');
const TEXT_GROUP_MAX_CHILDREN = 4;
const STRUCTURAL_CONTAINER_TAGS = new Set([
  'article',
  'aside',
  'div',
  'form',
  'li',
  'main',
  'nav',
  'ol',
  'section',
  'ul',
]);

export function hasTextSemanticClass(el: Element): boolean {
  return getClasses(el).some(className =>
    !isStateClass(className)
    && !/^lucide(-|$)/.test(className)
    && TEXT_SEMANTIC_CLASS_RE.test(className),
  );
}

export function hasStructuralContainerClass(el: Element): boolean {
  return getClasses(el).some(className =>
    !isStateClass(className)
    && STRUCTURAL_CONTAINER_CLASS_RE.test(className),
  );
}

export function isTextOnlyTargetElement(el: Element): boolean {
  if (getInspectorComponentMeta(el)) return false;

  const tag = el.tagName.toLowerCase();
  if (TEXT_ONLY_TAGS.has(tag)) return true;
  if (el.matches(TEXT_GROUP_EXCLUDED_SELECTOR)) return false;
  if (hasStructuralContainerClass(el)) return false;
  if (hasTextSemanticClass(el)) return true;

  const children = Array.from(el.children);
  if (!children.length || children.length > TEXT_GROUP_MAX_CHILDREN) return false;
  if (STRUCTURAL_CONTAINER_TAGS.has(tag) && children.length > 1) return false;
  if (children.some(child => child.matches(TEXT_GROUP_EXCLUDED_SELECTOR))) return false;

  return children.every(child => {
    const childTag = child.tagName.toLowerCase();
    return TEXT_ONLY_TAGS.has(childTag) || hasTextSemanticClass(child);
  });
}

export function isSimpleTextGroupTargetElement(el: Element): boolean {
  if (getInspectorComponentMeta(el)) return false;
  if (el.matches(TEXT_GROUP_EXCLUDED_SELECTOR)) return false;

  const tag = el.tagName.toLowerCase();
  if (!STRUCTURAL_CONTAINER_TAGS.has(tag) && !hasStructuralContainerClass(el)) return false;

  const children = Array.from(el.children).filter(isInspectableChildElement);
  if (children.length < 2 || children.length > TEXT_GROUP_MAX_CHILDREN) return false;
  if (children.some(child => child.matches(TEXT_GROUP_EXCLUDED_SELECTOR) || getInspectorComponentMeta(child))) return false;

  return children.every(child => {
    const childTag = child.tagName.toLowerCase();
    return TEXT_ONLY_TAGS.has(childTag) || hasTextSemanticClass(child) || isTextOnlyTargetElement(child);
  });
}

export function isStructuralContainerTargetElement(el: Element): boolean {
  if (getInspectorComponentMeta(el)) return false;
  if (isTextOnlyTargetElement(el)) return false;
  if (isSimpleTextGroupTargetElement(el)) return false;

  const tag = el.tagName.toLowerCase();
  if (!STRUCTURAL_CONTAINER_TAGS.has(tag) && !hasStructuralContainerClass(el)) return false;

  return el.children.length > 0;
}

export function isNearAppRoot(el: Element): boolean {
  const parent = el.parentElement;
  if (!parent) return false;
  if (parent === document.body) return true;
  if (parent.id === 'root') return true;
  if (parent.parentElement === document.body && parent.children.length === 1) return true;
  return false;
}

export function isPageShellTargetElement(el: Element): boolean {
  if (getInspectorComponentMeta(el)) return false;
  if (isTextOnlyTargetElement(el)) return false;
  if (el === document.documentElement || el === document.body) return false;

  const tag = el.tagName.toLowerCase();
  const children = Array.from(el.children).filter(isInspectableChildElement);
  if (children.length < 2) return false;

  const rect = el.getBoundingClientRect();
  const coversPageArea = rect.width >= window.innerWidth * 0.55 && rect.height >= window.innerHeight * 0.45;
  const hasPageShellClass = getClasses(el).some(className =>
    !isStateClass(className) && PAGE_SHELL_CLASS_RE.test(className),
  );

  if (tag === 'main' && coversPageArea) return true;
  if (isNearAppRoot(el) && coversPageArea && hasPageShellClass) return true;
  return false;
}

export function isInspectableChildElement(el: Element): boolean {
  if (el.closest('.di-panel')) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = getComputedStyle(el);
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  return true;
}

export function getVisibleDirectChildCount(el: Element): number {
  return Array.from(el.children).filter(isInspectableChildElement).length;
}

export function canControlElementGap(el: Element): boolean {
  const cs = getComputedStyle(el);
  return isFlexGridDisplay(cs.display) && getVisibleDirectChildCount(el) >= 2;
}

export function classSelector(classes: string[]): string {
  const escapeClass = (value: string) => {
    try { return CSS.escape(value); } catch { return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&'); }
  };
  return classes.length ? '.' + classes.map(escapeClass).join('.') : '';
}

export function queryByClasses(el: Element, classes: string[]): Element[] {
  if (!classes.length) return [el];
  const includePanels = !!el.closest('.di-panel');
  try {
    return Array.from(document.querySelectorAll(classSelector(classes)))
      .filter(e => includePanels || !e.closest('.di-panel'));
  } catch { return [el]; }
}

export function getSameComponentEls(el: Element): Element[] {
  return queryByClasses(el, getComponentClasses(el));
}

const SEMANTIC_TAG_DISPLAY_NAMES: Record<string, string> = {
  h1: '页面标题',
  h2: '章节标题',
  h3: '小节标题',
  h4: '标题文本',
  h5: '标题文本',
  h6: '标题文本',
  p: '正文文本',
  span: '文本',
  strong: '强调文本',
  em: '强调文本',
  a: '链接文本',
  label: '表单标签',
  img: '图片',
  section: '页面区块',
  main: '页面主体',
  aside: '侧边内容',
  div: '容器',
};

export function getElementDisplayName(el: Element, meta: InspectorComponentMeta | null = getInspectorComponentMeta(el)): string {
  if (meta) return getComponentDisplayName(meta);

  const explicitName = el.getAttribute('data-di-name')
    || el.getAttribute('data-component')
    || el.getAttribute('data-role')
    || el.getAttribute('aria-label');
  if (explicitName?.trim()) return explicitName.trim();

  const semanticClass = getClasses(el).find(className =>
    !isStateClass(className)
    && !/^lucide(-|$)/.test(className),
  );
  if (semanticClass) return semanticClass;

  const tag = el.tagName.toLowerCase();
  return SEMANTIC_TAG_DISPLAY_NAMES[tag] ?? tag;
}

export function getTargetDisplayLabel(el: Element, meta: InspectorComponentMeta | null = getInspectorComponentMeta(el)): string {
  return meta
    ? `${meta.type} / ${getComponentDisplayName(meta)}`
    : getElementDisplayName(el, meta);
}

export function getScopeTargets(el: Element, scope: ScopeMode): Element[] {
  if (scope === 'component') return getSameComponentEls(el);
  return [el];
}

export function getClassSelectorForScope(el: Element, scope: ScopeMode): string {
  const classes = scope === 'component' ? getComponentClasses(el) : getStateClasses(el);
  return classSelector(classes) || el.tagName.toLowerCase();
}

export function getStructuralStep(el: Element): string {
  const tag = el.tagName.toLowerCase();
  const parent = el.parentElement;
  if (!parent) return tag;
  const sameTagSiblings = Array.from(parent.children).filter(child => child.tagName === el.tagName);
  if (sameTagSiblings.length <= 1) return tag;
  return `${tag}:nth-of-type(${sameTagSiblings.indexOf(el) + 1})`;
}

export function getContextualSelectorForScope(el: Element, scope: ScopeMode): string {
  let anchor = el.parentElement;
  while (anchor && !getClasses(anchor).length) anchor = anchor.parentElement;
  if (!anchor) return '';

  const anchorSelector = getClassSelectorForScope(anchor, scope);
  const path: string[] = [];
  let cursor: Element | null = el;

  while (cursor && cursor !== anchor) {
    path.unshift(getStructuralStep(cursor));
    cursor = cursor.parentElement;
  }

  return path.length ? `${anchorSelector} > ${path.join(' > ')}` : anchorSelector;
}

export function getSelectorForScope(el: Element, scope: ScopeMode): string {
  const classes = scope === 'component' ? getComponentClasses(el) : getStateClasses(el);
  if (scope === 'current') return getUniqueElementSelector(el, classSelector(classes) || el.tagName.toLowerCase());
  if (classes.length) return classSelector(classes);
  const tag = el.tagName.toLowerCase();
  if (!UNSAFE_GLOBAL_TAGS.has(tag)) return tag;
  const contextualSelector = getContextualSelectorForScope(el, scope);
  return contextualSelector || tag;
}

export function isInsidePanel(el: Element): boolean {
  return el.closest('.di-panel, .di-trigger, .di-label, .di-style-overlay, .di-selection-hint, .di-modal-overlay') !== null;
}

export function scanTokenMap(): Record<string, string> {
  const map: Record<string, string> = {};
  try {
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules)) {
          if (rule instanceof CSSStyleRule && rule.selectorText === ':root') {
            for (let i = 0; i < rule.style.length; i++) {
              const prop = rule.style[i];
              if (!prop.startsWith('--')) continue;
              const raw = rule.style.getPropertyValue(prop).trim();
              const hex = raw.startsWith('rgb') ? rgbToHex(raw) : raw;
              map[raw] = prop;
              if (hex !== raw) map[hex] = prop;
            }
          }
        }
      } catch { /* cross-origin */ }
    }
  } catch {}
  return map;
}

export function getTextContent(el: Element): string | null {
  const text = Array.from(el.childNodes)
    .filter(n => n.nodeType === Node.TEXT_NODE)
    .map(n => n.textContent ?? '')
    .join('')
    .trim();
  return text.length > 0 ? el.textContent?.trim() ?? null : null;
}

export function formatReadableColor(value: string): string {
  if (!value || isTransparentColor(value)) return '透明';
  return formatColorDisplay(resolveColorValue(value));
}

export function getComponentElementStyleSummary(el: Element): string {
  const cs = getComputedStyle(el);
  const parts: string[] = [];
  const text = getTextContent(el);
  const tag = el.tagName.toLowerCase();
  const borderWidth = getNumericCssValue(cs.borderTopWidth);
  const radius = cs.borderRadius.trim();
  const bg = cs.backgroundColor.trim();
  const color = cs.color.trim();

  if (text || /^(p|span|a|button|label|h1|h2|h3|h4|h5|h6|li|strong|em)$/i.test(tag)) {
    parts.push(`字 ${formatLengthControlValue(cs.fontSize)}`);
    parts.push(`重 ${cs.fontWeight}`);
    parts.push(`色 ${formatReadableColor(color)}`);
  }

  if (!isTransparentColor(bg)) {
    parts.push(`背景 ${formatReadableColor(bg)}`);
  }

  if (borderWidth > 0 && !isTransparentColor(cs.borderTopColor)) {
    parts.push(`描边 ${formatLengthControlValue(cs.borderTopWidth)} ${formatReadableColor(cs.borderTopColor)}`);
  }

  if (!isZeroLengthValue(radius)) {
    parts.push(`圆角 ${formatLengthControlValue(radius)}`);
  }

  return parts.join(' / ') || '无明显样式';
}

export function getComponentElementSpacingSummary(el: Element): string {
  const cs = getComputedStyle(el);
  const parts: string[] = [];
  const paddingSummary = getSpaceSummary('padding', getComputedPadding(el));
  const marginSummary = getSpaceSummary('margin', getComputedMargin(el));
  const gapSummary = canControlElementGap(el) ? getSpaceSummary('gap', cs.gap.trim()) : '';

  if (paddingSummary) parts.push(`内边距 ${paddingSummary}`);
  if (marginSummary) parts.push(`外边距 ${marginSummary}`);
  if (gapSummary) parts.push(`元素间距 ${gapSummary.replace(/^gap\s*/i, '')}`);

  return parts.join(' / ') || '无额外间距';
}
