import ts from 'typescript';
import { targetFacts } from './browser';
import { hash, localEdits, publicIndex, sourceIndex } from './source';
import type { GenerationCandidate, GenerationChange, GenerationRequest, GenerationTarget, SourceBinding } from './types';

type Edit = { start: number; end: number; text: string };
type Entry = ReturnType<typeof sourceIndex>['entries'][number];
type Fact = ReturnType<typeof targetFacts>[number];
function factValues(fact: Fact) {
  if (fact.kind === 'manual') return [];
  return expandFact(fact.kind === 'css' ? fact.name! : fact.kind === 'text' ? `text:${fact.slot || ''}` : `attribute:${fact.name}`, fact.expected);
}

function overlaps(code: string, targets: GenerationTarget[]) {
  const entries = sourceIndex(code).entries;
  return targets.flatMap((a, i) => targets.slice(i + 1).filter(b => {
    if (a.scope === 'page' || b.scope === 'page') return true;
    const x = entries.find(e => e.id === a.selection?.nodeId), y = entries.find(e => e.id === b.selection?.nodeId);
    return !!x && !!y && x.start < y.end && y.start < x.end;
  }).map(b => [a.key, b.key].sort().join('\u0000')));
}

/** Previously reviewed overlaps remain reviewed; a new overlapping object still needs acknowledgement. */
export function preservesReviewedOverlaps(code: string, previous: GenerationTarget[], targets: GenerationTarget[]) {
  const reviewed = new Set(overlaps(code, previous));
  return overlaps(code, targets).every(pair => reviewed.has(pair));
}

export function validateTargets(request: GenerationRequest, code: string, bindings: SourceBinding[]) {
  const targets = request.targets;
  if (!targets) return;
  if (!Array.isArray(targets) || !targets.length || targets.length > 50) throw new Error('本次修改必须包含 1–50 处对象');
  if (!['modify', 'append'].includes(request.action)) throw new Error('多对象清单仅支持修改设计或局部补充');
  const index = publicIndex(code, bindings), keys = new Set<string>(), values = new Map<string, string>();
  for (const target of targets) {
    if (!target || typeof target.key !== 'string' || !target.key || target.key.length > 512 || keys.has(target.key)
      || typeof target.label !== 'string' || target.label.length > 300 || !['page', 'selection'].includes(target.scope)) throw new Error('修改对象标识、名称或范围无效 / 重复');
    keys.add(target.key);
    if (!Array.isArray(target.changes) || !target.changes.length || target.changes.length > 100) throw new Error(`${target.label}：修改要求为空或过多`);
    const selection = target.selection;
    if (target.scope === 'selection') {
      if (!selection || selection.revision !== index.revision) throw new Error(`${target.label}：选区属于旧版本，请重新定位`);
      if (!index.nodes.some(node => node.id === selection.nodeId && node.selector === selection.selector)
        && !index.bindings.some(node => node.nodeId === selection.nodeId && node.selector === selection.selector)) throw new Error(`${target.label}：无法唯一定位源码，请重新定位或移除`);
    }
    if (target.scope === 'page' && request.action === 'append') throw new Error('局部补充不能包含整页要求');
    for (const change of target.changes) {
      if (!change || typeof change.prop !== 'string' || !change.prop || change.prop.length > 200 || typeof change.val !== 'string' || typeof change.from !== 'string' || change.val.length > 10000 || change.from.length > 10000
        || [change.label, change.fromKey, change.valueKey].some(value => value !== undefined && (typeof value !== 'string' || value.length > 10000))
        || /^(library-|component-spec|component-new-variant|component-variant-group|token)/.test(change.prop)) throw new Error(`${target.label}：包含不支持的修改，请使用外部 AI 接力`);
      const identity = `${target.scope === 'page' ? 'page' : selection!.nodeId}:${change.prop}`;
      const value = change.valueKey ?? change.val;
      if (values.has(identity) && values.get(identity) !== value) throw new Error(`${target.label}：${change.label || change.prop} 存在不同要求，请先选定一个值`);
      values.set(identity, value);
    }
  }
  const facts = new Map<string, string>();
  const globalFacts = new Map<string, string>();
  for (const target of targets) {
    const identity = target.scope === 'page' ? 'page' : target.selection!.nodeId;
    for (const fact of targetFacts(target)) {
      if (fact.kind === 'manual') continue;
      for (const [property, expected] of factValues(fact)) {
        const key = `${identity}:${property}`;
        if (facts.has(key) && facts.get(key) !== expected) throw new Error(`${target.label}：${fact.label} 的口述与属性要求冲突，请先选定一个值`);
        facts.set(key, expected);
      }
    }
    // Global prose remains a manual visual requirement, but explicit global/local contradictions
    // can be rejected before calling a model. Do not apply a root-only measurement to “all”.
    if (target.scope === 'page') for (const change of target.changes.filter(change => change.prop === 'annotation:intent')) {
      for (const clause of change.val.split(/[，；;\n]+/)) {
        const prefix = /^(?:把|将)?(?:整页|(?:页面(?:中|上)?的?)?(?:所有|全部)(?:元素)?)(?:的)?(?=字号|字体大小|字重|行高|字间距|宽度|高度|内边距|外边距|元素间距|间距|圆角|背景色|背景颜色|文字颜色|字体颜色|边框颜色)/;
        if (!prefix.test(clause.trim())) continue;
        const global = { ...target, changes: [{ ...change, val: clause.trim().replace(prefix, '') }] };
        for (const fact of targetFacts(global).filter(fact => fact.kind === 'css')) for (const [property, expected] of factValues(fact)) {
          if (globalFacts.has(property) && globalFacts.get(property) !== expected) throw new Error(`整页：${fact.label} 存在不同要求，请先选定一个值`);
          globalFacts.set(property, expected);
        }
      }
    }
  }
  for (const target of targets.filter(target => target.scope === 'selection')) for (const fact of targetFacts(target)) {
    if (fact.kind !== 'css') continue;
    for (const [property, expected] of expandFact(fact.name!, fact.expected)) if (globalFacts.has(property) && globalFacts.get(property) !== expected) throw new Error(`${target.label}：${fact.label} 与整页要求冲突，请先选定一个值`);
  }
  if (overlaps(code, targets).length && request.reviewedOverlaps !== true) throw new Error('整页 / 父子对象的要求存在范围重叠，请先核对要求没有冲突');
}

