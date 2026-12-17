import fs from 'node:fs';
import postcss from 'postcss';
import { parse } from './source';
import ts from 'typescript';
import type { ComponentSpec, ComponentSpecSlot, GenerationChange, GenerationCheck, SpecSkipped } from './types';

/** The design library is the only spec source: the host points at one JSON file, the server reads it, the front end gets it back. */
export function loadComponentSpecs(file: string): ComponentSpec[] {
  const value = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
  const list = Array.isArray(value) ? value : (value as { components?: unknown })?.components;
  if (!Array.isArray(list)) throw new Error('组件规范文件必须是组件数组，或含 components 数组的对象');
  const specs = list.map((item, index) => {
    const spec = item as ComponentSpec;
    const fail = (reason: string): never => { throw new Error(`组件规范第 ${index + 1} 项${reason}`); };
    if (!spec || typeof spec !== 'object') return fail('不是对象');
    for (const key of ['id', 'component', 'label', 'selector'] as const) {
      if (typeof spec[key] !== 'string' || !spec[key].trim()) return fail(`缺少 ${key}`);
    }
    if (spec.source !== undefined && !['project', 'external'].includes(spec.source)) return fail('的 source 无效');
    if (spec.props !== undefined) {
      if (!Array.isArray(spec.props)) return fail('的 props 不是数组');
      for (const prop of spec.props) {
        if (!prop || typeof prop.name !== 'string' || !prop.name.trim() || !Array.isArray(prop.values) || !prop.values.length
          || prop.values.some(value => typeof value !== 'string' || !value.trim())) return fail(`的 props.${String(prop?.name)} 缺少可用取值`);
      }
    }
    if (spec.slots !== undefined) {
      if (!Array.isArray(spec.slots)) return fail('的 slots 不是数组');
      for (const slot of spec.slots) {
        if (!slot || typeof slot.id !== 'string' || !slot.id.trim() || typeof slot.label !== 'string' || typeof slot.property !== 'string'
          || !/^[a-z-]+$/.test(slot.property) || !Array.isArray(slot.tokens) || !slot.tokens.length
          || slot.tokens.some(token => typeof token !== 'string' || !/^--[\w-]+$/.test(token))) return fail(`的 slots.${String(slot?.id)} 无效`);
      }
    }
    return { ...spec, source: spec.source || 'project' } as ComponentSpec;
  });
  if (new Set(specs.map(spec => spec.id)).size !== specs.length) throw new Error('组件规范 id 重复');
  return specs;
}

/** Registered tokens are the ones the design library declared: every slot token plus the host theme variables. */
export function registeredTokens(specs: ComponentSpec[], themeVariables: string[] = []) {
  return [...new Set([...specs.flatMap(spec => (spec.slots || []).flatMap(slot => slot.tokens)), ...themeVariables])];
}

export const fixedSlots = (spec: ComponentSpec) => (spec.slots || []).filter(slot => slot.tokens.length === 1);
export const optionalSlots = (spec: ComponentSpec) => (spec.slots || []).filter(slot => slot.tokens.length > 1);
const slotValue = (slot: ComponentSpecSlot) => slot.tokens.length === 1 ? `var(${slot.tokens[0]})` : slot.tokens.map(token => `var(${token})`).join(' / ');

/** What this selection may change, in the same words the panel shows. */
export function specContext(spec: ComponentSpec) {
  const lines = [`组件规范（${spec.label}，组件 ${spec.component}）：只能使用本组件已有的 props 与下列槽位，不得写裸样式值。`];
  for (const prop of spec.props || []) lines.push(`可切换 props：${prop.name}${prop.label ? `（${prop.label}）` : ''} = ${prop.values.join(' / ')}`);
  for (const slot of optionalSlots(spec)) lines.push(`可改槽位：${slot.label}（${slot.property}）只能取 ${slotValue(slot)}`);
  for (const slot of fixedSlots(spec)) lines.push(`固定槽位（不可改）：${slot.label}（${slot.property}）规范固定为 ${slotValue(slot)}${slot.reason ? `；${slot.reason}` : ''}`);
  lines.push('规范未列出的属性一律不可改。要求改到固定槽位或未列出属性时，不要生成改动，把该项写进 skipped（{"slot":"槽位名","reason":"原因"}）；若本轮全部要求都不可改，只返回 {"summary","skipped"}，不要返回 code / replacement / patches。');
  lines.push('优先改 props；props 表达不了时才写样式，且新值只能是上面列出的 var(--token)。');
  return lines.join('\n');
}

const kebab = (name: string) => name.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);

/** Explicit panel edits that only touch fixed slots never reach the model. */
export function fixedOnlyChanges(spec: ComponentSpec, changes: GenerationChange[]): ComponentSpecSlot[] {
  const fixed = fixedSlots(spec);
  const explicit = changes.filter(change => change.prop !== 'annotation:intent');
  if (!explicit.length) return [];
  const touched = explicit.map(change => fixed.find(slot => slot.property === kebab(change.prop)));
  return touched.every((slot): slot is ComponentSpecSlot => Boolean(slot)) ? touched : [];
}

