import path from 'node:path';
import fs from 'node:fs';
import type { ComponentSpec, GenerationOptions, GenerationRequest, GenerationCheck, GenerationTargetResult } from './types';
import type { SpecObservation } from './spec';

type Target = NonNullable<GenerationRequest['targets']>[number];
type Fact = { prop: string; label: string; expected: string; kind: 'text' | 'css' | 'attribute' | 'manual'; name?: string; slot?: string; detail?: string };
type ObservedFact = Fact & { actual?: string; canonicalExpected?: string; canonicalActual?: string };
type ObservedTarget = { selector: string; count: number; icons?: number; background?: string; color?: string; allowedColors?: string[]; facts: ObservedFact[] };
export type Observation = {
  viewport: { width: number; height: number }; theme: Record<string, string>; palette: string[];
  selected: { count: number; text?: string; icons?: number; background?: string; color?: string }; screenshot: string;
  targets?: Record<string, ObservedTarget>; protectedPalette?: string[];
  elementColors?: Record<string, { values: string[]; allowed: number[] }>;
  /** Real computed styles of every spec instance, used by the component-spec check. */
  specs?: Record<string, SpecObservation>;
};
const numericProperties = new Set(['font-size', 'font-weight', 'line-height', 'letter-spacing', 'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'gap', 'row-gap', 'column-gap', 'border-width', 'border-radius']);
const colorProperties = new Set(['color', 'background-color', 'border-color']);
const textValue = (value: string) => value === '空' ? '' : value.replace(/^[“「"]([\s\S]*)[”」"]$/, '$1');
const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
function intentClauses(value: string) {
  const clauses: string[] = []; let clause = ''; let closing = ''; let parentheses = 0;
  for (const character of value) {
    if (closing) { clause += character; if (character === closing) closing = ''; continue; }
    if ('“「"'.includes(character)) { closing = ({ '“': '”', '「': '」', '"': '"' } as Record<string, string>)[character]; clause += character; continue; }
    if (character === '(') parentheses++;
    if (character === ')') parentheses = Math.max(0, parentheses - 1);
    if (/[，；;\n]/.test(character) && !parentheses) { if (clause.trim()) clauses.push(clause.trim()); clause = ''; }
    else clause += character;
  }
  if (clause.trim()) clauses.push(clause.trim());
  return clauses;
}
function cssValue(prop: string, value: string) {
  if (value === 'empty' || value === '无') return prop.includes('color') ? 'transparent' : '0px';
  if (value === '0') return '0';
  if (prop === 'gap') return value.replace(/^gap\s+/i, '');
  if (['padding', 'margin'].includes(prop) && /[上右下左]/.test(value)) {
    const sides = new Map([...value.matchAll(/([上右下左])(-?\d+(?:\.\d+)?(?:px)?)/g)].map(match => [match[1], match[2].endsWith('px') ? match[2] : `${match[2]}px`]));
    if (sides.size && !value.replace(/([上右下左])-?\d+(?:\.\d+)?(?:px)?/g, '').replace(/[\s/]/g, '')) return ['上', '右', '下', '左'].map(side => sides.get(side) || '0px').join(' ');
  }
  return value;
}
/** Only claims that can be measured are extracted; every unparsed clause remains visible for human review. */
export function targetFacts(target: Target): Fact[] {
  return target.changes.flatMap(change => {
    const expected = clean(change.valueKey && !/^(empty|mixed:)/.test(change.valueKey) ? change.valueKey : change.val);
    const label = change.label || change.prop;
    if (change.prop === 'component-text' || change.prop === 'text' || change.prop === 'textContent') return [{ prop: change.prop, label, expected: textValue(change.val), kind: 'text' as const }];
    if (change.prop.startsWith('component-slot:')) return [{ prop: change.prop, label, expected: textValue(change.val), kind: 'text' as const, slot: change.prop.slice(15) }];
    if (numericProperties.has(change.prop) || colorProperties.has(change.prop) || ['justify-content', 'align-items', 'border-style', 'box-shadow', 'translate'].includes(change.prop)) {
      return [{ prop: change.prop, label, expected: cssValue(change.prop, expected), kind: 'css' as const, name: change.prop }];
    }
    if (['component-size', 'component-variant', 'component-status', 'component-color'].includes(change.prop)) return [{ prop: change.prop, label, expected: change.val.toLowerCase(), kind: 'attribute' as const, name: `data-${change.prop.slice(10)}` }];
    if (change.prop !== 'annotation:intent') return [{ prop: change.prop, label, expected: change.val, kind: 'manual' as const, detail: '该属性尚无可靠的自动核对方式，请确认实际效果。' }];
    return intentClauses(change.val).map((part): Fact => {
      const clause = part.trim().replace(/[。！]$/, '');
      const text = clause.match(/^(?:(?:把|将)?(?:当前|这个)?(?:按钮|标题|标签)?(?:文案|文字|文本|标题)(?:内容)?)?\s*(?:改成|改为|设置为|设为)\s*[“「"]?(.+?)[”」"]?$/);
      if (text && (/(文案|文字|文本|标题)/.test(clause.slice(0, clause.indexOf(text[1]))) || /标题|文字|段落|heading|^h[1-6]$/i.test(target.label)) && !/^(红色|蓝色|绿色|黑色|白色|紫色|#|rgba?\(|\d+(?:px)?$)/i.test(text[1])) return { prop: change.prop, label: '文案', expected: textValue(text[1]), kind: 'text' };
      const number = clause.match(/^(?:把|将)?(字号|字体大小|字重|行高|字间距|宽度|高度|内边距|外边距|元素间距|间距|圆角)\s*(?:改成|改为|设置为|设为)\s*(-?\d+(?:\.\d+)?)\s*(px|像素)?$/i);
      if (number && (number[1] === '字重' || number[3])) {
        const name = ({ 字号: 'font-size', 字体大小: 'font-size', 字重: 'font-weight', 行高: 'line-height', 字间距: 'letter-spacing', 宽度: 'width', 高度: 'height', 内边距: 'padding', 外边距: 'margin', 元素间距: 'gap', 间距: 'gap', 圆角: 'border-radius' } as Record<string, string>)[number[1]];
        return { prop: change.prop, label: number[1], expected: number[2] + (name === 'font-weight' ? '' : 'px'), kind: 'css', name };
      }
      const color = clause.match(/^(?:把|将)?(?:当前|这个)?(?:按钮|标题|标签)?(?:的)?(背景色|背景颜色|文字颜色|字体颜色|边框颜色)\s*(?:改成|改为|设置为|设为)\s*(#[\da-f]{3,8}|rgba?\([^)]*\)|红色|蓝色|绿色|黑色|白色|紫色)$/i);
      if (color) return { prop: change.prop, label: color[1], expected: ({ 红色: 'red', 蓝色: 'blue', 绿色: 'green', 黑色: 'black', 白色: 'white', 紫色: 'purple' } as Record<string, string>)[color[2]] || color[2], kind: 'css', name: /背景/.test(color[1]) ? 'background-color' : /边框/.test(color[1]) ? 'border-color' : 'color' };
      return { prop: change.prop, label: '设计要求', expected: clause, kind: 'manual', detail: '这项要求需要人工确认；系统检查通过不代表视觉要求已完成。' };
    });
  });
}

export async function observePage(options: GenerationOptions, url: string, directory: string, request: GenerationRequest, signal: AbortSignal, expectedRevision?: string, specs: ComponentSpec[] = []) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  const abort = () => { void browser.close(); }; signal.addEventListener('abort', abort, { once: true });
  const observations: Observation[] = []; const errors: string[] = [];
  const targets = (request.targets || []).map(target => ({ key: target.key, selector: target.scope === 'page' ? options.target.rootSelector : target.selection?.selector || '', facts: targetFacts(target) }));
  try {
    if (signal.aborted) throw new Error('任务已取消');
    fs.mkdirSync(directory, { recursive: true });
    for (const viewport of [{ width: 1440, height: 900 }, { width: 1280, height: 800 }]) {
      const page = await browser.newPage({ viewport }); page.on('pageerror', error => errors.push(error.message.slice(0, 1000)));
      await page.goto(url, { waitUntil: 'networkidle', timeout: 20000 });
      await page.locator(options.target.rootSelector).locator('>*').first().waitFor({ state: 'visible', timeout: 10000 });
      if (expectedRevision) await page.locator(`${options.target.rootSelector}[data-di-source-revision="${expectedRevision}"], ${options.target.rootSelector} [data-di-source-revision="${expectedRevision}"]`).first().waitFor({ state: 'attached', timeout: 10000 });
      const observation = await page.evaluate(({ variables, selector, rootSelector, targets, specs }) => {
        const style = getComputedStyle(document.documentElement);
        const theme = Object.fromEntries(variables.map(name => [name, style.getPropertyValue(name).trim()]));
        const root = document.querySelector(rootSelector);
        const query = (value: string) => { try { return [...document.querySelectorAll(value)].filter(element => element === root || root?.contains(element)); } catch { return []; } };
        const matches = selector ? query(selector) : [];
        const element = matches[0]; const selectedStyle = element ? getComputedStyle(element) : null;
        const canvas = document.createElement('canvas'); canvas.width = 1; canvas.height = 1; const context = canvas.getContext('2d')!;
        const normalized = (color: string) => { context.clearRect(0, 0, 1, 1); context.fillStyle = color; context.fillRect(0, 0, 1, 1); return [...context.getImageData(0, 0, 1, 1).data].join(','); };
        const editableText = (node: Element) => {
          const pieces: string[] = [];
          const visit = (parent: Element) => { for (const child of parent.childNodes) {
            if (child.nodeType === 3) pieces.push(child.nodeValue || '');
            else if (child instanceof Element && !['svg', 'script', 'style', 'kbd'].includes(child.tagName.toLowerCase()) && child.getAttribute('aria-hidden') !== 'true' && !child.hasAttribute('hidden') && !child.hasAttribute('data-component')) visit(child);
          } }; visit(node); return pieces.join('').trim().replace(/\s+/g, ' ');
        };
        const observed: Record<string, ObservedTarget> = {};
        const exceptions = targets.map(target => ({ key: target.key, elements: query(target.selector), properties: target.facts.filter(fact => fact.kind === 'css' && ['color', 'background-color', 'border-color'].includes(fact.name || '')).map(fact => fact.name) }));
        const all = root ? [root, ...root.querySelectorAll('*')] : [];
        const colorNames = ['color', 'background-color', 'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color'];
        const allowsColor = (node: Element, property: string) => exceptions.some(exception => exception.elements.some(target => {
          if (target === node && exception.properties.includes(property.startsWith('border-') ? 'border-color' : property)) return true;
          if (!exception.properties.includes('color') || !(target === node || target.contains(node))) return false;
          // Text color can inherit. A descendant with its own different color stays protected,
          // and background colors never inherit this permission.
          const css = getComputedStyle(node);
          return css.color === getComputedStyle(target).color && (property === 'color' || property.startsWith('border-') && css.getPropertyValue(property) === css.color);
        }));
        const elementKey = (node: Element) => {
          if (node.id && all.filter(item => item.id === node.id).length === 1) return `id:${node.id}`;
          const ancestors = exceptions.flatMap(exception => exception.elements.map(element => ({ element, key: exception.key }))).filter(target => target.element === node || target.element.contains(node));
          const anchor = ancestors.find(target => !ancestors.some(other => other !== target && target.element !== other.element && target.element.contains(other.element)));
          const parts: string[] = []; let current: Element | null = node;
          while (current && current !== (anchor?.element || root)) {
            const siblings: Element[] = current.parentElement ? [...current.parentElement.children].filter(child => child.tagName === current!.tagName) : [current];
            parts.unshift(`${current.tagName}:${siblings.indexOf(current)}`); current = current.parentElement;
          }
          return `${anchor ? `target:${anchor.key}` : 'root'}/${parts.join('/')}`;
        };
        const elementColors = Object.fromEntries(all.map(node => { const css = getComputedStyle(node); return [elementKey(node), { values: colorNames.map(property => normalized(css.getPropertyValue(property))), allowed: colorNames.flatMap((property, index) => allowsColor(node, property) ? [index] : []) }]; }));
        const palette = [...new Set(Object.values(elementColors).flatMap(item => item.values))].sort();
        const protectedPalette = [...new Set(Object.values(elementColors).flatMap(item => item.values.filter((_value, index) => !item.allowed.includes(index))))].sort();
        for (const target of targets) {
          const matched = query(target.selector); const item = matched[0];
          const css = item ? getComputedStyle(item) : null;
          const allowedColors = item ? ['color', 'background-color'].filter(prop => allowsColor(item, prop)) : [];
          observed[target.key] = { selector: target.selector, count: matched.length, allowedColors, ...(item && css ? { icons: item.querySelectorAll('svg').length, background: normalized(css.backgroundColor), color: normalized(css.color) } : {}), facts: target.facts.map(fact => {
            if (!item || !css) return fact;
            if (fact.kind === 'text') {
              let textNode: Element = item;
              if (fact.slot) {
                const slots: Record<string, string> = { title: '[data-di-slot="title"], .task-title, .card-title, h1, h2, h3', description: '[data-di-slot="description"], .card-desc, .card-description, p' };
                const candidates = slots[fact.slot] ? item.querySelectorAll(slots[fact.slot]) : [];
                if (candidates.length !== 1) return { ...fact, detail: '内容插槽不唯一或不受支持，需要人工核对。' };
                textNode = candidates[0];
              }
              const actual = editableText(textNode);
              return { ...fact, actual, canonicalActual: actual, canonicalExpected: fact.expected.trim().replace(/\s+/g, ' ') };
            }
            if (fact.kind === 'attribute') {
              const actual = item.getAttribute(fact.name!);
              return actual === null ? { ...fact, detail: '宿主未提供可核对的属性声明，请确认组件效果。' } : { ...fact, actual, canonicalActual: actual.toLowerCase(), canonicalExpected: fact.expected.toLowerCase() };
            }
            if (fact.kind !== 'css' || !fact.name) return fact;
            const name = fact.name; const actual = css.getPropertyValue(name);
            let expected = fact.expected;
            // Resolve explicit token references only; labels that merely resemble a token remain manual.
            const variable = expected.match(/^var\((--[\w-]+)\)$/);
            if (variable) expected = css.getPropertyValue(variable[1]).trim();
            const validNumeric = /^(?:-?\d+(?:\.\d+)?(?:px)?)(?:\s+-?\d+(?:\.\d+)?(?:px)?){0,3}$/.test(expected);
            const color = ['color', 'background-color', 'border-color'].includes(name);
            if (!expected || !CSS.supports(name, expected) || (!color && !validNumeric && !['justify-content', 'align-items', 'border-style'].includes(name))) return { ...fact, actual, detail: '该值依赖单位、布局或设计 token 的语义，待人工确认。' };
            const expand = (value: string) => {
              const values = value.trim().split(/\s+/).map(part => /^-?\d+(?:\.\d+)?(?:px)?$/.test(part) ? String(Number.parseFloat(part)) : part);
              if (['padding', 'margin', 'border-width', 'border-radius', 'border-color', 'border-style'].includes(name)) return [values[0], values[1] || values[0], values[2] || values[0], values[3] || values[1] || values[0]].join(' ');
              if (name === 'gap') return [values[0], values[1] || values[0]].join(' ');
              return values.join(' ');
            };
            if (color) {
              const actualColors = name === 'border-color' ? ['top', 'right', 'bottom', 'left'].map(side => normalized(css.getPropertyValue(`border-${side}-color`))) : [normalized(actual)];
              if (/\b(?:inherit|initial|unset|revert|revert-layer)\b/i.test(expected) || name === 'color' && /currentcolor/i.test(expected)) return { ...fact, actual, detail: '颜色依赖继承或层叠规则，需要人工确认。' };
              const probe = document.createElement('span'); probe.style.setProperty(name, expected);
              const expectedColors = name === 'border-color' ? ['top', 'right', 'bottom', 'left'].map(side => probe.style.getPropertyValue(`border-${side}-color`)) : [expected];
              return { ...fact, actual, canonicalActual: actualColors.join('|'), canonicalExpected: expectedColors.map(value => normalized(value.toLowerCase() === 'currentcolor' ? css.color : value)).join('|') };
            }
            if (name === 'line-height' && /^\d+(?:\.\d+)?$/.test(expected)) expected = `${Number(expected) * Number.parseFloat(css.fontSize)}px`;
            return { ...fact, actual, canonicalActual: expand(actual), canonicalExpected: expand(expected) };
          }) };
        }
        // Spec slots are read from the real computed style of every instance, so margins or wrappers
        // that only look compliant in source still fail here.
        const specRoot = getComputedStyle(document.documentElement);
        const expandValue = (property: string, value: string) => {
          const parts = value.trim().split(/\s+/).map(part => /^-?\d+(?:\.\d+)?(?:px)?$/.test(part) ? String(Number.parseFloat(part)) : part);
          if (['padding', 'margin', 'border-width', 'border-radius'].includes(property)) return [parts[0], parts[1] || parts[0], parts[2] || parts[0], parts[3] || parts[1] || parts[0]].join(' ');
          if (['gap', 'row-gap', 'column-gap'].includes(property)) return [parts[0], parts[1] || parts[0]].join(' ');
          return parts.join(' ');
        };
        const selectionNode = selector ? query(selector)[0] : null;
        const specsObserved: Record<string, SpecObservation> = {};
        for (const spec of specs) {
          const instances = query(spec.selector);
          specsObserved[spec.id] = { selector: spec.selector, count: instances.length,
            containsSelection: !selector || instances.some(node => !!selectionNode && (node === selectionNode || node.contains(selectionNode))),
            instances: instances.map((node, index) => { const css = getComputedStyle(node); return { index, slots: (spec.slots || []).map(slot => {
              const actual = css.getPropertyValue(slot.property).trim();
              const expected = slot.tokens.map(token => specRoot.getPropertyValue(token).trim());
              const resolved = expected.filter(Boolean);
              const color = slot.property.includes('color');
              const ok = resolved.length > 0 && resolved.some(value => color ? normalized(value) === normalized(actual) : expandValue(slot.property, value) === expandValue(slot.property, actual));
              return { id: slot.id, label: slot.label, property: slot.property, actual, expected: resolved, ok,
                ...(resolved.length ? {} : { detail: '规范里的 token 在页面上没有取值' }) };
            }) }; }) };
        }
        return { theme, palette, protectedPalette, elementColors, specs: specsObserved, targets: observed, selected: { count: matches.length, ...(element && selectedStyle ? { text: element.textContent || '', icons: element.querySelectorAll('svg').length, background: normalized(selectedStyle.backgroundColor), color: normalized(selectedStyle.color) } : {}) } };
      }, { variables: options.themeVariables || [], selector: request.scope === 'selection' ? request.selection?.selector || '' : '', rootSelector: options.target.rootSelector, targets,
        specs: specs.map(spec => ({ id: spec.id, selector: spec.selector, slots: (spec.slots || []).map(({ id, label, property, tokens }) => ({ id, label, property, tokens })) })) });
      const screenshot = path.join(directory, `${viewport.width}x${viewport.height}.png`);
      await page.screenshot({ path: screenshot }); observations.push({ viewport, ...observation, screenshot }); await page.close();
    }
    const checks: GenerationCheck[] = [{ name: '浏览器实际渲染', required: true, status: errors.length ? 'failed' : 'passed', detail: errors.join('\n') || '两个桌面视口均已加载并保存原生截图，无 pageerror。' }];
    if (request.targets?.length) for (const target of request.targets) checks.push({ name: `对象匹配 · ${target.label}`, required: true, status: observations.every(item => item.targets?.[target.key]?.count === 1) ? 'passed' : 'failed', detail: '本次清单中的每个对象必须在页面中唯一存在。' });
    else if (request.scope === 'selection') checks.push({ name: '选区匹配', required: true, status: observations.every(item => item.selected.count === 1) ? 'passed' : 'failed', detail: '局部任务要求选区在候选与重载页面中唯一存在。' });
    return { observations, checks };
  } finally { signal.removeEventListener('abort', abort); await browser.close(); }
}

export function verifyTargets(observations: Observation[], request: GenerationRequest): GenerationTargetResult[] {
  return (request.targets || []).map(target => {
    const samples = observations.map(observation => observation.targets?.[target.key]);
    const facts = targetFacts(target);
    const located = samples.length > 0 && samples.every(sample => sample?.count === 1);
    const checks: GenerationTargetResult['checks'] = !located ? [{ prop: 'selection', label: '对象定位', expected: '唯一对象', status: 'failed', detail: '候选中的对象不存在或不唯一，未将这处改动视为完成。' }] : facts.map((fact, index) => {
      const values = samples.map(sample => sample?.facts[index]);
      const stale = values.some(value => !value || value.expected !== fact.expected || value.kind !== fact.kind || value.name !== fact.name || value.slot !== fact.slot);
      const unknown = values.some(value => value?.canonicalExpected === undefined || value?.canonicalActual === undefined);
      const status = stale ? 'failed' : unknown ? 'manual' : values.every(value => value!.canonicalActual === value!.canonicalExpected) ? 'passed' : 'failed';
      return { prop: fact.prop, label: fact.label, expected: fact.expected, actual: [...new Set(values.map(value => value?.actual).filter((value): value is string => value !== undefined))].join(' / ') || undefined, status, detail: status === 'passed' ? '已在两个桌面视口读取真实页面值核对。' : status === 'failed' ? '实际值未满足这项明确要求。' : values.find(value => value?.detail)?.detail || '需要人工确认实际效果。' };
    });
    return { key: target.key, label: target.label, selector: samples.find(sample => sample?.selector)?.selector || target.selection?.selector || '', ...(target.selection ? { selection: target.selection } : {}), status: checks.some(check => check.status === 'failed') ? 'failed' : checks.some(check => check.status === 'manual') || !checks.length ? 'manual' : 'passed', checks };
  });
}

export function compareObservations(before: Observation[], after: Observation[], request: GenerationRequest): GenerationCheck[] {
  const checks: GenerationCheck[] = [];
  if (request.keepColors) {
    const passed = after.length === before.length && after.every((item, i) => {
      const previous = before[i];
      const colors = request.targets?.length ? item.protectedPalette || item.palette : item.palette;
      const oldColors = request.targets?.length ? previous.protectedPalette || previous.palette : previous.palette;
      if (JSON.stringify(item.theme) !== JSON.stringify(previous.theme) || !colors.every(color => oldColors.includes(color))) return false;
      if (request.targets?.length && item.elementColors && previous.elementColors && !Object.entries(item.elementColors).every(([key, next]) => {
        const old = previous.elementColors![key];
        return !old || next.values.every((value, index) => next.allowed.includes(index) && old.allowed.includes(index) || value === old.values[index]);
      })) return false;
      if (request.targets?.length) return request.targets.every(target => {
        const properties = targetFacts(target).filter(fact => fact.kind === 'css').map(fact => fact.name);
        const next = item.targets?.[target.key]; const old = previous.targets?.[target.key];
        return !!next && !!old && (properties.includes('background-color') || next.allowedColors?.includes('background-color') || next.background === old.background) && (properties.includes('color') || next.allowedColors?.includes('color') || next.color === old.color);
      });
      return request.scope !== 'selection' || (item.selected.background === previous.selected.background && item.selected.color === previous.selected.color);
    });
    checks.push({ name: '保持配色', required: true, status: passed ? 'passed' : 'failed', detail: '比较登记主题变量和未授权颜色；明确指定的对象颜色由逐项结果核对，其余配色保持。' });
  }
  if (request.targets?.length) for (const target of request.targets.filter(item => item.scope === 'selection')) checks.push({ name: `保留图标 · ${target.label}`, required: true, status: after.length === before.length && after.every((item, i) => item.targets?.[target.key]?.icons === before[i]?.targets?.[target.key]?.icons) ? 'passed' : 'failed', detail: '每个局部对象保留已有图标数量。' });
  else if (request.scope === 'selection') checks.push({ name: '保留选区图标', required: true, status: after.every((item, i) => item.selected.icons === before[i]?.selected.icons) ? 'passed' : 'failed', detail: '首版局部修改保留现有图标数量。' });
  return checks;
}