function expandFact(property: string, expected: string): [string, string][] {
  const value = expected.trim().replace(/\s+/g, ' ').replace(/(^|\s)0(?:px|rem|em)(?=\s|$)/g, '$10');
  if (['padding', 'margin'].includes(property)) {
    const parts = value.split(' ');
    if (parts.length <= 4) { const [a, b = a, c = a, d = b] = parts; return ['top','right','bottom','left'].map((side, i) => [`${property}-${side}`, [a,b,c,d][i]]); }
  }
  return [[property, value]];
}

/** Merge a continuation's new requirements with the already accepted candidate, by stable draft key. */
export function mergeTargets(previous: GenerationTarget[], incoming: GenerationTarget[]) {
  const merged = new Map(previous.map(target => [target.key, target]));
  for (const target of incoming) {
    const old = merged.get(target.key);
    if (old && (old.scope !== target.scope || old.selection?.nodeId !== target.selection?.nodeId)) throw new Error(`${target.label}：续改对象与原对象不一致，请重新定位`);
    const incomingProperties = new Set(target.changes.map(change => change.prop));
    const replaced = new Set(targetFacts(target).flatMap(fact => factValues(fact).map(([property]) => property)));
    const remaining = (old?.changes || []).flatMap((change): GenerationChange[] => {
      if (incomingProperties.has(change.prop)) return [];
      const facts = targetFacts({ ...old!, changes: [change] });
      if (!facts.some(fact => factValues(fact).some(([property]) => replaced.has(property)))) return [change];
      const manual = facts.filter(fact => fact.kind === 'manual').map(fact => fact.expected);
      const exact = facts.flatMap(fact => factValues(fact).filter(([property]) => !replaced.has(property)).map(([property, value]) => ({
        prop: fact.kind === 'css' ? property : fact.kind === 'text' ? fact.slot ? `component-slot:${fact.slot}` : 'component-text' : fact.prop,
        from: change.from, val: value, label: fact.label,
      })));
      return [...exact, ...(manual.length ? [{ prop: 'annotation:intent', from: '', val: manual.join('；') }] : [])];
    });
    const changes = new Map(remaining.map(change => [change.prop, change]));
    for (const change of target.changes) changes.set(change.prop, change);
    merged.set(target.key, { ...target, changes: [...changes.values()] });
  }
  return [...merged.values()];
}

export function batchPlan(code: string, targets: GenerationTarget[]) {
  if (targets.some(target => target.scope === 'page')) return [];
  const entries = sourceIndex(code).entries;
  const selected = targets.map(target => ({ target, entry: entries.find(entry => entry.id === target.selection?.nodeId)! }));
  return selected.filter(({ entry }, i) => !selected.some(({ entry: other }, j) => i !== j && other.start <= entry.start && other.end >= entry.end && (other.start < entry.start || j < i)))
    .map(({ target, entry }) => ({ key: target.key, nodeId: entry.id, label: target.label,
      targetKeys: selected.filter(item => item.entry.start >= entry.start && item.entry.end <= entry.end).map(item => item.target.key) }));
}

