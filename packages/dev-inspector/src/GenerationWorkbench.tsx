import { ModelConnectionSettings } from './ModelConnectionSettings';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, Check, Ellipsis, Hand, History, LoaderCircle, MousePointer2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { SelectionChip } from './SelectionChip';
import type { SelectionChipModel } from './SelectionChip';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useDevInspectorConfig } from './DevInspectorProvider';
import { generationRequest, resolveGenerationSelection, prepareGenerationTargets, uniqueDraftElement } from './generation-client';
import { submitDesignTask } from './design-tasks';
import type { DraftTargetInfo, LocalDraftEntry } from './drafts';
import type { GenerationCapabilities, GenerationSelection, GenerationTaskView, GenerationTargetResult } from './generation-client';

export type DesignSession = {
  drafts: LocalDraftEntry[];
  target: DraftTargetInfo;
  adjusting: boolean;
  reviewRequest: number;
  onHideAdjust: () => void;
  onPrompt: (target: DraftTargetInfo, value: string) => void;
  onRemove: (key: string, prop?: string) => void;
  onSubmitted: (entries: LocalDraftEntry[]) => void;
  format: (entries: LocalDraftEntry[]) => string;
  taskEndpoint?: string;
  onHistory: () => void;
  onLocate?: (element: Element, adjust: boolean) => void;
  onRetarget?: (key: string, element: Element) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Host selection controls shown as the toolbar's scope chip. */
  selection?: { chip: SelectionChipModel; propertiesOpen: boolean; onProperties: () => void };
};

const statusNames: Record<string, string> = { generating: 'AI 生成中', checking: '系统检查中', review: '候选待应用', applying: '应用并复测中', applied: '已应用', reverted: '已撤销', cancelled: '已取消', failed: '未通过' };
const checkNames: Record<string, string> = { passed: '通过', failed: '失败', not_run: '未执行' };
const busyStatuses = ['generating', 'checking', 'applying'];
function readableError(reason: unknown) {
  const message = reason instanceof Error ? reason.message : String(reason);
  return /[\u3400-\u9fff]/.test(message) ? message : '操作未完成，请查看诊断信息';
}

