import type { LocalDraftChange, LocalDraftEntry } from './drafts';
export type GenerationSelection = { nodeId: string; revision: string; selector: string; label: string };
export type GenerationTarget = { key: string; label: string; scope: 'page' | 'selection'; selection?: GenerationSelection; changes: LocalDraftChange[] };
export type GenerationTargetResult = {
  key: string; label: string; selector: string; selection?: GenerationSelection; status: 'passed' | 'failed' | 'manual';
  checks: { prop: string; label: string; expected: string; actual?: string; status: 'passed' | 'failed' | 'manual'; detail?: string }[];
};
export type GenerationIndex = {
  revision: string;
  nodes: { id: string; component: string; selector: string; label: string }[];
  bindings: { id: string; nodeId: string | null; selector: string; label: string; reason: string }[];
  /** Project-owned files used by many pages; writable after the impact is checked and confirmed. */
  shared?: GenerationSharedTarget[];
  /** Host-declared sources the generator cannot write; only described in the handoff. */
  external?: GenerationExternalSource[];
};
export type GenerationSharedTarget = { id: string; nodeId: string; label: string; selector: string; file: string; mode: 'config' | 'component'; affectedPages: string[] };
export type GenerationExternalSource = { selector: string; label?: string; kind: 'package' | 'repository' | 'api'; where: string };
/** Design-library component spec: the only source of what a page selection may change. */
export type GenerationComponentSpec = {
  id: string; component: string; label: string; selector: string; source?: 'project' | 'external';
  props?: { name: string; label?: string; values: string[] }[];
  slots?: { id: string; label: string; property: string; tokens: string[]; reason?: string }[];
};
export type GenerationSpecSkipped = { slot: string; reason: string };
export type GenerationCapabilities = {
  protocolVersion: 2; batch?: boolean; configured: boolean; model: string; token: string; baseRevision: string;
  target: { id: string; label: string; rootSelector: string }; systems: { id: string; label: string; revision?: string }[]; index: GenerationIndex;
  componentSpecs?: GenerationComponentSpec[];
};
export type GenerationTaskView = {
  schemaVersion: 2; id: string; createdAt: string; status: string; model: string; error?: string; previewUrl?: string;
  request: { prompt: string; scope: string; systemId: string; action: string; selection?: GenerationSelection; targets?: GenerationTarget[]; keepColors?: boolean; baseRevision?: string; reviewedOverlaps?: boolean; parentTaskId?: string }; adapter: { label: string; revision: string } | null;
  checks: { name: string; status: string; required: boolean; detail: string }[];
  appliedChecks?: GenerationTaskView['checks']; before: Record<string, string | null>; after?: Record<string, string | null>;
  attempts: { summary?: string }[]; screenshots?: Record<string, string>; candidateIndex?: GenerationIndex;
  appliedRevision?: string;
  targets?: GenerationTarget[];
  candidateTargets?: GenerationTarget[];
  targetResults?: GenerationTargetResult[];
  shared?: { id: string; label: string; file: string; mode: 'config' | 'component'; affectedPages: string[] };
  componentSpec?: GenerationComponentSpec;
  skipped?: GenerationSpecSkipped[];
};
export async function generationRequest(endpoint: string, route: string, token?: string, payload?: unknown) {
  const url = new URL(endpoint, location.href);
  if (url.origin !== location.origin || url.pathname !== '/__dev/generation') throw new Error('生成服务必须是当前项目本地开发接口');
  const response = await fetch(`${url.pathname}/${route}`, payload === undefined ? { cache: 'no-store' }
    : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dev-Inspector-Token': token || '' }, body: JSON.stringify(payload) });
  const data = await response.json(); if (!response.ok) throw new Error(data.error || '生成服务请求失败'); return data;
}
export function resolveGenerationSelection(element: Element, index: GenerationIndex, rootSelector: string): GenerationSelection | null {
  if (!element.isConnected || !element.closest(rootSelector) || element.closest('.di-panel')) return null;
  // The inspector already resolved the object under the pointer. An ancestor's
  // binding is not permission to widen a cell, row or other inner selection.
  const binding = index.bindings.find(item => element.matches(item.selector));
  if (binding) {
    if (!binding.nodeId || document.querySelectorAll(binding.selector).length !== 1) return null;
    return { nodeId: binding.nodeId, selector: binding.selector, revision: index.revision, label: binding.label };
  }
  const native = index.nodes.find(item => element.getAttribute('data-di-source') === item.id);
  if (native && element.getAttribute('data-di-source-revision') === index.revision) {
    if (document.querySelectorAll(native.selector).length !== 1 || !element.matches(native.selector)) return null;
    return { nodeId: native.id, revision: index.revision, selector: native.selector, label: native.label };
  }
  // Not in the page file: a declared shared object (layout, menu config) covers the whole declared area.
  const shared = sharedTargetFor(element, index);
  if (shared && document.querySelectorAll(shared.selector).length === 1) return { nodeId: shared.nodeId, revision: index.revision, selector: shared.selector, label: shared.label };
  return null;
}
function closestMatch<T extends { selector: string }>(element: Element, items: T[] | undefined) {
  for (const item of items || []) { try { if (element.closest(item.selector)) return item; } catch { /* invalid host selector */ } }
  return undefined;
}
export function sharedTargetFor(element: Element, index: GenerationIndex) { return closestMatch(element, index.shared); }
/** The spec that covers this element, if the host declared one. No spec means nothing may change. */
export function componentSpecFor(element: Element | null | undefined, specs: GenerationComponentSpec[] | undefined) {
  return element ? closestMatch(element, specs) : undefined;
}
export const specFixedSlots = (spec: GenerationComponentSpec) => (spec.slots || []).filter(slot => slot.tokens.length === 1);
export const specOptionalSlots = (spec: GenerationComponentSpec) => (spec.slots || []).filter(slot => slot.tokens.length > 1);
/** Placeholder examples come from what this object may actually change, never from a raw value. */
export function specPromptExample(spec: GenerationComponentSpec) {
  const prop = (spec.props || [])[0];
  if (prop) return `例如：${prop.label || prop.name}改成${prop.values[prop.values.length - 1]}`;
  const slot = specOptionalSlots(spec)[0];
  return slot ? `例如：${slot.label}换成另一个规范${slot.property.includes('color') ? '色' : '值'}` : '';
}
export function sharedTargetOf(selection: GenerationSelection | null | undefined, index: GenerationIndex | undefined) {
  return selection ? index?.shared?.find(item => item.nodeId === selection.nodeId) : undefined;
}
/** Only host declarations count; an undeclared outside source stays “cannot locate source”. */
export function externalSourceFor(element: Element, index: GenerationIndex) { return closestMatch(element, index.external); }
export const externalKindNames: Record<GenerationExternalSource['kind'], string> = { package: '依赖包', repository: '外部仓库', api: '后端接口' };
export function externalSourceText(source: GenerationExternalSource) { return `${externalKindNames[source.kind]} ${source.where}`; }

export function uniqueDraftElement(selector: string): Element | null {
  try {
    const matches = [...document.querySelectorAll(selector)].filter(element => !element.closest('.di-panel'));
    return matches.length === 1 ? matches[0] : null;
  } catch { return null; }
}

/** Resolve the entire basket. An invalid item is reported, never silently omitted. */
export function prepareGenerationTargets(entries: LocalDraftEntry[], capabilities: GenerationCapabilities,
  revisions: ReadonlyMap<string, string>) {
  const targets: GenerationTarget[] = [];
  const issues: { key: string; message: string }[] = [];
  const overlaps: string[] = [];
  const elements = new Map<string, Element>();
  for (const entry of entries) {
    const page = entry.key === 'page' && entry.scopeLabel === '当前整页';
    if (!['当前元素', '当前整页'].includes(entry.scopeLabel) || entry.changes.some(change => /^(library-|component-spec|component-new-variant|component-variant-group|token)/.test(change.prop))) {
      issues.push({ key: entry.key, message: `${entry.targetLabel}：此类改动请交给外部 AI，或移出本轮清单。` }); continue;
    }
    if (revisions.has(entry.key) && revisions.get(entry.key) !== capabilities.baseRevision) {
      issues.push({ key: entry.key, message: `${entry.targetLabel}：源码版本已变化，请重新定位并核对要求。` }); continue;
    }
    const element = uniqueDraftElement(page ? capabilities.target.rootSelector : entry.selector);
    const selection = element && !page ? resolveGenerationSelection(element, capabilities.index, capabilities.target.rootSelector) : null;
    if (!element || (!page && !selection)) {
      issues.push({ key: entry.key, message: `${entry.targetLabel}：无法唯一定位源码，请重新定位或移除。` }); continue;
    }
    targets.push({ key: entry.key, label: entry.targetLabel, scope: page ? 'page' : 'selection', ...(selection ? { selection } : {}), changes: entry.changes });
    elements.set(entry.key, element);
  }
  // A shared file affects other pages; it is generated, checked and confirmed on its own.
  if (targets.length > 1) for (const target of targets) if (target.selection?.nodeId.startsWith('shared:'))
    issues.push({ key: target.key, message: `${target.label}：共享对象会影响其他页面，需要单独生成，请先移除清单中的其他对象。` });
  for (let i = 0; i < targets.length; i++) for (let j = i + 1; j < targets.length; j++) {
    const a = targets[i], b = targets[j], ae = elements.get(a.key)!, be = elements.get(b.key)!;
    if (a.scope === 'page' || b.scope === 'page' || ae.contains(be) || be.contains(ae) || a.selection?.nodeId === b.selection?.nodeId) {
      overlaps.push(`${a.label} 与 ${b.label} 的修改范围重叠，请核对两处要求。`);
      if (a.selection && b.selection && a.selection.nodeId === b.selection.nodeId) {
        for (const ac of a.changes) {
          const bc = b.changes.find(change => change.prop === ac.prop);
          if (bc && ac.prop !== 'annotation:intent' && (bc.valueKey ?? bc.val) !== (ac.valueKey ?? ac.val)) issues.push({ key: b.key, message: `${a.label} 与 ${b.label} 的 ${ac.label || ac.prop} 要求冲突，请修改或移除其中一项。` });
        }
      }
    }
  }
  return { targets, issues, overlaps };
}