export function materializeBatch(code: string, request: GenerationRequest, candidate: GenerationCandidate): { code: string; edits?: Edit[] } {
  if (request.targets!.some(target => target.scope === 'page')) {
    if (typeof candidate.code !== 'string' || candidate.patches) throw new Error('包含整页要求的候选必须提供一个完整页面 code');
    return { code: candidate.code };
  }
  if (candidate.code !== undefined || candidate.css !== undefined || !candidate.patches) throw new Error('多处局部修改必须返回 patches，不得扩大为整页或样式覆盖');
  const groups = batchPlan(code, request.targets!);
  if (candidate.patches.length !== groups.length || new Set(candidate.patches.map(patch => patch.key)).size !== groups.length
    || groups.some(group => !candidate.patches!.some(patch => patch.key === group.key))) throw new Error('批量候选缺少对象或包含重复 / 未请求的对象，整组不接受');
  const edits = groups.flatMap(group => {
    const patch = candidate.patches!.find(patch => patch.key === group.key)!;
    return localEdits(code, group.nodeId, { summary: candidate.summary, replacement: patch.replacement, declarations: patch.declarations }, request.action);
  }).sort((a, b) => a.start - b.start);
  for (let i = 1; i < edits.length; i++) if (edits[i].start < edits[i - 1].end) throw new Error('批量补丁发生源码重叠，不能覆盖另一处修改');
  return { code: [...edits].reverse().reduce((result, edit) => result.slice(0, edit.start) + edit.text + result.slice(edit.end), code), edits };
}

function stableAttributes(entry: Entry, source: ts.SourceFile) {
  const opening = ts.isJsxElement(entry.node) ? entry.node.openingElement : entry.node;
  return opening.attributes.properties.filter((prop): prop is ts.JsxAttribute => ts.isJsxAttribute(prop) && ['id', 'data-testid', 'data-component', 'name'].includes(prop.name.getText(source)) && !!prop.initializer && ts.isStringLiteral(prop.initializer))
    .map(prop => prop.getText(source)).join('|');
}
function children(parent: Entry, entries: Entry[]) {
  return entries.filter(entry => entry.start > parent.start && entry.end <= parent.end && !entries.some(mid => mid.start > parent.start && mid.start < entry.start && mid.end >= entry.end));
}
function nestedMatch(oldRoot: Entry, entry: Entry, newRoot: Entry, oldEntries: Entry[], newEntries: Entry[], oldSource: ts.SourceFile, newSource: ts.SourceFile): Entry | undefined {
  if (entry === oldRoot) return newRoot;
  const oldChildren = children(oldRoot, oldEntries), nextChildren = children(newRoot, newEntries);
  const ordinal = oldChildren.findIndex(child => child.start <= entry.start && child.end >= entry.end);
  if (ordinal < 0) return undefined;
  const child = oldChildren[ordinal], identity = stableAttributes(child, oldSource);
  const candidates = nextChildren.filter(item => item.component === child.component && (!identity || stableAttributes(item, newSource) === identity));
  // Sibling order is not identity: a parent patch may reorder two native nodes.
  // Keep a unique explicit identity, or a unique structural child, and fail closed otherwise.
  if (candidates.length !== 1 || oldChildren.filter(item => item.component === child.component && (!identity || stableAttributes(item, oldSource) === identity)).length !== 1) return undefined;
  return nestedMatch(child, entry, candidates[0], oldEntries, newEntries, oldSource, newSource);
}

/** Never reuse offset-derived native selectors after another target changed the source length. */
export function remapTargets(before: string, after: string, targets: GenerationTarget[], bindings: SourceBinding[], edits?: Edit[]): GenerationTarget[] {
  const old = sourceIndex(before), next = sourceIndex(after), nextPublic = publicIndex(after, bindings);
  const shift = (start: number) => (edits || []).filter(edit => edit.end <= start).reduce((sum, edit) => sum + edit.text.length - (edit.end - edit.start), 0);
  return targets.map(target => {
    if (target.scope === 'page') return { ...target };
    const selection = target.selection!;
    const entry = old.entries.find(item => item.id === selection.nodeId);
    if (!entry) throw new Error(`${target.label}：对象原始定位失效`);
    const explicit = bindings.find(binding => binding.selector === selection.selector);
    const binding = explicit && nextPublic.bindings.find(binding => binding.id === explicit.id);
    let mapped = binding?.nodeId ? next.entries.find(item => item.id === binding.nodeId) : undefined;
    if (!mapped && edits && !explicit) {
      const containing = edits.find(edit => edit.start <= entry.start && edit.end >= entry.end);
      if (!containing) mapped = next.entries.find(item => item.start === entry.start + shift(entry.start) && item.component === entry.component);
      else {
        const oldRoot = old.entries.find(item => item.start === containing.start && item.end === containing.end);
        const newRoot = next.entries.find(item => item.start === containing.start + shift(containing.start));
        if (oldRoot && newRoot && oldRoot.component === newRoot.component) mapped = nestedMatch(oldRoot, entry, newRoot, old.entries, next.entries, old.source, next.source);
      }
    }
    if (!mapped && !explicit) {
      const identity = stableAttributes(entry, old.source);
      const choices = next.entries.filter(item => item.component === entry.component && (!identity || stableAttributes(item, next.source) === identity));
      const oldChoices = old.entries.filter(item => item.component === entry.component && (!identity || stableAttributes(item, old.source) === identity));
      if (choices.length === 1 && oldChoices.length === 1) mapped = choices[0];
    }
    if (!mapped) throw new Error(`${target.label}：候选中无法唯一重新定位，整组不能应用`);
    return { ...target, selection: { ...selection, nodeId: mapped.id, revision: hash(after), selector: binding?.nodeId ? binding.selector : `[data-di-source="${mapped.id}"]` } };
  });
}