export function GenerationWorkbench({ endpoint, selected, editing, browsing = false, onToggleBrowsing, onEditingChange, onClearSelection, onCapabilitiesChange, designSession }: {
  designSession?: DesignSession;
  browsing?: boolean; onToggleBrowsing?: () => void;
  endpoint: string; selected?: Element; editing: boolean; onEditingChange: (editing: boolean) => void; onClearSelection: () => void;
  onCapabilitiesChange?: (capabilities: GenerationCapabilities | null) => void;
}) {
  const { tokens } = useDevInspectorConfig();
  const [initialForm] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('di-generation-form') || '{}') as { systemId?: string; prompt?: string; action?: string; keepColors?: boolean }; }
    catch { return {}; }
  });
  const [open, setOpen] = useState(() => sessionStorage.getItem('di-generation-details-open') === '1');
  const [menu, setMenu] = useState<'more' | null>(null);
  const [offscreen, setOffscreen] = useState(false);
  const [popoverSide, setPopoverSide] = useState<'above' | 'below'>('above');
  const [detailMode, setDetailMode] = useState<'result' | 'settings'>('result');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [pagePromptOpen, setPagePromptOpen] = useState(false);
  const [submittedTask, setSubmittedTask] = useState<GenerationTaskView | null>(null);
  const [capabilities, setCapabilities] = useState<GenerationCapabilities | null>(null);
  const [tasks, setTasks] = useState<GenerationTaskView[]>([]);
  const [taskId, setTaskId] = useState(() => sessionStorage.getItem('di-generation-task') || '');
  const [systemId, setSystemId] = useState(initialForm.systemId || 'none');
  const [standalonePrompt, setStandalonePrompt] = useState(initialForm.prompt || '');
  const [action, setAction] = useState(initialForm.action || 'modify');
  const [scope, setScope] = useState('page');
  const [keepColors, setKeepColors] = useState(initialForm.keepColors ?? true);
  const [selection, setSelection] = useState<GenerationSelection | null>(null);
  const [view, setView] = useState<'current' | 'candidate'>('current');
  const [delivery, setDelivery] = useState<'external' | 'model'>('model');
  const [basketOpen, setBasketOpen] = useState(false);
  const [handoffMessage, setHandoffMessage] = useState('');
  const [reviewedSignature, setReviewedSignature] = useState('');
  const [retargetKey, setRetargetKey] = useState('');
  const [candidateTargetKey, setCandidateTargetKey] = useState('');
  const draftRevisions = useRef(new Map<string, string>());
  const [, refreshTargetValidation] = useState(0);
  const [savingTask, setSavingTask] = useState(false);
  const savingRef = useRef(false);
  const draftSession = designSession && view === 'current' ? designSession : undefined;
  const prompt = draftSession ? draftSession.drafts.find(entry => entry.key === draftSession.target.key)?.changes.find(change => change.prop === 'annotation:intent')?.val || '' : standalonePrompt;
  const setPrompt = (value: string) => draftSession ? draftSession.onPrompt(draftSession.target.key === 'page' && capabilities ? { ...draftSession.target, selector: capabilities.target.rootSelector } : draftSession.target, value) : setStandalonePrompt(value);
  const manual = !!designSession && delivery === 'external' && view === 'current';
  const draftCount = designSession?.drafts.reduce((total, entry) => total + entry.changes.length, 0) || 0;
  const standalonePageAction = draftSession?.drafts.length === 1 && draftSession.drafts[0].key === 'page' && action !== 'modify';
  const batchActive = !!capabilities?.batch && !!draftSession && draftCount > 0 && !standalonePageAction;
  const automaticDraftConflict = !batchActive && !!draftCount && (!draftSession || draftSession.drafts.some(entry => entry.key !== draftSession.target.key || !['当前元素', '当前整页'].includes(entry.scopeLabel) || entry.changes.some(change => /^(library-|component-spec|component-new-variant|component-variant-group|token)/.test(change.prop))));

  const [selectPreview, setSelectPreview] = useState(false);
  const [error, setError] = useState(''); const [working, setWorking] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const iframe = useRef<HTMLIFrameElement>(null); const latestElement = useRef<Element | undefined>(undefined);
  const submitting = useRef(false);
  const toolbar = useRef<HTMLElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const openTrigger = useRef<HTMLButtonElement>(null);
  const pagePromptTrigger = useRef<HTMLButtonElement>(null);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const showPrompt = !designSession || !!selected || pagePromptOpen || view === 'candidate';
  useLayoutEffect(() => {
    const input = promptInput.current;
    if (!input) return;
    const resize = () => {
      input.style.height = '0px';
      const line = parseFloat(getComputedStyle(input).lineHeight);
      input.style.height = `${Math.min(input.scrollHeight, line * 3 + 8)}px`;
    };
    resize();
    let width = input.clientWidth;
    const observer = new ResizeObserver(() => {
      if (input.clientWidth !== width) { width = input.clientWidth; resize(); }
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [prompt, editing, showPrompt]);
  const pendingTask = submittedTask && (tasks.find(item => item.id === submittedTask.id) || submittedTask);
  const task = tasks.find(item => item.id === taskId) || (pendingTask?.id === taskId ? pendingTask : tasks[0]);
  const busyTask = tasks.find(entry => busyStatuses.includes(entry.status)) || (pendingTask && busyStatuses.includes(pendingTask.status) ? pendingTask : null);
  const busy = working || !!busyTask;
  useEffect(() => { designSession?.onBusyChange?.(busy); }, [busy]);
  const capabilitiesSignature = capabilities ? `${capabilities.index.revision}|${capabilities.baseRevision}|${capabilities.configured}` : '';
  useEffect(() => { onCapabilitiesChange?.(capabilities); }, [capabilitiesSignature]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = draftSession?.drafts || [];
  const objectCount = entries.length;
  const draftSignature = JSON.stringify(entries);
  const reviewedOverlaps = reviewedSignature === draftSignature;
  const batch = batchActive && capabilities ? prepareGenerationTargets(entries, capabilities, draftRevisions.current) : null;
  useEffect(() => {
    if (!capabilities) return;
    const keys = new Set((designSession?.drafts || []).map(entry => entry.key));
    for (const key of draftRevisions.current.keys()) if (!keys.has(key)) draftRevisions.current.delete(key);
    for (const key of keys) if (!draftRevisions.current.has(key)) draftRevisions.current.set(key, capabilities.baseRevision);
  }, [designSession?.drafts, capabilities?.baseRevision]);
  const undoTask = tasks.find(entry => entry.status === 'applied' && entry.appliedRevision === capabilities?.baseRevision);
  const canUndoTask = !busy && task?.status === 'applied' && !!task.appliedRevision && task.appliedRevision === capabilities?.baseRevision;
  const historyTasks = [...tasks].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const staleSelection = scope === 'selection' && !!selection && view === 'current' && selection.revision !== capabilities?.index.revision;
  const automaticDisabledReason = busy ? (working ? '正在处理，请稍候' : `${statusNames[busyTask!.status]}，请稍候`)
    : connectionError ? '服务连接失败，请先重试连接'
    : !capabilities ? '正在读取项目，请稍候'
    : !capabilities.configured ? '请先在模型设置中配置模型'
    : batch && batch.issues.length ? batch.issues[0].message
    : batch && batch.overlaps.length && !reviewedOverlaps ? '修改范围重叠，请打开本次修改清单核对要求'
    : batchActive && action !== 'modify' ? '多对象清单请使用修改设计；其他生成方式请先处理清单'
    : !batchActive && designSession && selected && scope !== 'selection' ? '选区已变化，请重新选择元素'
    : !batchActive && staleSelection ? '选区已过期，请重新选择元素'
    : !batchActive && scope === 'selection' && !selection ? '无法可靠定位源码，请重新选择支持的区域'
    : action === 'append' && scope !== 'selection' ? '局部补充需要先选择容器'
    : automaticDraftConflict ? '清单包含其他对象或设计库改动，请交给外部 AI，或先移除其他改动'
    : !prompt.trim() && !draftCount ? '请先描述想要的页面或修改' : '';
  const sendDisabledReason = manual ? savingTask ? '正在保存任务' : busy ? '请等待当前自动任务结束' : !draftCount ? '请先描述修改，或调整属性' : '' : automaticDisabledReason;
  const canGenerate = !sendDisabledReason;
  const canApply = !busy && task?.status === 'review' && !!task.checks.length && task.checks.every(check => !check.required || check.status === 'passed');
  const actionNames: Record<string, string> = { modify: '修改设计', append: '局部补充', generate: '从空白生成', regenerate: '整页重生成' };
  const nativeLabels: Record<string, string> = { main: '页面容器', section: '页面区块', div: '容器', span: '文字', p: '段落', button: '按钮', h1: '标题', h2: '标题', h3: '标题' };
  const hasHostSelection = designSession && selected && view === 'current';
  const scopeLabel = hasHostSelection ? designSession.target.targetLabel : scope === 'page' ? '当前整页' : staleSelection ? '选区已过期，请重新选择' : selection ? nativeLabels[selection.label] || selection.label : '暂不支持该选区';
  const contextLabel = `${action !== 'modify' ? `${actionNames[action]} · ` : ''}${scopeLabel}${view === 'candidate' && task?.status === 'review' ? ' · 基于候选' : ''}`;
  const selectionNeedsHandoff = !!hasHostSelection && !!capabilities && scope === 'selection' && !selection;
  const showScope = (!hasHostSelection && scope === 'selection') || action !== 'modify' || (view === 'candidate' && task?.status === 'review');
  const anchor = view === 'current' ? selected : undefined;
  const adjusting = designSession?.adjusting;
  useLayoutEffect(() => {
    const panel = toolbar.current;
    if (!editing || !anchor || !panel) return;
    const gap = 10;
    const propertyPanel = adjusting ? document.querySelector('[data-di-panel-role="primary"]') : null;
    let frame = 0;
    const place = () => {
      const target = anchor.getBoundingClientRect();
      const { offsetWidth: width, offsetHeight: height } = panel;
      const properties = propertyPanel?.getBoundingClientRect();
      // A block heading can span the viewport even when its visible text is narrow.
      let text = target;
      if (target.width >= width && !anchor.childElementCount && anchor.textContent?.trim()) {
        const textRange = document.createRange();
        textRange.selectNodeContents(anchor);
        text = textRange.getBoundingClientRect();
      }
      const maxLeft = window.innerWidth - width - gap;
      const maxTop = window.innerHeight - height - gap;
      const dockLeft = Math.max(gap, Math.min((window.innerWidth - width) / 2, maxLeft));
      const docks = [{ left: dockLeft, top: maxTop }, { left: dockLeft, top: gap }];
      const outOfView = target.bottom <= 0 || target.top >= window.innerHeight || target.right <= 0 || target.left >= window.innerWidth;
      setOffscreen(outOfView);
      let placed = docks[0];
      let position: { left: number; top: number } | undefined;
      if (!outOfView) {
        // Keep the whole row and neighbouring controls pickable: the input must not
        // swallow the next click on a sibling cell or button. Avoid the visible text
        // rather than the full block box, plus the name tag above the frame.
        const avoidRects: Array<{ left: number; top: number; right: number; bottom: number }> = [text, { left: target.left, top: target.top - 20, right: target.left + 120, bottom: target.top }];
        const row = anchor.closest('tr, [role="row"]');
        if (row) avoidRects.push(row.getBoundingClientRect());
        else for (const sibling of Array.from(anchor.parentElement?.children || [])) {
          if (sibling === anchor || !sibling.matches('button, a[href], input, select, textarea, [role="button"], [data-component]')) continue;
          const rect = sibling.getBoundingClientRect();
          if (rect.bottom > target.top && rect.top < target.bottom) avoidRects.push(rect);
        }
        const avoid = avoidRects.reduce((acc, rect) => ({
          left: Math.min(acc.left, rect.left), top: Math.min(acc.top, rect.top),
          right: Math.max(acc.right, rect.right), bottom: Math.max(acc.bottom, rect.bottom),
        }));
        const left = Math.max(gap, Math.min(target.left, maxLeft));
        const sideTop = Math.max(gap, Math.min(target.top, maxTop));
        const below = Math.max(target.bottom, avoid.bottom) + gap;
        const above = Math.min(target.top - 20, avoid.top) - gap - height;
        // Beside the text first (keeps the next row of controls free), then below/above.
        const positions = [{ left: avoid.right + gap, top: sideTop }, { left, top: below }, { left, top: above }, { left: avoid.left - width - gap, top: sideTop }];
        if (properties) positions.push(
          { left: properties.left - width - gap, top: below },
          { left: properties.right + gap, top: below },
          { left: properties.left - width - gap, top: above },
          { left: properties.right + gap, top: above },
          { left, top: properties.bottom + gap },
        );
        const clearOf = ({ left, top }: { left: number; top: number }, rect?: { left: number; top: number; right: number; bottom: number }) =>
          !rect || left + width <= rect.left || left >= rect.right || top + height <= rect.top || top >= rect.bottom;
        const visible = positions.filter(position => position.left >= gap && position.left <= maxLeft && position.top >= gap && position.top <= maxTop && clearOf(position, avoid));
        position = visible.find(position => clearOf(position, properties));
        // No clear spot beside the object: dock to the screen bottom (or top) instead of covering it.
        placed = position || visible[0] || docks.find(dock => clearOf(dock, avoid) && clearOf(dock, properties)) || docks[0];
      }
      panel.style.setProperty('--di-anchor-top', `${placed.top}px`);
      panel.style.setProperty('--di-anchor-left', `${placed.left}px`);
      panel.toggleAttribute('data-behind-properties', !!properties && !position && !outOfView);
      const roomAbove = placed.top - gap;
      const roomBelow = window.innerHeight - placed.top - height - gap;
      panel.dataset.popoverSide = roomBelow > roomAbove ? 'below' : 'above';
      setPopoverSide(roomBelow > roomAbove ? 'below' : 'above');
      panel.style.setProperty('--di-anchor-popover-height', `${Math.max(roomAbove, roomBelow) - gap}px`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    const observer = new ResizeObserver(schedule);
    observer.observe(panel);
    observer.observe(anchor);
    if (propertyPanel) observer.observe(propertyPanel);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      setOffscreen(false);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      delete panel.dataset.popoverSide;
      panel.removeAttribute('data-behind-properties');
    };
  }, [anchor, editing, adjusting]);
  const statusLabel = manual ? '' : connectionError ? '服务连接失败，请重试' : error || (!capabilities ? '正在读取项目…' : !capabilities.configured ? '模型待配置 · 打开设置' : staleSelection ? '页面版本已变化，请重新选择元素' : scope === 'selection' && !selection ? '该对象无法可靠定位源码，请重新选择支持的区域' : action === 'append' && scope !== 'selection' ? '局部补充需要先选择容器' : task && (busyStatuses.includes(task.status) || task.status === 'review') ? statusNames[task.status] : '');
  const validPreview = task?.previewUrl && new URL(task.previewUrl).hostname === '127.0.0.1' && new URL(task.previewUrl).origin !== location.origin;
  const typography = tokens.inspectorTypography;
  const style = { fontSize: typography.body.fontSize, lineHeight: typography.body.lineHeight,
    '--di-task-title-size': typography.sectionLabel.fontSize, '--di-task-meta-size': typography.meta.fontSize } as CSSProperties;
  function toggle(value: boolean) { setOpen(value); sessionStorage.setItem('di-generation-details-open', value ? '1' : '0'); if (value) window.dispatchEvent(new Event('dev-inspector:generation-open')); }
  function showDetails(settings = false) { designSession?.onHideAdjust(); setBasketOpen(false); setMenu(null); setHistoryOpen(false); setDetailMode(settings ? 'settings' : 'result'); toggle(true); }
  function openRecord(entry: GenerationTaskView) {
    latestElement.current = undefined; onClearSelection(); setSelection(null); setScope('page'); setView('current'); setSelectPreview(false);
    setDelivery('model'); setTaskId(entry.id); showDetails();
  }
  function historyStatus(entry: GenerationTaskView) {
    if (entry.status === 'applied') return entry.appliedRevision && entry.appliedRevision === capabilities?.baseRevision ? '当前已应用' : '曾应用';
    return entry.status === 'review' ? '候选未应用' : statusNames[entry.status] || entry.status;
  }
  function recordTargets(entry: GenerationTaskView) {
    return entry.targets || entry.targetResults || entry.request.targets || [];
  }
  function recordTime(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '时间未记录' : new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(date);
  }
  function continueCandidate() {
    if (!canApply || !task) return;
    latestElement.current = undefined; onClearSelection(); setSelection(null); setScope('page'); setView('candidate'); setSelectPreview(false);
    setSystemId(task.request.systemId); setAction('modify'); setStandalonePrompt(''); setCandidateTargetKey(''); toggle(false);
  }
  function changeAction(value: string) {
    setAction(value); setMenu(null);
    if (['generate', 'regenerate'].includes(value)) {
      latestElement.current = undefined; onClearSelection(); setScope('page'); setSelection(null);
    }
  }
  function clearSelection() {
    setCandidateTargetKey('');
    latestElement.current = undefined; onClearSelection(); setScope('page'); setSelection(null); previewSelect(false); setMenu(null);
    if (designSession) setPagePromptOpen(true);
    requestAnimationFrame(() => (promptInput.current || pagePromptTrigger.current)?.focus());
  }
  useEffect(() => {
    if (!designSession?.adjusting) return;
    setBasketOpen(false);
    setMenu(null);
    setHistoryOpen(false);
    toggle(false);
  }, [designSession?.adjusting]);
  useEffect(() => {
    if (!menu && !historyOpen) return;
    const dismiss = (event: PointerEvent) => { const target = event.target; if (!(target instanceof Element) || !toolbar.current?.contains(target)) { setMenu(null); setHistoryOpen(false); } else if (!target.closest('.di-design-more')) setMenu(null); };
    window.addEventListener('pointerdown', dismiss);
    return () => window.removeEventListener('pointerdown', dismiss);
  }, [menu, historyOpen]);
  async function load() {
    const [caps, entries] = await Promise.all([generationRequest(endpoint, 'capabilities'), generationRequest(endpoint, 'tasks')]);
    setCapabilities(caps); setTasks(entries); return caps as GenerationCapabilities;
  }
  async function retryConnection() {
    if (reconnecting) return;
    setReconnecting(true);
    try { await load(); setConnectionError(''); }
    catch (reason) { setConnectionError(String(reason)); }
    finally { setReconnecting(false); }
  }
  useEffect(() => {
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { const [caps, entries] = await Promise.all([generationRequest(endpoint, 'capabilities'), generationRequest(endpoint, 'tasks')]); if (active) { setCapabilities(caps); setTasks(entries); setConnectionError(''); } }
      catch (reason) { if (active) setConnectionError(String(reason)); }
      if (active) timer = setTimeout(refresh, 2000);
    }; void refresh(); return () => { active = false; clearTimeout(timer); };
  }, [endpoint]);
  useEffect(() => {
    if (!selected) {
      if (latestElement.current) {
        latestElement.current = undefined; setSelection(null); setScope('page'); setView('current');
        if (designSession && editing && !browsing) setPagePromptOpen(true);
      }
      return;
    }
    if ((!capabilities && !designSession) || latestElement.current === selected) return;
    if (retargetKey && capabilities) {
      const resolved = resolveGenerationSelection(selected, capabilities.index, capabilities.target.rootSelector);
      if (!resolved) { setError('该对象无法可靠定位，请选择其他对象'); return; }
      try {
        designSession?.onRetarget?.(retargetKey, selected);
        draftRevisions.current.delete(retargetKey);
        setRetargetKey(''); setError(''); setReviewedSignature('');
      } catch (reason) { setError(readableError(reason)); return; }
    }
    latestElement.current = selected; setScope('selection'); setView('current');
    if (['generate', 'regenerate'].includes(action)) setAction('modify');
    setMenu(null); setHistoryOpen(false); toggle(false);
    setSelection(capabilities ? resolveGenerationSelection(selected, capabilities.index, capabilities.target.rootSelector) : null);
    if (!basketOpen) promptInput.current?.focus({ preventScroll: true });
  }, [selected, capabilities, retargetKey, editing, browsing]);
  useEffect(() => { if (selected && capabilities && !selection && view === 'current') setSelection(resolveGenerationSelection(selected, capabilities.index, capabilities.target.rootSelector)); }, [capabilities?.index.revision, selected]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (!validPreview || event.source !== iframe.current?.contentWindow || event.origin !== new URL(task!.previewUrl!).origin || event.data?.type !== 'di-generation-selection') return;
      const selected = event.data.selection as GenerationSelection;
      if (!task?.candidateIndex || selected?.revision !== task.candidateIndex.revision) { setError('候选选区版本已变化，请重新打开预览'); return; }
      setCandidateTargetKey(task.candidateTargets?.find(target => target.selection?.nodeId === selected.nodeId)?.key || task.targetResults?.find(result => result.selection?.nodeId === selected.nodeId)?.key || '');
      setSelection(selected); setScope('selection'); setView(task.status === 'review' ? 'candidate' : 'current'); setAction('modify');
    }; window.addEventListener('message', receive); return () => window.removeEventListener('message', receive);
  }, [task?.id, task?.previewUrl, validPreview, task?.candidateIndex]);
  useEffect(() => { sessionStorage.setItem('di-generation-task', taskId); }, [taskId]);
  useEffect(() => { sessionStorage.setItem('di-generation-form', JSON.stringify({ systemId, prompt: designSession ? standalonePrompt : prompt, action, keepColors })); }, [systemId, prompt, action, keepColors]);
  useEffect(() => {
    if (task && ['failed', 'cancelled', 'applied', 'reverted'].includes(task.status)) { setView('current'); setSelection(null); setScope('page'); }
  }, [task?.id, task?.status]);
  useEffect(() => {
    if (editing && open && detailMode === 'result' && pendingTask && pendingTask.id === task?.id && !busyStatuses.includes(pendingTask.status)) {
      setSubmittedTask(null);
    }
  }, [editing, open, detailMode, pendingTask, task?.id]);
  function previewSelect(value: boolean) { setSelectPreview(value); if (validPreview) iframe.current?.contentWindow?.postMessage({ type: 'di-generation-select', enabled: value }, new URL(task!.previewUrl!).origin); }
  async function operate(operation: string, targetId = task?.id) {
    if (!capabilities || working) return; setWorking(true); setError(''); setErrorDetail('');
    try {
      const result = await generationRequest(endpoint, operation === 'connect' ? operation : `tasks/${targetId}/${operation}`, capabilities.token, {});
      if (operation === 'undo' && targetId) setTaskId(targetId);
      if (result.error) { setError(readableError(result.error)); setErrorDetail(String(result.error)); }
      if (operation === 'connect') setError('连接成功；真实生成仍需按验收用例验证。');
      // The operation itself succeeded; a failed reload is a connection problem,
      // not an operation error — keep the raw message out of the toolbar.
      try { await load(); } catch (reason) { setConnectionError(String(reason)); }
    } catch (reason) { setError(readableError(reason)); setErrorDetail(String(reason)); } finally { setWorking(false); }
  }
  async function generate() {
    if (!capabilities || !canGenerate || submitting.current) return;
    submitting.current = true;
    setWorking(true); setError(''); setErrorDetail('');
    designSession?.onHideAdjust();
    const submittedDrafts = draftSession?.drafts || [];
    try {
      const prepared = batchActive ? prepareGenerationTargets(submittedDrafts, capabilities, draftRevisions.current) : null;
      if (prepared?.issues.length) { showBasket(); throw new Error(prepared.issues.map(issue => issue.message).join('\n')); }
      if (prepared?.overlaps.length && !reviewedOverlaps) { showBasket(); throw new Error('请先核对重叠范围的要求'); }
      const previousTarget = task?.candidateTargets?.find(target => target.key === candidateTargetKey) || task?.targets?.find(target => target.key === candidateTargetKey);
      const candidateTargets = view === 'candidate' && candidateTargetKey && (scope === 'page' || selection) ? [{
        key: candidateTargetKey, label: previousTarget?.label || selection?.label || '当前整页', scope,
        ...(scope === 'selection' && selection ? { selection } : {}),
        changes: [{ prop: 'annotation:intent', from: 'AI识别', val: prompt }],
      }] : undefined;
      const created = await generationRequest(endpoint, 'tasks', capabilities.token, {
        prompt: draftSession && draftCount ? composeTask() : prompt, action, scope: prepared ? 'page' : scope, systemId, keepColors, baseRevision: capabilities.baseRevision,
        ...(!prepared && scope === 'selection' ? { selection } : {}),
        ...(prepared ? { targets: prepared.targets, reviewedOverlaps } : candidateTargets ? { targets: candidateTargets } : {}),
        ...(view === 'candidate' && task?.status === 'review' ? { parentTaskId: task.id } : {}),
      });
      if (submittedDrafts.length) designSession?.onSubmitted(submittedDrafts);
      latestElement.current = undefined; onClearSelection();
      setTaskId(created.id); setTasks(prev => [created, ...prev]);
      setSubmittedTask(created);
      setReviewedSignature('');
      collapseToolbar();
    } catch (reason) { setError(readableError(reason)); setErrorDetail(String(reason)); }
    finally { submitting.current = false; setWorking(false); }
  }
  function locateDraft(entry: LocalDraftEntry, edit: boolean) {
    const element = uniqueDraftElement(entry.key === 'page' ? capabilities?.target.rootSelector || entry.selector : entry.selector);
    if (!element) { setError(`${entry.targetLabel} 无法定位，请重新定位或移除`); return; }
    element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (entry.key === 'page') clearSelection();
    else designSession?.onLocate?.(element, false);
    if (edit) { setBasketOpen(false); requestAnimationFrame(() => promptInput.current?.focus()); }
  }
  function beginRetarget(entry: LocalDraftEntry) {
    if (entry.key === 'page' && capabilities) {
      draftRevisions.current.set(entry.key, capabilities.baseRevision); refreshTargetValidation(version => version + 1); setReviewedSignature(''); setError(''); return;
    }
    latestElement.current = undefined; onClearSelection(); setRetargetKey(entry.key); setBasketOpen(false);
  }
  function isPageResult(result: GenerationTargetResult) {
    return (task?.candidateTargets || task?.targets || task?.request.targets)?.some(target => target.key === result.key && target.scope === 'page') || false;
  }
  function canLocateResult(result: GenerationTargetResult) {
    return !!validPreview && (!!result.selection || (isPageResult(result) && !!task?.candidateIndex));
  }
  function locateCandidate(result: GenerationTargetResult, edit: boolean) {
    if (!canLocateResult(result)) { setError('候选定位不可用，请恢复候选预览后重试'); return; }
    const page = isPageResult(result);
    iframe.current?.contentWindow?.postMessage({ type: 'di-generation-locate', ...(page ? { scope: 'page', revision: task!.candidateIndex!.revision } : { selection: result.selection }), select: edit }, new URL(task!.previewUrl!).origin);
    iframe.current?.scrollIntoView({ block: 'nearest' });
    if (edit && task?.status === 'review') {
      latestElement.current = undefined; onClearSelection();
      setCandidateTargetKey(result.key); setSelection(page ? null : result.selection!); setScope(page ? 'page' : 'selection'); setView('candidate');
      setSystemId(task.request.systemId); setAction('modify'); setStandalonePrompt('');
      requestAnimationFrame(() => promptInput.current?.focus());
    }
  }
  useEffect(() => {
    if (editing) return;
    setBasketOpen(false); setMenu(null); setHistoryOpen(false); toggle(false); setSelectPreview(false);
    latestElement.current = undefined;
    setSelection(null); setScope('page'); setView('current');
    setRetargetKey(''); setCandidateTargetKey(''); setPagePromptOpen(false);
  }, [editing]);
  function composeTask() {
    if (!designSession) return prompt;
    return [designSession.format(designSession.drafts), '',
      `本轮方式：${actionNames[action]}`,
      `本轮设计系统：${capabilities?.systems.find(system => system.id === systemId)?.label || (systemId === 'none' ? '不选设计系统，沿用宿主约定' : systemId)}`,
      keepColors ? '保持配色，除非本清单明确要求修改颜色。' : '允许按本清单调整配色。',
      '属性数值是明确修改要求。口述与属性冲突时先确认，不要默默覆盖。',
      '只修改清单对应的宿主源码；设计来源只读。先验证定位，无法唯一定位时询问，不得扩大范围。',
      '当前页面可能包含临时预览，提交任务不等于已经修改源码。执行后须回传检查与差异，供人工验收。',
    ].join('\n');
  }
  function showBasket() { designSession?.onHideAdjust(); setBasketOpen(true); setHandoffMessage(''); setHistoryOpen(false); setMenu(null); toggle(false); }
  useEffect(() => { if (designSession?.reviewRequest) showBasket(); }, [designSession?.reviewRequest]);
  async function handoff(save: boolean) {
    if (!designSession || !draftCount || savingRef.current) return;
    savingRef.current = true; setSavingTask(true); setHandoffMessage('');
    const text = composeTask();
    try {
      if (save && designSession.taskEndpoint) {
        await submitDesignTask(designSession.taskEndpoint, text, designSession.drafts);
        setBasketOpen(false);
      } else {
        await navigator.clipboard.writeText(text);
        setHandoffMessage('任务已复制，请粘贴给你的 AI 编程工具；尚未执行。');
      }
    } catch { setHandoffMessage(save ? '保存失败，修改清单仍在；可以复制任务交给 AI。' : '复制未完成，请展开任务文字手动复制。'); }
    finally { savingRef.current = false; setSavingTask(false); }
  }
  function collapseToolbar() {
    onEditingChange(false);
    requestAnimationFrame(() => openTrigger.current?.focus({ preventScroll: true }));
  }
  function openToolbar() {
    onEditingChange(true);
    if (pendingTask) {
      openRecord(pendingTask);
    } else {
      requestAnimationFrame(() => (promptInput.current || pagePromptTrigger.current)?.focus({ preventScroll: true }));
    }
  }
  function submitPrompt() {
    if (!canGenerate) {
      if (!busy) setError(sendDisabledReason);
      return;
    }
    if (manual) showBasket();
    else void generate();
  }
  function handlePromptKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    if (!event.repeat) submitPrompt();
  }
  function handleToolbarEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    event.stopPropagation();
    if (menu || historyOpen) {
      setMenu(null);
      setHistoryOpen(false);
      menuTrigger.current?.focus();
    } else if (selected || scope === 'selection') {
      clearSelection();
    } else {
      collapseToolbar();
    }
  }
  const ballStatus = pendingTask && (busyStatuses.includes(pendingTask.status) ? '生成中' : pendingTask.status === 'review' ? '候选就绪' : statusNames[pendingTask.status]);
  return <>
    {!editing && <button ref={openTrigger} type="button" className="di-trigger di-trigger--design"
      aria-label="打开 AI 设计" aria-description={ballStatus || undefined} data-tooltip={ballStatus ? `${ballStatus} · 查看任务` : '打开 AI 设计'}
      onClick={openToolbar}>
      {busyTask && pendingTask ? <LoaderCircle className="di-design-send-spinner" size={16} aria-hidden="true" /> : <Sparkles size={16} aria-hidden="true" />}
      AI
      {ballStatus && !busyTask && <span className="di-design-ready" aria-hidden="true" />}
    </button>}
    {editing && <section ref={toolbar} className={`di-panel di-design-toolbar${anchor ? ' di-design-toolbar--anchored' : ''}${!showPrompt ? ' di-design-toolbar--idle' : ''}`} style={style} aria-label="悬浮设计工具条"
      onKeyDown={handleToolbarEscape}>
      <div className="di-design-toolbar-row" role="toolbar" aria-label="页面设计工具">
        {onToggleBrowsing && <button type="button" className="di-design-icon-btn di-design-browse" aria-pressed={browsing}
          aria-label={browsing ? '返回点选编辑' : '切换到浏览'}
          title={browsing ? '返回点选编辑' : '浏览页面，暂停点选'}
          onClick={() => { setMenu(null); setHistoryOpen(false); setRetargetKey(''); setPagePromptOpen(false); previewSelect(false); onToggleBrowsing(); }}>
          {browsing ? <MousePointer2 size={16} aria-hidden="true" /> : <Hand size={16} aria-hidden="true" />}
        </button>}
        {hasHostSelection && designSession?.selection && <SelectionChip model={designSession.selection.chip} offscreen={offscreen} side={popoverSide} />}
        {showScope && <div className="di-design-scope" role="group" aria-label="修改范围">
          <span title={contextLabel} aria-live="polite">{hasHostSelection ? actionNames[action] : contextLabel}</span>
          {!hasHostSelection && scope === 'selection' && <button type="button" className="di-head-icon-btn di-design-clear-selection" title="清除选区，返回整页" aria-label="清除选区，返回整页" disabled={busy} onClick={clearSelection}><X size={13} strokeWidth={2.2} aria-hidden="true" /></button>}
        </div>}
        {showPrompt ? <div className="di-design-composer">
          <textarea ref={promptInput} rows={1} className="di-design-prompt" aria-label="描述设计修改" aria-description={`当前范围：${contextLabel}。回车发送，Shift 加回车换行。`} value={prompt} maxLength={10000} disabled={busy}
            onChange={event => { setPrompt(event.currentTarget.value); setError(''); }} onKeyDown={handlePromptKey}
            placeholder={hasHostSelection ? '描述修改…' : scope === 'selection' ? `想怎么修改${scopeLabel}？` : '描述整页想怎么修改…'} />
        </div> : null}
        {!showPrompt && <>
          <span className="di-design-idle-hint" title={browsing ? undefined : '单击选中对象，双击选择内部元素'}>{browsing ? '正在浏览页面' : '点选页面元素'}</span>
          <button ref={pagePromptTrigger} type="button" disabled={busy} onClick={() => {
            setPagePromptOpen(true);
            requestAnimationFrame(() => promptInput.current?.focus({ preventScroll: true }));
          }}>整页修改</button>
        </>}
        
        {designSession && draftCount > 0 && <button type="button" className="di-design-history" onClick={showBasket}>本次修改 · {designSession.drafts.length} 处</button>}
        {hasHostSelection && designSession?.selection && <button type="button" className="di-design-icon-btn di-design-properties"
          title="属性" aria-label={`已选中 ${designSession.selection.chip.name}，打开属性面板`} aria-expanded={designSession.selection.propertiesOpen}
          aria-description="双击页面上的内容可选择内部元素" disabled={busy} onClick={designSession.selection.onProperties}>
          <SlidersHorizontal size={16} aria-hidden="true" />
        </button>}
        <div className="di-design-more">
          <button type="button" className="di-head-icon-btn" title="更多操作" aria-label="更多操作" aria-expanded={menu === 'more'} onClick={event => { menuTrigger.current = event.currentTarget; setHistoryOpen(false); if (menu !== 'more') { designSession?.onHideAdjust(); setBasketOpen(false); toggle(false); } setMenu(menu === 'more' ? null : 'more'); }}><Ellipsis size={16} aria-hidden="true" /></button>
          {menu === 'more' && <div className="di-design-popover" role="group" aria-label="更多设计操作">
            {hasHostSelection && <button type="button" disabled={busy} onClick={clearSelection}>清除选区，返回整页</button>}
            <button type="button" onClick={() => { designSession?.onHideAdjust(); setBasketOpen(false); setMenu(null); toggle(false); setHistoryOpen(true); }}><History size={14} aria-hidden="true" />历史</button>
            {statusLabel && <div className="di-design-toolbar-note" role="status" aria-live="polite">{statusLabel}</div>}
            {connectionError && <button type="button" disabled={reconnecting} onClick={() => void retryConnection()}>{reconnecting ? '连接中…' : '重试连接'}</button>}
            <div className="di-design-menu-divider" />
            {designSession && <>
              <span className="di-design-menu-label">执行方式</span>
              <button type="button" disabled={busy || view === 'candidate'} aria-pressed={delivery === 'external'} onClick={() => { setDelivery('external'); setMenu(null); }}>交给外部 AI{delivery === 'external' && <Check size={14} />}</button>
              <button type="button" disabled={busy} aria-pressed={delivery === 'model'} onClick={() => { setDelivery('model'); setMenu(null); }}>使用模型生成候选{delivery === 'model' && <Check size={14} />}</button>
              <div className="di-design-menu-divider" />
            </>}
            <span className="di-design-menu-label">设计系统</span>
            <select aria-label="工具条设计系统" title="设计系统" value={systemId} disabled={busy} onChange={event => setSystemId(event.currentTarget.value)}>{(capabilities?.systems || [{ id: 'none', label: '不选设计系统' }]).map(system => <option key={system.id} value={system.id}>{system.label}</option>)}</select>
            <div className="di-design-menu-divider" />
            <span className="di-design-menu-label">生成方式</span>
            {Object.entries(actionNames).map(([value, label]) => <button key={value} type="button" aria-pressed={action === value} disabled={busy} onClick={() => changeAction(value)}>{label}{action === value && <Check size={14} aria-hidden="true" />}</button>)}
            <div className="di-design-menu-divider" />
            <span className="di-design-menu-label">配色</span>
            <button type="button" aria-pressed={!keepColors} disabled={busy} onClick={() => setKeepColors(!keepColors)}>允许调整配色{!keepColors && <Check size={14} aria-hidden="true" />}</button>
            <div className="di-design-menu-divider" />
            <button type="button" disabled={busy || !undoTask} onClick={() => { setMenu(null); void operate('undo', undoTask?.id); }}>撤销本次应用</button>
            <button type="button" onClick={() => showDetails(true)}>模型设置</button>
            <button type="button" onClick={collapseToolbar}>收起工具条</button>
          </div>}
        </div>
        {showPrompt && <button type="button" className="di-design-send" title={sendDisabledReason || (manual ? '整理修改，交给 AI' : batchActive ? `生成这 ${objectCount} 处修改` : '回车发送')}
            aria-label={manual ? '整理修改，交给 AI' : '生成候选'} aria-description={sendDisabledReason || undefined} aria-keyshortcuts="Enter"
            aria-busy={busy || savingTask} disabled={!canGenerate} onClick={submitPrompt}>
            {busy || savingTask ? <LoaderCircle className="di-design-send-spinner" size={14} aria-hidden="true" /> : <ArrowUp size={15} strokeWidth={2.4} aria-hidden="true" />}
          </button>}
      </div>
      {selectionNeedsHandoff && <p className="di-design-context di-design-selection-note" role="status">无法定位该对象的独立源码。仍可记录要求，交给外部 AI。</p>}
      {retargetKey && <p className="di-design-context" role="status">请点选要重新绑定的对象。<button type="button" onClick={() => setRetargetKey('')}>取消重新定位</button></p>}
      {batch && (batch.issues.length > 0 || batch.overlaps.length > 0 && !reviewedOverlaps) && <button type="button" className="di-design-batch-warning" onClick={showBasket}>本次清单有待处理项 · 查看</button>}
      {error && <p className="di-design-context" role="alert">{error}</p>}
      {busy && <span className="di-design-context" role="status">{working ? '正在提交' : statusNames[busyTask!.status]}</span>}
      {historyOpen && <section className="di-panel di-design-history-panel" aria-label="设计历史">
        <div className="di-head"><strong>设计历史</strong><button type="button" className="di-head-icon-btn" title="关闭历史" aria-label="关闭历史" onClick={() => { setHistoryOpen(false); menuTrigger.current?.focus(); }}><X size={15} strokeWidth={2.2} aria-hidden="true" /></button></div>
        {designSession?.taskEndpoint && <button type="button" className="di-design-external-history" onClick={() => { setHistoryOpen(false); designSession.onHistory(); }}>外部 AI 任务与回传<span>人工接力记录 · 不代表系统自动检查</span></button>}
        {designSession && <p className="di-task-muted">模型候选记录</p>}
        {connectionError ? <p className="di-design-history-empty" role="alert">记录暂时无法读取，请检查本机服务连接。</p> : !capabilities ? <p className="di-design-history-empty" role="status">正在读取设计记录…</p> : !historyTasks.length ? <div className="di-design-history-empty"><strong>还没有设计记录</strong><p>生成候选后，每轮修改和结果会保存在这里。</p></div> : <ol className="di-design-history-list">
          {historyTasks.map(entry => <li key={entry.id}>
            <button type="button" className="di-design-history-entry" disabled={busy && entry.id !== task?.id} onClick={() => openRecord(entry)}>
              <span className="di-design-history-status" data-state={entry.status}><span aria-hidden="true">{entry.status === 'failed' ? '!' : '●'}</span><span>{historyStatus(entry)}</span></span>
              <strong>{recordTargets(entry).length ? `${capabilities?.target.label || '页面'} · ${recordTargets(entry).length} 处修改` : entry.request.prompt}</strong>{recordTargets(entry).length ? <span>{recordTargets(entry).map(target => target.label).join(' / ')}</span> : null}
              <span className="di-design-history-meta"><span>{entry.request.scope === 'page' ? '当前整页' : nativeLabels[entry.request.selection?.label || ''] || entry.request.selection?.label || '局部选区'} · {recordTime(entry.createdAt)}</span><span>{entry.status === 'failed' || entry.status === 'cancelled' ? '查看原因' : entry.status === 'review' ? '查看候选' : busyStatuses.includes(entry.status) ? '查看进度' : '查看对比'}</span></span>
            </button>
          </li>)}
        </ol>}
      </section>}

    </section>}
    {editing && basketOpen && designSession && <section className="di-panel di-design-basket" style={style} aria-label="本次修改清单">
      <div className="di-head"><strong>本次修改 · {designSession.drafts.length} 处</strong><button type="button" className="di-head-icon-btn" aria-label="关闭修改清单" onClick={() => setBasketOpen(false)}><X size={15} /></button></div>
      <div className="di-design-basket-body">
        <p className="di-task-muted">{manual ? '属性调整和口述已按对象整理，可复制或保存给外部 AI。' : '以下要求将一起生成一个候选页面，整组应用和撤销。'}</p>
        {!draftCount && <p>还没有修改。选中对象后描述要求，或打开“调整”。</p>}
        {designSession.drafts.map(entry => <div className="di-design-draft" key={entry.key}>
          <strong>{entry.targetLabel} · {entry.scopeLabel}</strong>
          <div className="di-task-actions">
            <button type="button" aria-label={`定位 ${entry.targetLabel}`} disabled={busy} onClick={() => locateDraft(entry, false)}>定位</button>
            <button type="button" aria-label={`修改要求 ${entry.targetLabel}`} disabled={busy} onClick={() => locateDraft(entry, true)}>修改要求</button>
            <button type="button" aria-label={`移除对象 ${entry.targetLabel}`} disabled={busy || savingTask} onClick={() => designSession.onRemove(entry.key)}>移除</button>
          </div>
          {batch?.issues.filter(issue => issue.key === entry.key).map((issue, index) => <p role="alert" key={index}>{issue.message}</p>)}
          {batch?.issues.some(issue => issue.key === entry.key) && <button type="button" aria-label={`重新定位 ${entry.targetLabel}`} disabled={busy} onClick={() => beginRetarget(entry)}>重新定位</button>}
          <ul>{entry.changes.map(change => <li key={change.prop}><span>{change.prop === 'annotation:intent' ? change.val : `${change.label || change.prop}：${change.from} → ${change.val}`}</span><button type="button" aria-label={`移除 ${entry.targetLabel} ${change.prop}`} disabled={savingTask || busy} onClick={() => designSession.onRemove(entry.key, change.prop)}>移除</button></li>)}</ul>
        </div>)}
        {!!batch?.overlaps.length && <div className="di-design-overlaps">
          {batch.overlaps.map((message, index) => <p key={index}>{message}</p>)}
          <label><input type="checkbox" checked={reviewedOverlaps} disabled={busy} onChange={event => setReviewedSignature(event.currentTarget.checked ? draftSignature : '')} />已核对重叠范围要求，无冲突</label>
          <p className="di-task-muted">有矛盾时请先修改或移除要求；相反的明确属性值不能通过勾选跳过。</p>
        </div>}
        {!manual && <div className="di-task-actions"><button type="button" className="di-btn-save" disabled={!canGenerate} onClick={() => void generate()}>生成这 {designSession.drafts.length} 处修改</button></div>}
        <details><summary>任务文字</summary><pre>{composeTask()}</pre></details>
        <p role="status">{handoffMessage}</p>
        <div className="di-task-actions"><button type="button" className={manual ? 'di-btn-save' : 'di-btn-cancel'} disabled={!draftCount || savingTask || busy} onClick={() => void handoff(false)}>复制任务</button>
        {designSession.taskEndpoint && <button type="button" className="di-btn-cancel" disabled={!draftCount || savingTask || busy} onClick={() => void handoff(true)}>{savingTask ? '保存中…' : '保存为接力任务'}</button>}</div>
        <p className="di-task-muted">保存后由外部 AI 读取、执行并回传；这里不会自动启动外部工具。</p>
      </div>
    </section>}
    {editing && open && detailMode === 'settings' && <section className="di-panel di-generation-model-settings" style={style} aria-label="AI 设计设置">
      <div className="di-head"><strong>模型设置</strong><button type="button" className="di-head-icon-btn" aria-label="关闭模型设置" onClick={() => toggle(false)}><X size={15} strokeWidth={2.2} aria-hidden="true" /></button></div>
      <div className="di-generation-settings-body">
        <p>{capabilities?.configured ? `当前模型：${capabilities.model}` : '模型待配置'}</p>
        <ModelConnectionSettings endpoint={endpoint} token={capabilities?.token} disabled={busy}
          onSaved={() => { setDelivery('model'); void retryConnection(); }} />
        {(error || connectionError) && <p role="status">{connectionError ? '服务连接失败，请重试' : error}</p>}
        {connectionError && <button type="button" className="di-btn-cancel" disabled={reconnecting} onClick={() => void retryConnection()}>{reconnecting ? '连接中…' : '重试连接'}</button>}
        <details className="di-generation-diagnostics"><summary>诊断信息</summary><pre>{[...new Set([connectionError, errorDetail].filter(Boolean))].join('\n') || '暂无错误记录'}</pre></details>
      </div>
    </section>}
    {editing && open && detailMode === 'result' && task && <section className="di-panel di-generation-workbench" style={style} aria-label="AI 页面设计">
      <div className="di-head"><strong>修改记录 · {capabilities?.target.label || '正在读取项目'}</strong><button type="button" className="di-head-icon-btn" aria-label="关闭 AI 设计" onClick={() => toggle(false)}><X size={15} strokeWidth={2.2} aria-hidden="true" /></button></div>
      <div className="di-generation-layout">
        <div className="di-generation-result">
          {!task && <p>选择设计系统或不选，写下要求后生成。候选通过检查并由你应用之前，正式源码保持不变。</p>}
          {task && <>
            <div className="di-task-status"><strong>{historyStatus(task)}</strong><span>{recordTime(task.createdAt)}</span></div>
            <p>{task.request.prompt}</p>
            {task.attempts.some(attempt => attempt.summary) && <p className="di-task-muted">{task.attempts.filter(attempt => attempt.summary).slice(-1)[0]?.summary}</p>}
            <p className="di-task-muted">{task.adapter ? `${task.adapter.label} · ${task.adapter.revision}` : '未选择设计系统'} · {task.model}</p>
            {task.error && <><p role="alert">{readableError(task.error)}</p><details><summary>诊断信息</summary><pre>{task.error}</pre></details></>}
            <div className="di-task-actions">
              {task.status === 'review' && <>
                <button type="button" className="di-btn-cancel" disabled={!canApply} onClick={() => void operate('apply')}>应用到源码并复测</button>
                <button type="button" className="di-btn-cancel" disabled={!canApply} onClick={continueCandidate}>继续修改此候选</button>
              </>}
              {task.status === 'applied' && <button type="button" className="di-btn-cancel" disabled={!canUndoTask} onClick={() => void operate('undo')}>撤销本次应用</button>}
              {busyStatuses.includes(task.status) && <button type="button" className="di-btn-cancel" disabled={working || task.status === 'applying'} onClick={() => void operate('cancel')}>取消生成</button>}
              {['review', 'applied'].includes(task.status) && <button type="button" className="di-btn-cancel" disabled={busy} onClick={() => void operate('preview')}>恢复候选预览</button>}
            </div>
            {validPreview && <>
              <div className="di-task-actions"><label className="di-generation-checkbox"><input type="checkbox" checked={selectPreview} onChange={event => previewSelect(event.currentTarget.checked)} />选择候选区域</label><a href={task.previewUrl} target="_blank" rel="noreferrer">打开独立预览</a></div>
              <iframe ref={iframe} title="候选页面预览" src={task.previewUrl} sandbox="allow-scripts allow-same-origin" onLoad={() => previewSelect(selectPreview)} />
            </>}
            {!!task.targetResults?.length && <section aria-label="逐项修改结果" className="di-design-target-results">
              <h3>本轮修改 · {task.targetResults.length} 处</h3>
              {task.targetResults.map(result => <div className="di-design-draft" key={result.key}>
                <strong>{result.label} · {result.status === 'passed' ? '已核对' : result.status === 'failed' ? '未完成' : '待你确认'}</strong>
                <div className="di-task-actions">
                  <button type="button" aria-label={`定位候选 ${result.label}`} disabled={busy || !canLocateResult(result)} onClick={() => locateCandidate(result, false)}>定位</button>
                  {task.status === 'review' && <button type="button" aria-label={`继续修改 ${result.label}`} disabled={!canApply || !canLocateResult(result)} onClick={() => locateCandidate(result, true)}>继续修改这一处</button>}
                </div>
                <ul>{result.checks.map((check, index) => <li key={index}><span>{check.label}：{check.expected} · {check.status === 'passed' ? '已核对' : check.status === 'failed' ? '未完成' : '待你确认'}{check.actual !== undefined && `（实际：${check.actual}）`}{check.detail && ` · ${check.detail}`}</span></li>)}</ul>
              </div>)}
            </section>}
            <h3>系统独立检查</h3><ul>{[...task.checks, ...(task.appliedChecks || [])].map((check, index) => <li key={index}><strong>{checkNames[check.status]} · {check.name}</strong><details><summary>查看检查记录</summary><pre>{check.detail}</pre></details></li>)}</ul>
            <div className="di-task-comparison">{['before', 'after'].map(phase => <div key={phase}><strong>{phase === 'before' ? '修改前' : '候选'}原生截图</strong>{task.screenshots?.[`${phase}-1440`]
              ? <a href={`${endpoint}/tasks/${task.id}/image/${phase}-1440`} target="_blank" rel="noreferrer"><img src={`${endpoint}/tasks/${task.id}/image/${phase}-1440`} alt={phase === 'before' ? '修改前原生截图' : '候选原生截图'} /></a> : <p>尚无截图</p>}</div>)}</div>
            <details><summary>源码前后对比</summary>{Object.keys(task.before).map(file => <div key={file}><code>{file.split('/').slice(-3).join('/')}</code><div className="di-task-comparison"><pre>{task.before[file] || '文件不存在'}</pre><pre>{task.after?.[file] || '尚无候选'}</pre></div></div>)}</details>
          </>}
        </div>
      </div>
    </section>}
  </>;
}
