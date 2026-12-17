import { useState, useEffect, useRef, useCallback } from 'react';
import { ChevronRight, X } from 'lucide-react';
import './dev-inspector.css';
import { useDevInspectorConfig } from './DevInspectorProvider';
import { getSelectionLevels, getSelectionName, getSelectionPath, resolveSelectionTarget } from './selection-interaction';
import { SelectionOverlay } from './SelectionOverlay';
import type { SelectionChipModel } from './SelectionChip';
import { resolveGenerationSelection, externalSourceFor, externalSourceText, sharedTargetOf, componentSpecFor, specFixedSlots } from './generation-client';
import type { GenerationCapabilities } from './generation-client';
import { DesignTaskWorkbench } from './DesignTaskWorkbench';
import { GenerationWorkbench } from './GenerationWorkbench';
import { buildAiDraftBasketPrompt as formatAiDraftBasketPrompt } from './ai-task';
import { mergeDraftChanges } from './drafts';
import type { DraftTargetInfo, LocalDraftEntry } from './drafts';
import {
  getSelectorForScope,
  getTargetDisplayLabel,
  isInsidePanel,
  scanTokenMap,
} from './dom-target';
import { calcSelectionLabelPos, isTextEntryTarget } from './style-values';
import type { ScopeMode } from './style-values';
import { InspectorPanel } from './InspectorPanel';
import type { InspectorDraftController } from './InspectorPanel';

export { InspectorPanel } from './InspectorPanel';
export type { InspectorDraftController, SharedInspectorDrafts } from './InspectorPanel';

const EDIT_SHORTCUT_LABEL = 'Mac Option+I / Windows Alt+I';
const EXIT_SHORTCUT_LABEL = 'Esc / Mac Option+I / Windows Alt+I';

// Clearing the selection can unmount and remount the prompt across two renders;
// retry across frames so focus lands on the live input instead of a stale node.
const focusDesignPrompt = () => {
  let attempts = 0;
  const tryFocus = () => {
    const input = document.querySelector<HTMLTextAreaElement>('.di-design-prompt');
    if (input) input.focus({ preventScroll: true });
    else if (attempts++ < 10) requestAnimationFrame(tryFocus);
  };
  requestAnimationFrame(tryFocus);
};