export function skippedMessage(skipped: SpecSkipped[]) {
  return `本次要求都在组件规范的固定范围内：${skipped.map(item => `${item.slot}（${item.reason}）`).join('；')}`;
}

// ─── 源码检查：新增的视觉值只能是已登记 token ───────────────────────────
const visualProperties = new Set(['color', 'background', 'background-color', 'border', 'border-color', 'border-radius', 'box-shadow',
  'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin', 'margin-top', 'margin-right', 'margin-bottom',
  'margin-left', 'gap', 'row-gap', 'column-gap', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'width', 'height',
  'min-width', 'min-height', 'max-width', 'max-height']);
/** Empty states are not tokens (see docs/design/tokens.md); they stay allowed. */
const emptyValues = new Set(['0', '0px', 'none', 'transparent', 'auto', 'normal', 'inherit', 'currentColor', 'currentcolor']);

function literalStyleValues(code: string) {
  const source = parse(code); const values: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(source) === 'style' && node.initializer
      && ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isObjectLiteralExpression(node.initializer.expression)) {
      for (const property of node.initializer.expression.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const name = kebab(property.name.getText(source).replace(/['"]/g, ''));
        if (!visualProperties.has(name)) continue;
        const value = property.initializer;
        // Only literals can be judged here; expressions are covered by the runtime slot check.
        if (ts.isStringLiteral(value) || ts.isNumericLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) values.push(`${name}:${value.text}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source); return values;
}

function literalCssValues(css: string) {
  const values: string[] = [];
  postcss.parse(css).walkDecls(decl => { if (visualProperties.has(decl.prop)) values.push(`${decl.prop}:${decl.value.trim()}`); });
  return values;
}

/** Multiset difference: only values the candidate adds are judged. */
function added(before: string[], after: string[]) {
  const remaining = [...before];
  return after.filter(value => { const index = remaining.indexOf(value); if (index < 0) return true; remaining.splice(index, 1); return false; });
}

function rawValueReason(value: string, tokens: string[]) {
  if (emptyValues.has(value.trim())) return '';
  const references = [...value.matchAll(/var\((--[\w-]+)\)/g)].map(match => match[1]);
  const rest = value.replace(/var\(--[\w-]+\)/g, '').trim();
  if (!references.length) return '不是 token 引用';
  if (rest && !emptyValues.has(rest)) return '混入了原始值';
  const unknown = references.filter(name => !tokens.includes(name));
  return unknown.length ? `使用了未登记的 token ${unknown.join('、')}` : '';
}

/** Required check: a spec task may only add registered token references, never raw visual values. */
export function specValueCheck(before: { code: string; css?: string | null }, after: { code: string; css?: string | null }, tokens: string[]): GenerationCheck {
  const name = '符合组件规范 · 规范值';
  const problems: string[] = [];
  for (const value of added(literalStyleValues(before.code), literalStyleValues(after.code))) {
    const [property, ...rest] = value.split(':');
    const reason = rawValueReason(rest.join(':'), tokens);
    if (reason) problems.push(`调用处样式 ${property}: ${rest.join(':')} —— ${reason}`);
  }
  if (after.css != null && after.css !== (before.css ?? null)) {
    for (const value of added(literalCssValues(before.css || ''), literalCssValues(after.css))) {
      const [property, ...rest] = value.split(':');
      const reason = rawValueReason(rest.join(':'), tokens);
      if (reason) problems.push(`页面样式 ${property}: ${rest.join(':')} —— ${reason}`);
    }
  }
  return { name, required: true, status: problems.length ? 'failed' : 'passed',
    detail: problems.length ? problems.join('\n') : '候选新增的视觉值都是设计库已登记的 token 引用或空值状态。' };
}

// ─── 运行时检查：每个实例的计算样式必须落在规范允许值内 ────────────────────
export type SpecSlotObservation = { id: string; label: string; property: string; actual: string; expected: string[]; ok: boolean; detail?: string };
export type SpecObservation = { selector: string; count: number; containsSelection: boolean; instances: { index: number; slots: SpecSlotObservation[] }[] };

export function specSlotChecks(observations: { specs?: Record<string, SpecObservation> }[], spec: ComponentSpec): GenerationCheck[] {
  const samples = observations.map(item => item.specs?.[spec.id]).filter((item): item is SpecObservation => Boolean(item));
  const located = samples.length > 0 && samples.every(item => item.count > 0 && item.containsSelection);
  const failures = samples.flatMap(item => item.instances.flatMap(instance => instance.slots.filter(slot => !slot.ok)
    .map(slot => `第 ${instance.index + 1} 个实例 · ${slot.label}（${slot.property}）实际 ${slot.actual || '空'}；规范允许 ${slot.expected.join(' / ') || '未解析'}${slot.detail ? `；${slot.detail}` : ''}`)));
  const status = !located || failures.length ? 'failed' : 'passed';
  return [{ name: `符合组件规范 · ${spec.label}槽位`, required: true, status,
    detail: !located ? '候选页面里找不到该组件规范的实例，或选区不在实例之内。'
      : failures.length ? [...new Set(failures)].join('\n')
      : `已在两个桌面视口读取 ${samples[0].count} 个实例的真实计算样式，全部落在规范允许值内。` }];
}