// ─── 主组件：管理 active + panels 数组 ───────────────────────────
export default function DevInspector() {
  const { componentMappings, designTaskEndpoint, generationEndpoint, designGuidance } = useDevInspectorConfig();
  const [active, setActive] = useState(Boolean(generationEndpoint));
  const [browsing, setBrowsing] = useState(false);
  const picking = active && !browsing;
  const [tokenMap, setTokenMap] = useState<Record<string, string>>({});
  const [panels, setPanels] = useState<{ id: string; el: Element }[]>([]);
  const [viewportTick, setViewportTick] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, LocalDraftEntry>>({});
  const [generationBusy, setGenerationBusy] = useState(false);
  const sessionDraftsRef = useRef(drafts);
  sessionDraftsRef.current = drafts;
  const [editorTarget, setEditorTarget] = useState<Element>();
  const [adjusting, setAdjusting] = useState(false);
  const [manualHistoryRequest, setManualHistoryRequest] = useState(0);
  const [reviewRequest, setReviewRequest] = useState(0);
  const [libraryRequest, setLibraryRequest] = useState(0);
  const [hoverEl, setHoverEl] = useState<Element | null>(null);
  const [previewEl, setPreviewEl] = useState<Element | null>(null);
  // Set when the user jumps from a locked object to its editable ancestor, so they can step back.
  const [liftedFrom, setLiftedFrom] = useState<{ el: Element; parent: Element } | null>(null);
  const [generationCaps, setGenerationCaps] = useState<GenerationCapabilities | null>(null);
  const handleCapabilities = useCallback((caps: GenerationCapabilities | null) => setGenerationCaps(caps), []);
  // Objects without a unique source binding can only carry recorded requirements.
  const isRecordOnly = (el: Element | null | undefined) =>
    Boolean(generationEndpoint && el && generationCaps && !resolveGenerationSelection(el, generationCaps.index, generationCaps.target.rootSelector));
  const isShared = (el: Element | null | undefined) =>
    Boolean(generationEndpoint && el && generationCaps && resolveGenerationSelection(el, generationCaps.index, generationCaps.target.rootSelector)?.nodeId.startsWith('shared:'));
  const draftController = useRef<InspectorDraftController>(null);
  const draftTargets = useRef(new WeakMap<Element, Partial<Record<ScopeMode, DraftTargetInfo>>>());
  const getSessionTarget = useCallback((el: Element, targetScope: ScopeMode): DraftTargetInfo => {
    const cached = draftTargets.current.get(el) || {};
    if (cached[targetScope]) return cached[targetScope]!;
    const selector = getSelectorForScope(el, targetScope);
    const info = {
      key: `${targetScope}:${selector}`,
      selector,
      targetLabel: generationEndpoint ? getSelectionName(el) : getTargetDisplayLabel(el),
      scopeLabel: targetScope === 'current' ? '当前元素' : '相同元素',
    };
    draftTargets.current.set(el, { ...cached, [targetScope]: info });
    return info;
  }, [generationEndpoint]);

  useEffect(() => {
    if (panels[0]?.el) setEditorTarget(panels[0].el);
    else setAdjusting(false);
  }, [panels[0]?.el]);

  const modalOpenRef = useRef(false);

  useEffect(() => {
    const touched: Array<{ element: Element; attribute: string; value: string }> = [];
    const assignIfMissing = (element: Element, attribute: string, value: string | undefined) => {
      if (!value || element.hasAttribute(attribute)) return;
      element.setAttribute(attribute, value);
      touched.push({ element, attribute, value });
    };

    const confirmedMappings = componentMappings.filter(mapping => mapping.status === 'confirmed');
    const applyMappings = (root: ParentNode) => {
      confirmedMappings.forEach(mapping => {
        try {
          const matches = root instanceof Element && root.matches(mapping.selector) ? [root] : [];
          const descendants = Array.from(root.querySelectorAll(mapping.selector));
          [...matches, ...descendants].forEach(element => {
            if (isInsidePanel(element)) return;
            const explicitType = element.getAttribute('data-component');
            if (explicitType && explicitType !== mapping.type) return;
            assignIfMissing(element, 'data-component', mapping.type);
            assignIfMissing(element, 'data-di-name', mapping.label);
            assignIfMissing(element, 'data-di-variant', mapping.variant);
          });
        } catch (error) {
          console.warn(`[DevInspector] Invalid component mapping selector: ${mapping.selector}`, error);
        }
      });
    };

    applyMappings(document);
    const observer = new MutationObserver(mutations => {
      mutations.forEach(mutation => {
        if (mutation.type === 'attributes' && mutation.target instanceof Element) {
          applyMappings(mutation.target);
        }
        mutation.addedNodes.forEach(node => {
          if (node instanceof Element) applyMappings(node);
        });
      });
    });
    observer.observe(document.body, { attributes: true, childList: true, subtree: true });

    return () => {
      observer.disconnect();
      touched.forEach(({ element, attribute, value }) => {
        if (element.getAttribute(attribute) === value) element.removeAttribute(attribute);
      });
    };
  }, [componentMappings]);

  useEffect(() => { setTokenMap(scanTokenMap()); }, []);

  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (!e.defaultPrevented && e.altKey && e.code === 'KeyI' && !isTextEntryTarget(e.target)) {
        e.preventDefault();
        setActive(v => {
          if (v) setPanels([]);
          setBrowsing(false);
          return !v;
        });
      }
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && e.keyCode !== 229) {
        if (!generationEndpoint || !panels.length) setActive(false);
        setPanels([]);
      }
      // ↑ selects the parent outside text inputs; Alt+↑ also works while typing.
      if (e.key === 'ArrowUp' && (e.altKey || !isTextEntryTarget(e.target)) && !e.defaultPrevented && picking && !generationBusy && !modalOpenRef.current) {
        const current = panels[0]?.el;
        const path = current ? getSelectionLevels(current) : [];
        const parent = path[path.length - 2];
        if (parent) {
          e.preventDefault();
          setPanels(prev => prev.map((p, i) => i === 0 ? { ...p, el: parent } : p));
        }
      }
    };
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [generationEndpoint, panels, picking, generationBusy]);

  useEffect(() => {
    const onOver = (e: MouseEvent) => {
      if (!picking || generationBusy || modalOpenRef.current) return;
      const raw = e.target as Element;
      if (!raw?.classList) return;
      if (isInsidePanel(raw)) { raw.classList.remove('di-hover'); setHoverEl(null); return; }
      document.querySelectorAll('.di-hover').forEach(item => item.classList.remove('di-hover'));
      const target = resolveSelectionTarget(raw);
      if (target) target.classList.add('di-hover');
      setHoverEl(target);
    };
    const onOut = (e: MouseEvent) => {
      document.querySelectorAll('.di-hover').forEach(item => item.classList.remove('di-hover'));
      const next = e.relatedTarget as Element | null;
      if (!next || isInsidePanel(next)) setHoverEl(null);
    };
    const onClick = (e: MouseEvent) => {
      if (!picking || modalOpenRef.current) return;
      const raw = e.target as Element;
      if (!raw?.classList) return;
      if (isInsidePanel(raw)) return;
      e.preventDefault(); e.stopPropagation();
      if (generationBusy || (e.type === 'click' && e.detail > 1)) return;
      const target = resolveSelectionTarget(raw, e.type === 'dblclick');
      document.querySelectorAll('.di-hover').forEach(item => item.classList.remove('di-hover'));
      if (!target) {
        // Blank space or the page shell: return to whole-page mode instead of selecting html.
        setHoverEl(null);
        setPanels([]);
        if (generationEndpoint) focusDesignPrompt();
        return;
      }
      setPanels(prev =>
        prev[0]?.el === target ? prev : prev.length === 0
          ? [{ id: 'main', el: target }]
          : prev.map((p, i) => i === 0 ? { ...p, el: target } : p)
      );
    };
    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('mouseout', onOut, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('dblclick', onClick, true);
    return () => {
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('mouseout', onOut, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('dblclick', onClick, true);
      document.querySelectorAll('.di-hover').forEach(item => item.classList.remove('di-hover'));
      setHoverEl(null);
    };
  }, [picking, generationBusy, generationEndpoint]);

  useEffect(() => {
    if (!picking) {
      document.querySelectorAll('.di-selected,.di-hover').forEach(e => e.classList.remove('di-selected', 'di-hover'));
    }
    if (!picking || generationBusy) setHoverEl(null);
  }, [picking, generationBusy]);

  useEffect(() => {
    document.body.style.cursor = picking && !generationBusy ? 'crosshair' : '';
    return () => { document.body.style.cursor = ''; };
  }, [picking, generationBusy]);

  useEffect(() => {
    if (!picking) return undefined;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setViewportTick(tick => tick + 1));
    };
    window.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', update, true);
      window.removeEventListener('resize', update);
    };
  }, [picking, generationBusy]);

  const primaryEl = panels[0]?.el;
  const triggerTooltip = active
    ? `退出编辑（${EXIT_SHORTCUT_LABEL}）`
    : `进入编辑（${EDIT_SHORTCUT_LABEL}）`;
  const clearSelectionToPage = () => {
    setPanels([]);
    if (generationEndpoint) focusDesignPrompt();
  };
  const chipLevels = generationEndpoint && picking && primaryEl ? getSelectionLevels(primaryEl).map(el => {
    const rect = el.getBoundingClientRect();
    return { el, name: getSelectionName(el), size: `${Math.round(rect.width)}×${Math.round(rect.height)}` };
  }) : [];
  const primaryRecordOnly = isRecordOnly(primaryEl);
  const primaryShared = isShared(primaryEl);
  const primaryExternal = primaryRecordOnly && primaryEl && generationCaps ? externalSourceFor(primaryEl, generationCaps.index) : undefined;
  const sharedFile = primaryShared && primaryEl && generationCaps ? sharedTargetOf(resolveGenerationSelection(primaryEl, generationCaps.index, generationCaps.target.rootSelector), generationCaps.index) : undefined;
  const editableParent = primaryRecordOnly && !primaryExternal ? chipLevels.slice(0, -1).reverse().find(level => !isRecordOnly(level.el)) : undefined;
  const repeatCount = primaryEl && editableParent ? repeatedSiblingCount(primaryEl, editableParent.el) : 0;
  const lock: SelectionChipModel['lock'] = !primaryRecordOnly ? undefined
    : primaryExternal ? { reason: 'external', text: `这块来自${externalSourceText(primaryExternal)}，这里改不了` }
    : !editableParent ? { reason: 'missing', text: '这块不能单独改' }
    : repeatCount > 1 ? { reason: 'repeated', text: `这 ${repeatCount} 个块用的是同一份模板，只能一起改`, action: `一起改这 ${repeatCount} 个` }
    : { reason: 'missing', text: '这块不能单独改，可以改它所在的区域', action: '改所在区域' };
  const selectChipLevel = (el: Element) => { setPreviewEl(null); setLiftedFrom(null); setPanels([{ id: 'main', el }]); };
  const origin = liftedFrom && liftedFrom.parent === primaryEl && liftedFrom.el.isConnected ? liftedFrom.el : undefined;
  const primarySpec = generationEndpoint && primaryEl ? componentSpecFor(primaryEl, generationCaps?.componentSpecs) : undefined;
  const selectionChip: SelectionChipModel | undefined = generationEndpoint && picking && primaryEl ? {
    name: getSelectionName(primaryEl),
    recordOnly: primaryRecordOnly,
    shared: primaryShared,
    note: lock ? lock.text
      : sharedFile ? `共享组件，来自 ${sharedFile.file}，会影响 ${sharedFile.affectedPages.length} 个页面` : primaryShared ? '共享组件，改动会影响其他页面'
      : primarySpec ? `${primarySpec.label}规范：${specFixedSlots(primarySpec).length ? `固定 ${specFixedSlots(primarySpec).map(slot => `${slot.label} ${slot.tokens[0]}`).join('、')}` : '按设计库列出的可改项修改'}` : undefined,
    lock,
    editableParent,
    origin: origin ? { el: origin, name: getSelectionName(origin) } : undefined,
    disabled: generationBusy,
    levels: chipLevels,
    onSelect: selectChipLevel,
    onEnterParent: () => { if (!editableParent) return; selectChipLevel(editableParent.el); setLiftedFrom({ el: primaryEl, parent: editableParent.el }); },
    onClear: () => { setPreviewEl(null); setLiftedFrom(null); clearSelectionToPage(); },
    onPreview: setPreviewEl,
    onLocate: () => primaryEl.scrollIntoView({ block: 'center', behavior: 'smooth' }),
  } : undefined;

  return (
    <>
      {!generationEndpoint && (
        <button
          className={`di-trigger${active ? ' di-trigger--on' : ''}`}
          onClick={() => { setActive(v => !v); if (active) setPanels([]); }}
          title={triggerTooltip}
          aria-label={triggerTooltip}
          data-tooltip={triggerTooltip}
        >
          {active ? '退出' : '编辑'}
        </button>
      )}
      {designTaskEndpoint && (
        <DesignTaskWorkbench endpoint={designTaskEndpoint} hideTrigger={!!generationEndpoint} openRequest={manualHistoryRequest} />
      )}
      {generationEndpoint && (
        <GenerationWorkbench
          endpoint={generationEndpoint}
          selected={primaryEl}
          onCapabilitiesChange={handleCapabilities}
          editing={active}
          browsing={browsing}
          onEditingChange={value => { setActive(value); setBrowsing(false); if (!value) setPanels([]); }}
          onClearSelection={() => setPanels([])}
          onToggleBrowsing={() => { setBrowsing(value => !value); setPanels([]); setAdjusting(false); }}
          designSession={{
            drafts: Object.values(drafts),
            target: primaryEl
              ? getSessionTarget(primaryEl, 'current')
              : { key: 'page', selector: 'body', targetLabel: '当前整页', scopeLabel: '当前整页' },
            adjusting,
            reviewRequest,
            onBusyChange: busy => { setGenerationBusy(busy); if (busy) setAdjusting(false); },
            onLocate: (element, adjust) => {
              if (generationBusy) return;
              setActive(true);
              setBrowsing(false);
              setPanels([{ id: 'main', el: element }]);
              setAdjusting(adjust);
            },
            onRetarget: (key, element) => {
              if (generationBusy) return;
              const entry = sessionDraftsRef.current[key];
              if (!entry) return;
              const target = getSessionTarget(element, 'current');
              const existing = sessionDraftsRef.current[target.key];
              if (target.key !== key && existing?.changes.some(change => entry.changes.some(other => other.prop === change.prop && other.val !== change.val))) {
                throw new Error('新对象已有不同要求，请先处理冲突，原草稿已保留');
              }
              draftController.current?.remove(key);
              setDrafts(previous => {
                const next = { ...previous };
                delete next[key];
                return mergeDraftChanges(next, target, entry.changes, Date.now());
              });
              setPanels([{ id: 'main', el: element }]);
            },
            onHideAdjust: () => setAdjusting(false),
            onPrompt: (target, text) => setDrafts(previous => {
              if (generationBusy) return previous;
              const changes = (previous[target.key]?.changes || []).filter(change => change.prop !== 'annotation:intent');
              if (text.trim()) changes.push({ prop: 'annotation:intent', from: 'AI识别', val: text });
              const next = { ...previous };
              if (changes.length) next[target.key] = { ...target, changes, updatedAt: Date.now() };
              else delete next[target.key];
              return next;
            }),
            onRemove: (key, prop) => {
              if (generationBusy) return;
              if (draftController.current && key !== 'page') draftController.current.remove(key, prop);
              else setDrafts(previous => { const next = { ...previous }; delete next[key]; return next; });
            },
            onSubmitted: entries => {
              entries.forEach(entry => {
                if (sessionDraftsRef.current[entry.key] !== entry) return;
                if (draftController.current && entry.key !== 'page') draftController.current.remove(entry.key);
                else setDrafts(previous => {
                  if (previous[entry.key] !== entry) return previous;
                  const next = { ...previous };
                  delete next[entry.key];
                  return next;
                });
              });
            },
            format: entries => draftController.current?.format(entries) || formatAiDraftBasketPrompt(
              entries,
              { pageLabel: `${document.title}（${location.href}）`, designGuidance },
              { getChangeLabel: prop => prop, formatStoredChangeRecordValue: (_prop, value) => value },
            ),
            taskEndpoint: designTaskEndpoint,
            onHistory: () => { setAdjusting(false); setManualHistoryRequest(value => value + 1); },
            onOpenLibrary: () => { setAdjusting(true); setLibraryRequest(value => value + 1); },
            selection: selectionChip && {
              chip: selectionChip,
              propertiesOpen: adjusting && !generationBusy,
              onProperties: () => setAdjusting(true),
            },
          }}
        />
      )}

      {active && !primaryEl && !generationEndpoint && (
        <div className="di-selection-hint" role="status">请选择页面元素</div>
      )}

      {/* 已选中标签：AI 设计模式下由工具条里的范围芯片代替 */}
      {picking && primaryEl && !generationEndpoint && (() => {
        void viewportTick;
        const rect = primaryEl.getBoundingClientRect();
        const labelText = `已选中 ${getSelectionName(primaryEl)}`;
        const path = getSelectionPath(primaryEl);
        const ancestors = path.slice(0, -1);
        const shownAncestors = ancestors.slice(-2);
        const showPath = ancestors.length > 0;
        const labelPos = calcSelectionLabelPos(rect, generationEndpoint ? `${labelText} 属性 › ×` : `${labelText} ×`, showPath ? 22 : 0);
        return (
          <div className={`di-label di-label--${labelPos.placement} di-label--controls`} style={{ top: labelPos.top, left: labelPos.left }}>
            {showPath && (
              <nav className="di-label__path" aria-label="选区路径">
                <button type="button" className="di-label__path-item" title="返回整页" aria-label="返回整页" onClick={clearSelectionToPage}>页面</button>
                {ancestors.length > shownAncestors.length && (
                  <span className="di-label__path-segment"><ChevronRight size={10} aria-hidden="true" /><span className="di-label__path-ellipsis">…</span></span>
                )}
                {shownAncestors.map((el, index) => (
                  <span key={index} className="di-label__path-segment">
                    <ChevronRight size={10} aria-hidden="true" />
                    <button type="button" className="di-label__path-item" title={getSelectionName(el)} onClick={() => setPanels([{ id: 'main', el }])}>{getSelectionName(el)}</button>
                  </span>
                ))}
                <span className="di-label__path-segment">
                  <ChevronRight size={10} aria-hidden="true" />
                  <strong>{getSelectionName(primaryEl)}</strong>
                </span>
              </nav>
            )}
            <div className="di-label__row">
              {generationEndpoint ? (
                <button
                  type="button"
                  className="di-label--action"
                  title={`${labelText}，打开属性面板`}
                  aria-label={`${labelText}，打开属性面板`}
                  aria-expanded={adjusting && !generationBusy}
                  aria-description="双击页面上的内容可选择内部元素"
                  disabled={generationBusy}
                  onClick={() => setAdjusting(true)}
                >
                  <span className="di-label__object">{labelText}</span>
                  <span className="di-label__properties">属性 <ChevronRight size={12} aria-hidden="true" /></span>
                </button>
              ) : <span className="di-label__object">{labelText}</span>}
              <button
                type="button"
                className="di-label--action di-label__clear"
                title="清除选区，返回整页"
                aria-label="清除选区，返回整页"
                onClick={clearSelectionToPage}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })()}

      {picking && !generationBusy && (
        <SelectionOverlay hoverEl={hoverEl} hoverRecordOnly={isRecordOnly(hoverEl)} selectedRecordOnly={isRecordOnly(primaryEl)}
          selectedName={generationEndpoint && primaryEl ? getSelectionName(primaryEl) : null} previewEl={previewEl} />
      )}

      {generationEndpoint && editorTarget && (
        <InspectorPanel
          targetEl={primaryEl || editorTarget}
          tokenMap={tokenMap}
          sharedDrafts={{
            value: drafts,
            set: setDrafts,
            target: getSessionTarget,
            onReview: () => { setAdjusting(false); setReviewRequest(value => value + 1); },
          }}
          controllerRef={draftController}
          visible={!!primaryEl && adjusting && !generationBusy}
          selectionActive={picking && !!primaryEl && !generationBusy}
          libraryRequest={libraryRequest}
          onTokenMapUpdate={updates => setTokenMap(prev => ({ ...prev, ...updates }))}
          onTargetChange={el => setPanels([{ id: 'main', el }])}
          onClose={() => setAdjusting(false)}
        />
      )}
      {!generationEndpoint && panels.map((p) => (
        <InspectorPanel
          key={p.id}
          targetEl={p.el}
          tokenMap={tokenMap}
          onTokenMapUpdate={updates => setTokenMap(prev => ({ ...prev, ...updates }))}
          onTargetChange={el => setPanels(prev => prev.map(item => item.id === p.id ? { ...item, el } : item))}
          onClose={() => setPanels(prev => prev.filter(x => x.id !== p.id))}
        />
      ))}
    </>
  );
}

/** Siblings with the same tag and child tags at the first level below `boundary` that has them: a hint the object was rendered
 * from one template. Classes are ignored because state classes (active, the inspector's own markers) differ between items. */
function repeatedSiblingCount(el: Element, boundary: Element) {
  const shape = (node: Element) => `${node.tagName}>${Array.from(node.children, child => child.tagName).join(',')}`;
  const chain: Element[] = [];
  for (let node: Element | null = el; node && node !== boundary; node = node.parentElement) chain.unshift(node);
  for (const node of chain) {
    const signature = shape(node);
    const count = Array.from(node.parentElement?.children || []).filter(item => shape(item) === signature).length;
    if (count > 1) return count;
  }
  return 0;
}
