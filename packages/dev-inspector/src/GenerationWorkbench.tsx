import { ModelConnectionSettings } from './ModelConnectionSettings';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Check, ChevronLeft, ChevronRight, Ellipsis, Hand, Info, Layers, LoaderCircle, Lock, Maximize2, Minimize2, MousePointer2, SlidersHorizontal, Sparkles, X } from 'lucide-react';
import { SelectionChip } from './SelectionChip';
import type { SelectionChipModel } from './SelectionChip';
import type { CSSProperties, KeyboardEvent } from 'react';
import { useDevInspectorConfig } from './DevInspectorProvider';
import { generationRequest, resolveGenerationSelection, prepareGenerationTargets, uniqueDraftElement, externalSourceFor, externalSourceText, sharedTargetOf, componentSpecFor, specFixedSlots, specPromptExample } from './generation-client';
import { taskRequest } from './design-tasks';
import type { DesignTask } from './design-tasks';
import type { DraftTargetInfo, LocalDraftEntry } from './drafts';
import type { GenerationCapabilities, GenerationSelection, GenerationTaskView, GenerationTargetResult } from './generation-client';
const PROMPT_LIMIT = 10000;
const PROMPT_LIMIT_WARN = 9000;
const PROMPT_MAX_LINES = 6;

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
  /** Open the design library, where a component spec itself can be changed. */
  onOpenLibrary?: () => void;
  onLocate?: (element: Element, adjust: boolean) => void;
  onRetarget?: (key: string, element: Element) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Host selection controls shown as the toolbar's scope chip. */
  selection?: { chip: SelectionChipModel; propertiesOpen: boolean; onProperties: () => void };
};

const statusNames: Record<string, string> = { generating: 'AI 生成中', checking: '系统检查中', review: '候选待应用', applying: '应用并复测中', applied: '已应用', reverted: '已撤销', cancelled: '已取消', skipped: '规范限制 · 未生成', failed: '未通过' };
const checkNames: Record<string, string> = { passed: '通过', failed: '失败', not_run: '未执行' };
const busyStatuses = ['generating', 'checking', 'applying'];
const externalStatusNames: Record<string, string> = { pending: '待 AI 执行', running: 'AI 执行中', review: '待你验收', failed: '执行失败', accepted: '已确认', changes_requested: '待按反馈修改' };
type HistoryRow = { id: string; source: 'model' | 'external'; createdAt: string; title: string; summary: string; status: string; tone: 'active' | 'done' | 'failed' | 'relay' | 'muted'; disabled: boolean; open: () => void };
/** The user's own words for a round: first note, else first exact edit, else a plain one-line prompt. */
function roundSummary(prompt: string, changes?: { prop: string; from: string; val: string; label?: string }[]) {
  const note = changes?.find(change => change.prop === 'annotation:intent' && change.val.trim());
  if (note) return note.val.trim();
  const edit = changes?.find(change => !change.prop.startsWith('annotation:'));
  if (edit) return `${edit.label || edit.prop}：${edit.from || '空'} → ${edit.val || '空'}`;
  const listed = prompt.match(/^\d+\. 标注：(.+)$/m) || prompt.match(/^\d+\. (.+：.+ → .+)$/m);
  if (listed) return listed[1].trim();
  return prompt.includes('\n') ? '' : prompt.trim();
}
function roundTitle(labels: string[]) {
  const unique = [...new Set(labels.filter(Boolean))];
  if (!unique.length) return '当前整页';
  return unique.slice(0, 2).join(' · ') + (unique.length > 2 ? ` +${unique.length - 2}` : '');
}
function dayLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间未记录';
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86400000);
  return days === 0 ? '今天' : days === 1 ? '昨天' : `${date.getMonth() + 1}月${date.getDate()}日`;
}
function clockLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}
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
    try { return JSON.parse(sessionStorage.getItem('di-generation-form') || '{}') as { systemId?: string; prompt?: string }; }
    catch { return {}; }
  });
  const [open, setOpen] = useState(() => sessionStorage.getItem('di-generation-details-open') === '1');
  const [menu, setMenu] = useState<'more' | 'system' | null>(null);
  const [offscreen, setOffscreen] = useState(false);
  const [popoverSide, setPopoverSide] = useState<'above' | 'below'>('above');
  const [detailMode, setDetailMode] = useState<'result' | 'settings'>('result');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [externalTasks, setExternalTasks] = useState<DesignTask[]>([]);
  const [externalError, setExternalError] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<'all' | 'model' | 'external'>('all');
  const [openedRecord, setOpenedRecord] = useState('');
  const [pagePromptOpen, setPagePromptOpen] = useState(false);
  const [submittedTask, setSubmittedTask] = useState<GenerationTaskView | null>(null);
  const [capabilities, setCapabilities] = useState<GenerationCapabilities | null>(null);
  const [tasks, setTasks] = useState<GenerationTaskView[]>([]);
  const [taskId, setTaskId] = useState(() => sessionStorage.getItem('di-generation-task') || '');
  const [systemId, setSystemId] = useState(initialForm.systemId || 'none');
  const [standalonePrompt, setStandalonePrompt] = useState(initialForm.prompt || '');
  // Generation modes are no longer user-selectable; modify covers page and object edits.
  const [action, setAction] = useState('modify');
  const [scope, setScope] = useState('page');
  // Colours are kept by default; a failed colour check offers a rerun that allows changes.
  const keepColors = true;
  const [selection, setSelection] = useState<GenerationSelection | null>(null);
  const [view, setView] = useState<'current' | 'candidate'>('current');
  const [basketOpen, setBasketOpen] = useState(false);
  const [reviewedSignature, setReviewedSignature] = useState('');
  const [retargetKey, setRetargetKey] = useState('');
  const [candidateTargetKey, setCandidateTargetKey] = useState('');
  const draftRevisions = useRef(new Map<string, string>());
  const [, refreshTargetValidation] = useState(0);
  const draftSession = designSession && view === 'current' ? designSession : undefined;
  const prompt = draftSession ? draftSession.drafts.find(entry => entry.key === draftSession.target.key)?.changes.find(change => change.prop === 'annotation:intent')?.val || '' : standalonePrompt;
  const setPrompt = (value: string) => draftSession ? draftSession.onPrompt(draftSession.target.key === 'page' && capabilities ? { ...draftSession.target, selector: capabilities.target.rootSelector } : draftSession.target, value) : setStandalonePrompt(value);
  const draftCount = designSession?.drafts.reduce((total, entry) => total + entry.changes.length, 0) || 0;
  const standalonePageAction = draftSession?.drafts.length === 1 && draftSession.drafts[0].key === 'page' && action !== 'modify';
  const batchActive = !!capabilities?.batch && !!draftSession && draftCount > 0 && !standalonePageAction;
  const automaticDraftConflict = !batchActive && !!draftCount && (!draftSession || draftSession.drafts.some(entry => entry.key !== draftSession.target.key || !['当前元素', '当前整页'].includes(entry.scopeLabel) || entry.changes.some(change => /^(library-|component-spec|component-new-variant|component-variant-group|token)/.test(change.prop))));

  const [selectPreview, setSelectPreview] = useState(false);
  const [error, setError] = useState(''); const [working, setWorking] = useState(false);
  const [connectionError, setConnectionError] = useState('');
  const [errorDetail, setErrorDetail] = useState('');
  const [reconnecting, setReconnecting] = useState(false);
  const [retryFailed, setRetryFailed] = useState(false);
  /** Task id whose shared-file impact the user confirmed; any new candidate needs a new confirmation. */
  const [impactConfirmed, setImpactConfirmed] = useState('');
  const iframe = useRef<HTMLIFrameElement>(null); const latestElement = useRef<Element | undefined>(undefined);
  const submitting = useRef(false);
  const toolbar = useRef<HTMLElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  // Switching between menu views remounts the popover; restore focus once it renders.
  const menuFocus = useRef('');
  useEffect(() => {
    if (!menuFocus.current) return;
    toolbar.current?.querySelector<HTMLButtonElement>(menuFocus.current)?.focus();
    menuFocus.current = '';
  }, [menu]);
  const openTrigger = useRef<HTMLButtonElement>(null);
  const promptInput = useRef<HTMLTextAreaElement>(null);
  const [promptLayout, setPromptLayout] = useState({ multiline: false, overflowing: false, lines: 1 });
  const [promptExpanded, setPromptExpanded] = useState(false);
  const multilineSince = useRef(0);
  // No selection and no page draft: the toolbar rests as a compact pill.
  const showPrompt = !designSession || !!selected || pagePromptOpen || view === 'candidate' || !!prompt.trim();
  useLayoutEffect(() => {
    const input = promptInput.current;
    if (!input) return;
    const resize = () => {
      input.style.height = '0px';
      const line = parseFloat(getComputedStyle(input).lineHeight);
      const full = input.scrollHeight;
      const cap = line * PROMPT_MAX_LINES + 8;
      input.style.height = `${Math.min(full, promptExpanded ? Math.max(cap, window.innerHeight * 0.5) : cap)}px`;
      const value = input.value;
      // Hysteresis: the wider two-row layout must not flip back to one row while typing.
      let multiline = value.includes('\n') || full > line * 1.5 + 8;
      if (multiline && !multilineSince.current) multilineSince.current = value.length;
      if (!value || (!value.includes('\n') && value.length < multilineSince.current * 0.7)) { multiline = false; multilineSince.current = 0; }
      else if (multilineSince.current) multiline = true;
      const next = { multiline, overflowing: full > cap + 1, lines: Math.max(1, Math.round((full - 8) / line)) };
      setPromptLayout(prev => prev.multiline === next.multiline && prev.overflowing === next.overflowing && prev.lines === next.lines ? prev : next);
    };
    resize();
    let width = input.clientWidth;
    const observer = new ResizeObserver(() => {
      if (input.clientWidth !== width) { width = input.clientWidth; resize(); }
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [prompt, editing, showPrompt, promptExpanded]);
  useEffect(() => { if (!prompt) setPromptExpanded(false); }, [prompt]);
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
  const staleSelection = scope === 'selection' && !!selection && view === 'current' && selection.revision !== capabilities?.index.revision;
  // The design library spec covering this selection decides what the round may change.
  const activeSpec = view === 'current' && scope === 'selection' ? componentSpecFor(selected, capabilities?.componentSpecs) : undefined;
  const specFixed = activeSpec ? specFixedSlots(activeSpec) : [];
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
    : automaticDraftConflict ? '清单包含其他对象或设计库改动，请先移除其他改动'
    : !prompt.trim() && !draftCount ? '请先描述想要的页面或修改' : '';
  const promptLimit = prompt.length >= PROMPT_LIMIT ? 'full' : prompt.length >= PROMPT_LIMIT_WARN ? 'near' : undefined;
  const sendDisabledReason = promptLimit === 'full' ? `已达 ${PROMPT_LIMIT.toLocaleString()} 字上限，删减后再发送` : automaticDisabledReason;
  const canGenerate = !sendDisabledReason;
  // The model can't take this round: name the reason next to the way out.
  const modelHint = !designSession || view !== 'current' || !draftCount || busy || connectionError ? '' : capabilities && !capabilities.configured ? '模型未配置' : automaticDraftConflict ? '清单包含其他对象或设计库改动，模型无法生成' : '';
  const colorCheckFailed = !!task?.request.keepColors && ['review', 'failed'].includes(task.status) && task.checks.some(check => check.name === '保持配色' && check.status === 'failed');
  const canApply = !busy && task?.status === 'review' && !!task.checks.length && task.checks.every(check => !check.required || check.status === 'passed');
  const actionNames: Record<string, string> = { modify: '修改设计', append: '局部补充', generate: '从空白生成', regenerate: '整页重生成' };
  const nativeLabels: Record<string, string> = { main: '页面容器', section: '页面区块', div: '容器', span: '文字', p: '段落', button: '按钮', h1: '标题', h2: '标题', h3: '标题' };
  const hasHostSelection = designSession && selected && view === 'current';
  const systems = (capabilities?.systems || [{ id: 'none', label: '不选设计系统' }]).map(system => system.id === 'none' ? { ...system, label: '不选' } : system);
  const systemLabel = systems.find(system => system.id === systemId)?.label || systemId;
  const scopeLabel = hasHostSelection ? designSession.target.targetLabel : scope === 'page' ? '当前整页' : staleSelection ? '选区已过期，请重新选择' : selection ? nativeLabels[selection.label] || selection.label : '暂不支持该选区';
  const contextLabel = `${action !== 'modify' ? `${actionNames[action]} · ` : ''}${scopeLabel}${view === 'candidate' && task?.status === 'review' ? ' · 基于候选' : ''}`;
  // Objects without their own source can't take a prompt; offer the nearest editable ancestor instead.
  const selectionLocked = !!hasHostSelection && !!capabilities && scope === 'selection' && !selection;
  const stacked = !!hasHostSelection && !!designSession?.selection;
  const focusAfterUnlock = useRef(false);
  useEffect(() => {
    if (selectionLocked || !focusAfterUnlock.current) return;
    focusAfterUnlock.current = false;
    promptInput.current?.focus({ preventScroll: true });
  }, [selectionLocked]);
  // Without a chip (standalone workbench) the shared impact stays as a note row.
  const sharedSelection = !stacked && view === 'current' ? sharedTargetOf(selection, capabilities?.index) : undefined;
  const impactCheck = task?.shared ? task.checks.find(check => check.name === '受影响页面类型检查') : undefined;
  const canApplyTask = canApply && (!task?.shared || impactConfirmed === task.id);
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
  const statusLabel = connectionError ? (connectionError.includes('仅允许当前本地宿主访问') ? '服务拒绝当前地址 · 请用 127.0.0.1 打开' : retryFailed ? '重试未成功 · 请确认本地服务已启动' : '服务连接失败') : error || (!capabilities ? '正在读取项目…' : !capabilities.configured ? '模型待配置 · 打开设置' : staleSelection ? '页面版本已变化，请重新选择元素' : scope === 'selection' && !selection ? '该对象无法可靠定位源码，请重新选择支持的区域' : action === 'append' && scope !== 'selection' ? '局部补充需要先选择容器' : task && (busyStatuses.includes(task.status) || task.status === 'review') ? statusNames[task.status] : '');
  const validPreview = task?.previewUrl && new URL(task.previewUrl).hostname === '127.0.0.1' && new URL(task.previewUrl).origin !== location.origin;
  const typography = tokens.inspectorTypography;
  const style = { fontSize: typography.body.fontSize, lineHeight: typography.body.lineHeight,
    '--di-task-title-size': typography.sectionLabel.fontSize, '--di-task-meta-size': typography.meta.fontSize } as CSSProperties;
  function toggle(value: boolean) { setOpen(value); sessionStorage.setItem('di-generation-details-open', value ? '1' : '0'); if (value) window.dispatchEvent(new Event('dev-inspector:generation-open')); }
  function closeSettings() { toggle(false); requestAnimationFrame(() => menuTrigger.current?.focus({ preventScroll: true })); }
  function showDetails(settings = false) { designSession?.onHideAdjust(); setBasketOpen(false); setMenu(null); setHistoryOpen(false); setDetailMode(settings ? 'settings' : 'result'); toggle(true); }
  function openRecord(entry: GenerationTaskView) {
    latestElement.current = undefined; onClearSelection(); setSelection(null); setScope('page'); setView('current'); setSelectPreview(false);
    setTaskId(entry.id); showDetails();
  }
  function historyStatus(entry: GenerationTaskView) {
    if (entry.status === 'applied') return entry.appliedRevision && entry.appliedRevision === capabilities?.baseRevision ? '当前已应用' : '曾应用';
    if (entry.status === 'failed') {
      const check = entry.checks.find(item => item.required && item.status === 'failed');
      return check ? `未通过 · ${check.name}` : '未通过';
    }
    return entry.status === 'review' ? '候选待应用' : statusNames[entry.status] || entry.status;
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
  function clearSelection() {
    setCandidateTargetKey('');
    latestElement.current = undefined; onClearSelection(); setScope('page'); setSelection(null); previewSelect(false); setMenu(null);
    setPagePromptOpen(false);
    requestAnimationFrame(() => (promptInput.current || menuTrigger.current)?.focus({ preventScroll: true }));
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
  useEffect(() => {
    const endpoint = designSession?.taskEndpoint;
    if (!historyOpen || !endpoint) return;
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { const entries = await taskRequest(endpoint) as DesignTask[]; if (active) { setExternalTasks(entries); setExternalError(false); } }
      catch { if (active) setExternalError(true); }
      if (active) timer = setTimeout(refresh, 2000);
    }; void refresh(); return () => { active = false; clearTimeout(timer); };
  }, [historyOpen, designSession?.taskEndpoint]);
  async function load() {
    const [caps, entries] = await Promise.all([generationRequest(endpoint, 'capabilities'), generationRequest(endpoint, 'tasks')]);
    setCapabilities(caps); setTasks(entries); return caps as GenerationCapabilities;
  }
  async function retryConnection() {
    if (reconnecting) return;
    setReconnecting(true);
    try { await load(); setConnectionError(''); setRetryFailed(false); }
    catch (reason) { setConnectionError(String(reason)); setRetryFailed(true); }
    finally { setReconnecting(false); }
  }
  useEffect(() => {
    let active = true; let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { const [caps, entries] = await Promise.all([generationRequest(endpoint, 'capabilities'), generationRequest(endpoint, 'tasks')]); if (active) { setCapabilities(caps); setTasks(entries); setConnectionError(''); setRetryFailed(false); } }
      catch (reason) { if (active) setConnectionError(String(reason)); }
      if (active) timer = setTimeout(refresh, 2000);
    }; void refresh(); return () => { active = false; clearTimeout(timer); };
  }, [endpoint]);
  useEffect(() => {
    if (!selected) {
      if (latestElement.current) {
        latestElement.current = undefined; setSelection(null); setScope('page'); setView('current');
        // The removed chip or prompt took focus with it; keep keyboard focus inside the toolbar.
        if (designSession && editing) requestAnimationFrame(() => { if (!toolbar.current?.contains(document.activeElement)) (promptInput.current || menuTrigger.current)?.focus({ preventScroll: true }); });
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
  useEffect(() => { sessionStorage.setItem('di-generation-form', JSON.stringify({ systemId, prompt: designSession ? standalonePrompt : prompt })); }, [systemId, prompt]);
  useEffect(() => {
    if (task && ['failed', 'cancelled', 'skipped', 'applied', 'reverted'].includes(task.status)) { setView('current'); setSelection(null); setScope('page'); }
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
      const target = tasks.find(entry => entry.id === targetId);
      const payload = operation === 'apply' && target?.shared ? { confirmedImpact: impactConfirmed === targetId } : {};
      const result = await generationRequest(endpoint, operation === 'connect' ? operation : `tasks/${targetId}/${operation}`, capabilities.token, payload);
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
        ...(!prepared && scope === 'selection' && activeSpec ? { componentSpec: activeSpec.id } : {}),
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
    // Name where each externally owned object must be changed; undeclared sources are not guessed.
    const external = capabilities ? designSession.drafts.flatMap(entry => {
      const element = entry.key === 'page' ? null : uniqueDraftElement(entry.selector);
      const source = element ? externalSourceFor(element, capabilities.index) : undefined;
      return source && !resolveGenerationSelection(element!, capabilities.index, capabilities.target.rootSelector) ? [`来源说明：${entry.targetLabel} 来自${externalSourceText(source)}，需在该处修改，不要改当前页面源码。`] : [];
    }) : [];
    return [designSession.format(designSession.drafts), ...(external.length ? ['', ...external] : []), '',
      `本轮方式：${actionNames[action]}`,
      `本轮设计系统：${capabilities?.systems.find(system => system.id === systemId)?.label || (systemId === 'none' ? '不选设计系统，沿用宿主约定' : systemId)}`,
      keepColors ? '保持配色，除非本清单明确要求修改颜色。' : '允许按本清单调整配色。',
      '属性数值是明确修改要求。口述与属性冲突时先确认，不要默默覆盖。',
      '只修改清单对应的宿主源码；设计来源只读。先验证定位，无法唯一定位时询问，不得扩大范围。',
      '当前页面可能包含临时预览，提交任务不等于已经修改源码。执行后须回传检查与差异，供人工验收。',
    ].join('\n');
  }
  const modelRows: HistoryRow[] = tasks.map(entry => {
    const targets = recordTargets(entry);
    const labels = targets.length ? targets.map(target => target.label) : entry.request.scope === 'page' ? [] : [nativeLabels[entry.request.selection?.label || ''] || entry.request.selection?.label || '局部选区'];
    const changes = entry.request.targets?.flatMap(target => target.changes);
    const current = entry.status === 'applied' && !!entry.appliedRevision && entry.appliedRevision === capabilities?.baseRevision;
    return { id: entry.id, source: 'model', createdAt: entry.createdAt || '', title: roundTitle(labels), summary: roundSummary(entry.request.prompt || '', changes), status: historyStatus(entry),
      tone: entry.status === 'failed' ? 'failed' : current ? 'done' : ['review', ...busyStatuses].includes(entry.status) ? 'active' : 'muted',
      disabled: busy && entry.id !== task?.id, open: () => openRecord(entry) };
  });
  const externalRows: HistoryRow[] = externalTasks.map(entry => ({ id: entry.id, source: 'external', createdAt: entry.createdAt, title: roundTitle(entry.targets.map(target => target.targetLabel)), summary: roundSummary(entry.prompt),
    status: externalStatusNames[entry.status] || entry.status, tone: entry.status === 'failed' ? 'failed' : entry.status === 'accepted' ? 'done' : 'relay', disabled: false,
    open: () => { setHistoryOpen(false); window.dispatchEvent(new CustomEvent('dev-inspector:task-open', { detail: entry.id })); } }));
  const hasBothSources = modelRows.length > 0 && externalRows.length > 0;
  const visibleRows = [...(historyFilter === 'external' && hasBothSources ? [] : modelRows), ...(historyFilter === 'model' && hasBothSources ? [] : externalRows)]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const historyGroups = [...visibleRows.reduce((groups, row) => groups.set(dayLabel(row.createdAt), [...(groups.get(dayLabel(row.createdAt)) || []), row]), new Map<string, HistoryRow[]>())];
  function moveHistoryFocus(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.di-design-history-entry:not(:disabled)')];
    const index = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = rows[event.key === 'ArrowDown' ? Math.min(rows.length - 1, index + 1) : Math.max(0, index - 1)];
    if (next) { event.preventDefault(); next.focus(); }
  }
  function showBasket() { designSession?.onHideAdjust(); setBasketOpen(true); setHistoryOpen(false); setMenu(null); toggle(false); }
  useEffect(() => { if (designSession?.reviewRequest) showBasket(); }, [designSession?.reviewRequest]);
  async function rerunAllowingColors() {
    if (!capabilities || !task || submitting.current) return;
    submitting.current = true; setWorking(true); setError(''); setErrorDetail('');
    try {
      const created = await generationRequest(endpoint, 'tasks', capabilities.token, { ...task.request, keepColors: false, baseRevision: capabilities.baseRevision });
      setTaskId(created.id); setTasks(prev => [created, ...prev]); setSubmittedTask(created);
    } catch (reason) { setError(readableError(reason)); setErrorDetail(String(reason)); }
    finally { submitting.current = false; setWorking(false); }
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
      requestAnimationFrame(() => (promptInput.current || menuTrigger.current)?.focus({ preventScroll: true }));
    }
  }
  function submitPrompt() {
    if (!canGenerate) {
      if (!busy) setError(sendDisabledReason);
      return;
    }
    void generate();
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
    if (promptExpanded) {
      setPromptExpanded(false);
    } else if (menu === 'system') {
      setMenu('more');
      menuFocus.current = '.di-design-menu-system';
    } else if (menu || historyOpen) {
      setMenu(null);
      setHistoryOpen(false);
      menuTrigger.current?.focus();
    } else if (selected || scope === 'selection') {
      clearSelection();
    } else if (designSession && pagePromptOpen && view === 'current' && !prompt.trim()) {
      setPagePromptOpen(false);
      requestAnimationFrame(() => menuTrigger.current?.focus({ preventScroll: true }));
    } else {
      collapseToolbar();
    }
  }
  const sendButton = <button type="button" className="di-design-send" title={sendDisabledReason || (batchActive ? `生成这 ${objectCount} 处修改` : '回车发送')}
            aria-label="生成候选" aria-description={sendDisabledReason || undefined} aria-keyshortcuts="Enter"
            aria-busy={busy} disabled={!canGenerate} onClick={submitPrompt}>
            {busy ? <LoaderCircle className="di-design-send-spinner" size={14} aria-hidden="true" /> : <ArrowUp size={15} strokeWidth={2.4} aria-hidden="true" />}
          </button>;
  function lockedRow(chip: SelectionChipModel) {
    const parent = chip.editableParent;
    const lock = chip.lock || { reason: 'missing' as const, text: chip.note || '这块不能单独改' };
    const LockIcon = lock.reason === 'repeated' ? Layers : lock.reason === 'external' ? Lock : Info;
    const preview = (on: boolean) => parent && chip.onPreview(on ? parent.el : null);
    return <div className="di-design-composer di-design-locked" data-reason={lock.reason}>
      <span className="di-design-locked__note" role="status"><LockIcon size={14} aria-hidden="true" /><span>{lock.text}</span></span>
      {parent && lock.action && <button type="button" className="di-design-locked__go" disabled={busy} title={`选中「${parent.name}」并开始描述修改`}
        onMouseEnter={() => preview(true)} onMouseLeave={() => preview(false)} onFocus={() => preview(true)} onBlur={() => preview(false)}
        onClick={() => { preview(false); focusAfterUnlock.current = true; (chip.onEnterParent || (() => chip.onSelect(parent.el)))(); }}>
        {lock.action}<ArrowRight size={13} aria-hidden="true" />
      </button>}
    </div>;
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
    {editing && <section ref={toolbar} className={`di-panel di-design-toolbar${anchor ? ' di-design-toolbar--anchored' : ''}${!showPrompt ? ' di-design-toolbar--idle' : ''}${showPrompt && stacked ? ' di-design-toolbar--stacked' : ''}${showPrompt && promptLayout.multiline ? ' di-design-toolbar--multiline' : ''}${showPrompt && (promptLayout.overflowing || promptExpanded) ? ' di-design-toolbar--overflowing' : ''}`} style={style} data-limit={showPrompt ? promptLimit : undefined} aria-label="悬浮设计工具条"
      onKeyDown={handleToolbarEscape}>
      <div className="di-design-toolbar-row" role="toolbar" aria-label="页面设计工具">
        {onToggleBrowsing && <button type="button" className="di-design-icon-btn di-design-browse" aria-pressed={browsing}
          aria-label={browsing ? '返回点选编辑' : '切换到浏览'}
          title={browsing ? '返回点选编辑' : '浏览页面，暂停点选'}
          onClick={() => { setMenu(null); setHistoryOpen(false); setRetargetKey(''); setPagePromptOpen(false); previewSelect(false); onToggleBrowsing(); }}>
          {browsing ? <MousePointer2 size={16} aria-hidden="true" /> : <Hand size={16} aria-hidden="true" />}
        </button>}
        {hasHostSelection && designSession?.selection?.chip.origin && <button type="button" className="di-design-icon-btn di-design-origin" disabled={busy}
          title={`回到「${designSession.selection.chip.origin.name}」`} aria-label={`回到「${designSession.selection.chip.origin.name}」`}
          onClick={() => designSession.selection!.chip.onSelect(designSession.selection!.chip.origin!.el)}><ArrowLeft size={14} aria-hidden="true" /></button>}
        {hasHostSelection && designSession?.selection && <SelectionChip model={designSession.selection.chip} offscreen={offscreen} side={popoverSide} />}
        {showScope && <div className="di-design-scope" role="group" aria-label="修改范围">
          <span title={contextLabel} aria-live="polite">{hasHostSelection ? actionNames[action] : contextLabel}</span>
          {!hasHostSelection && scope === 'selection' && <button type="button" className="di-head-icon-btn di-design-clear-selection" title="清除选区，返回整页" aria-label="清除选区，返回整页" disabled={busy} onClick={clearSelection}><X size={13} strokeWidth={2.2} aria-hidden="true" /></button>}
        </div>}
        {showPrompt && (selectionLocked && designSession?.selection ? lockedRow(designSession.selection.chip) : <div className="di-design-composer">
          <textarea ref={promptInput} rows={1} className="di-design-prompt" aria-label="描述设计修改" aria-description={`当前范围：${contextLabel}。回车发送，Shift 加回车换行。`} value={prompt} maxLength={PROMPT_LIMIT} disabled={busy}
            onChange={event => { setPrompt(event.currentTarget.value); setError(''); if (designSession && !selected) setPagePromptOpen(true); }} onKeyDown={handlePromptKey}
            onBlur={event => { if (designSession && pagePromptOpen && !selected && view === 'current' && !prompt.trim() && !toolbar.current?.contains(event.relatedTarget as Node | null)) setPagePromptOpen(false); }}
            placeholder={hasHostSelection ? (designSession?.selection?.chip.origin ? `描述要改的地方，例如：只改「${designSession.selection.chip.origin.name}」这一处`
              : activeSpec ? (specPromptExample(activeSpec) ? `描述要改的地方，${specPromptExample(activeSpec)}` : '这个组件还没在设计库补齐规范，暂时改不了') : '描述修改…') : scope === 'selection' ? `想怎么修改${scopeLabel}？` : '描述整页想怎么修改…'} />
          {(promptLayout.overflowing || promptExpanded) && <button type="button" className="di-design-expand"
            title={promptExpanded ? '收起输入框（Esc）' : '展开输入框'} aria-label={promptExpanded ? '收起输入框' : '展开输入框'} aria-expanded={promptExpanded}
            onClick={() => { setPromptExpanded(!promptExpanded); promptInput.current?.focus({ preventScroll: true }); }}>
            {promptExpanded ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
          </button>}
          {stacked && sendButton}
        </div>)}
        {showPrompt && promptLayout.multiline && <span className="di-design-prompt-meta" aria-live={promptLimit ? 'polite' : undefined}>
          {promptLimit === 'full' ? `已达上限 ${PROMPT_LIMIT.toLocaleString()}` : promptLimit === 'near' ? `${prompt.length.toLocaleString()} / ${PROMPT_LIMIT.toLocaleString()}` : promptLayout.overflowing ? `${promptLayout.lines} 行` : 'Shift + 回车换行'}
        </span>}
        {!showPrompt && <>
          {undoTask && !draftCount ? <span className="di-design-applied" role="status">已应用 ·<button type="button" disabled={busy} aria-label="撤销本次应用" onClick={() => void operate('undo', undoTask.id)}>撤销</button></span>
            : <span className={`di-design-idle-hint${browsing ? '' : ' di-design-idle-hint--picking'}`} title={browsing ? '浏览页面，点选已暂停' : '单击选中对象，双击选择内部元素，Esc 退出'}>{browsing ? '浏览中' : '点选中'}</span>}
          {designSession && draftCount > 0 && <button type="button" className="di-design-idle-count" title="查看本次修改" aria-label={`本次修改 ${designSession.drafts.length} 处，打开清单`} onClick={showBasket}>· {designSession.drafts.length} 处</button>}
        </>}
        {showPrompt && designSession && draftCount > 0 && <button type="button" className="di-design-history" onClick={showBasket}>本次修改 · {designSession.drafts.length} 处</button>}
        {hasHostSelection && designSession?.selection && <button type="button" className="di-design-icon-btn di-design-properties"
          title="属性" aria-label={`已选中 ${designSession.selection.chip.name}，打开属性面板`} aria-expanded={designSession.selection.propertiesOpen}
          aria-description="双击页面上的内容可选择内部元素" disabled={busy} onClick={designSession.selection.onProperties}>
          <SlidersHorizontal size={16} aria-hidden="true" />
        </button>}
        <div className="di-design-more">
          <button ref={menuTrigger} type="button" className={`di-head-icon-btn${connectionError ? ' di-design-more--alert' : ''}`} title={connectionError ? '更多操作 · 服务连接失败' : '更多操作'} aria-label="更多操作" aria-description={connectionError ? '服务连接失败' : undefined} aria-expanded={!!menu} onClick={event => { menuTrigger.current = event.currentTarget; setHistoryOpen(false); if (!menu) { designSession?.onHideAdjust(); setBasketOpen(false); toggle(false); } setMenu(menu ? null : 'more'); }}><Ellipsis size={16} aria-hidden="true" /></button>
          {menu === 'more' && <div className="di-design-popover" role="group" aria-label="更多设计操作">
            {connectionError ? <div className="di-design-menu-status" role="status" aria-live="polite"><span>{statusLabel}</span><button type="button" disabled={reconnecting} onClick={() => void retryConnection()}>{reconnecting ? '连接中…' : '重试'}</button></div>
              : capabilities && !capabilities.configured ? <div className="di-design-toolbar-note" role="status" aria-live="polite"><span>模型待配置</span><button type="button" onClick={() => showDetails(true)}>配置</button></div>
              : statusLabel && <div className="di-design-toolbar-note" role="status" aria-live="polite">{statusLabel}</div>}
            {!showPrompt && <button type="button" disabled={busy} onClick={() => {
              setMenu(null); setPagePromptOpen(true);
              requestAnimationFrame(() => promptInput.current?.focus({ preventScroll: true }));
            }}>整页修改…</button>}
            <button type="button" onClick={() => { designSession?.onHideAdjust(); setBasketOpen(false); setMenu(null); toggle(false); setHistoryOpen(true); }}>历史</button>
            <div className="di-design-menu-divider" />
            <button type="button" className="di-design-menu-system" disabled={busy} aria-haspopup="true" onClick={() => { setMenu('system'); menuFocus.current = '.di-design-popover [aria-pressed="true"]'; }}>
              设计系统<span className="di-design-menu-value">{systemLabel}<ChevronRight size={14} aria-hidden="true" /></span>
            </button>
            <button type="button" onClick={() => showDetails(true)}>模型设置</button>
          </div>}
          {menu === 'system' && <div className="di-design-popover" role="group" aria-label="设计系统">
            <button type="button" className="di-design-menu-back" onClick={() => { setMenu('more'); menuFocus.current = '.di-design-menu-system'; }}><ChevronLeft size={14} aria-hidden="true" />设计系统</button>
            <div className="di-design-menu-divider" />
            {systems.map(system => <button key={system.id} type="button" aria-pressed={systemId === system.id} disabled={busy} onClick={() => { setSystemId(system.id); setMenu('more'); menuFocus.current = '.di-design-menu-system'; }}>{system.label}{systemId === system.id && <Check size={14} aria-hidden="true" />}</button>)}
          </div>}
        </div>
        {showPrompt && !stacked && sendButton}
      </div>
      {sharedSelection && <p className="di-design-context di-design-model-note" role="status"><span>共享对象，来自 {sharedSelection.file}，会影响 {sharedSelection.affectedPages.length} 个页面文件；生成后需检查并确认影响面。</span></p>}
      {showPrompt && activeSpec && !!specFixed.length && <p className="di-design-context di-design-spec-note" role="status">
        <Lock size={13} aria-hidden="true" />
        <span>{activeSpec.label}规范固定：{specFixed.map(slot => `${slot.label} ${slot.tokens[0]}`).join('、')}{specFixed[0].reason ? `（${specFixed[0].reason}）` : ''}</span>
        {activeSpec.source !== 'external' && designSession?.onOpenLibrary && <button type="button" disabled={busy} onClick={designSession.onOpenLibrary}>去设计库改规范</button>}
      </p>}
      {modelHint && <p className="di-design-context di-design-model-note" role="status"><span>{modelHint}</span>
        {capabilities && !capabilities.configured ? <button type="button" onClick={() => showDetails(true)}>去配置</button>
          : !basketOpen && <button type="button" onClick={showBasket}>查看清单</button>}</p>}
      {retargetKey && <p className="di-design-context" role="status">请点选要重新绑定的对象。<button type="button" onClick={() => setRetargetKey('')}>取消重新定位</button></p>}
      {batch && (batch.issues.length > 0 || batch.overlaps.length > 0 && !reviewedOverlaps) && <button type="button" className="di-design-batch-warning" onClick={showBasket}>本次清单有待处理项 · 查看</button>}
      {error && <p className="di-design-context" role="alert">{error}</p>}
      {busy && <span className="di-design-context" role="status">{working ? '正在提交' : statusNames[busyTask!.status]}</span>}
      {historyOpen && <section className="di-panel di-design-history-panel" aria-label="设计历史">
        <div className="di-head"><strong>设计历史</strong><button type="button" className="di-head-icon-btn" title="关闭历史" aria-label="关闭历史" onClick={() => { setHistoryOpen(false); menuTrigger.current?.focus(); }}><X size={15} strokeWidth={2.2} aria-hidden="true" /></button></div>
        {hasBothSources && <div className="di-design-history-filter" role="group" aria-label="记录来源">
          {(['all', 'model', 'external'] as const).map(value => <button key={value} type="button" aria-pressed={historyFilter === value} onClick={() => setHistoryFilter(value)}>{value === 'all' ? '全部' : value === 'model' ? '模型' : '外部 AI'}</button>)}
        </div>}
        {connectionError && !externalRows.length ? <div className="di-design-history-empty" role="alert"><strong>记录暂时无法读取</strong><p>本机服务连接失败。</p><button type="button" disabled={reconnecting} onClick={() => void retryConnection()}>{reconnecting ? '连接中…' : '重试'}</button></div>
          : !capabilities && !externalRows.length ? <p className="di-design-history-empty" role="status">正在读取设计记录…</p>
          : !visibleRows.length ? <div className="di-design-history-empty"><strong>还没有设计记录</strong><p>{designSession?.taskEndpoint ? '生成候选后，每轮修改都会记在这里。' : '生成候选后，每轮修改和结果会保存在这里。'}</p></div>
          : <div className="di-design-history-list" onKeyDown={moveHistoryFocus}>
            {(connectionError || externalError) && <p className="di-design-history-warning" role="status">{connectionError ? '模型记录暂时无法读取' : '外部 AI 记录暂时无法读取'}</p>}
            {historyGroups.map(([day, rows]) => <section key={day} aria-label={day}>
              <h3>{day}</h3>
              <ol>{rows.map(row => <li key={`${row.source}-${row.id}`}>
                <button type="button" className="di-design-history-entry" aria-current={openedRecord === `${row.source}-${row.id}` ? 'true' : undefined} disabled={row.disabled} onClick={() => { setOpenedRecord(`${row.source}-${row.id}`); row.open(); }}>
                  <span className="di-design-history-body">
                    <span className="di-design-history-title"><strong>{row.title}</strong><time dateTime={row.createdAt}>{clockLabel(row.createdAt)}</time></span>
                    {row.summary && <span className="di-design-history-summary">“{row.summary}”</span>}
                    <span className="di-design-history-meta"><span className="di-design-history-status" data-tone={row.tone}>{row.tone !== 'muted' && <span aria-hidden="true">{row.tone === 'failed' ? '!' : '●'}</span>}<span>{row.status}</span></span><span>{row.source === 'model' ? '模型' : '外部 AI · 人工回传'}</span></span>
                  </span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
              </li>)}</ol>
            </section>)}
          </div>}
      </section>}

    </section>}
    {editing && basketOpen && designSession && <section className="di-panel di-design-basket" style={style} aria-label="本次修改清单">
      <div className="di-head"><strong>本次修改 · {designSession.drafts.length} 处</strong><button type="button" className="di-head-icon-btn" aria-label="关闭修改清单" onClick={() => setBasketOpen(false)}><X size={15} /></button></div>
      <div className="di-design-basket-body">
        <p className="di-task-muted">{canGenerate ? '以下要求将一起生成一个候选页面，整组应用和撤销。' : batch?.issues.length ? '以下有待处理项，处理后才能生成。' : sendDisabledReason}</p>
        {!draftCount && <p>还没有修改。选中对象后描述要求，或打开“调整”。</p>}
        {designSession.drafts.map(entry => <div className="di-design-draft" key={entry.key}>
          <strong>{entry.targetLabel} · {entry.scopeLabel}</strong>
          <div className="di-task-actions">
            <button type="button" aria-label={`定位 ${entry.targetLabel}`} disabled={busy} onClick={() => locateDraft(entry, false)}>定位</button>
            <button type="button" aria-label={`修改要求 ${entry.targetLabel}`} disabled={busy} onClick={() => locateDraft(entry, true)}>修改要求</button>
            <button type="button" aria-label={`移除对象 ${entry.targetLabel}`} disabled={busy} onClick={() => designSession.onRemove(entry.key)}>移除</button>
          </div>
          {batch?.issues.filter(issue => issue.key === entry.key).map((issue, index) => <p role="alert" key={index}>{issue.message}</p>)}
          {batch?.issues.some(issue => issue.key === entry.key) && <button type="button" aria-label={`重新定位 ${entry.targetLabel}`} disabled={busy} onClick={() => beginRetarget(entry)}>重新定位</button>}
          <ul>{entry.changes.map(change => <li key={change.prop}><span>{change.prop === 'annotation:intent' ? change.val : `${change.label || change.prop}：${change.from} → ${change.val}`}</span><button type="button" aria-label={`移除 ${entry.targetLabel} ${change.prop}`} disabled={busy} onClick={() => designSession.onRemove(entry.key, change.prop)}>移除</button></li>)}</ul>
        </div>)}
        {!!batch?.overlaps.length && <div className="di-design-overlaps">
          {batch.overlaps.map((message, index) => <p key={index}>{message}</p>)}
          <label><input type="checkbox" checked={reviewedOverlaps} disabled={busy} onChange={event => setReviewedSignature(event.currentTarget.checked ? draftSignature : '')} />已核对重叠范围要求，无冲突</label>
          <p className="di-task-muted">有矛盾时请先修改或移除要求；相反的明确属性值不能通过勾选跳过。</p>
        </div>}
        <div className="di-task-actions">
          {canGenerate && <button type="button" className="di-btn-save" onClick={() => void generate()}>生成这 {designSession.drafts.length} 处修改</button>}
        </div>
      </div>
    </section>}
    {editing && open && detailMode === 'settings' && <ModelConnectionSettings endpoint={endpoint} token={capabilities?.token} disabled={busy}
      targetLabel={capabilities?.target.label} configured={!!capabilities?.configured} model={capabilities?.model}
      serviceError={connectionError ? statusLabel : ''} reconnecting={reconnecting} onRetry={() => void retryConnection()}
      diagnostics={[...new Set([connectionError, errorDetail].filter(Boolean))]}
      onSaved={() => void retryConnection()} onClose={closeSettings} />}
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
            {task.shared && <section className="di-design-target-results di-design-impact" aria-label="共享改动影响面">
              <h3>影响面 · {task.shared.affectedPages.length} 个页面文件</h3>
              <p className="di-task-muted">共享文件 <code>{task.shared.file}</code>（{task.shared.mode === 'config' ? '配置模式，只改数据项' : '组件模式'}）</p>
              <p role="status">{busyStatuses.includes(task.status) ? '受影响页面类型检查进行中…'
                : !impactCheck ? '受影响页面类型检查未执行，不能应用。'
                : impactCheck.status === 'passed' ? '受影响页面类型检查已通过。'
                : impactCheck.detail}</p>
              {!!task.shared.affectedPages.length && <details><summary>受影响页面文件</summary><ul>{task.shared.affectedPages.map(page => <li key={page}><code>{page}</code></li>)}</ul></details>}
              {task.status === 'review' && <label className="di-generation-checkbox"><input type="checkbox" checked={impactConfirmed === task.id} disabled={!canApply} onChange={event => setImpactConfirmed(event.currentTarget.checked ? task.id : '')} />已确认这 {task.shared.affectedPages.length} 个页面文件都会改变</label>}
            </section>}
            {!!task.skipped?.length && <section className="di-design-target-results di-design-skipped" aria-label="已跳过的要求">
              <h3>已跳过 · {task.skipped.length} 项</h3>
              <ul>{task.skipped.map((item, index) => <li key={index}><span>{item.slot}：{item.reason}</span></li>)}</ul>
            </section>}
            {task.error && <><p role="alert">{readableError(task.error)}</p><details><summary>诊断信息</summary><pre>{task.error}</pre></details></>}
            <div className="di-task-actions">
              {task.status === 'review' && <>
                <button type="button" className="di-btn-cancel" disabled={!canApplyTask} title={canApply && !canApplyTask ? '请先确认共享改动的影响面' : undefined} onClick={() => void operate('apply')}>应用到源码并复测</button>
                {!task.shared && <button type="button" className="di-btn-cancel" disabled={!canApply} onClick={continueCandidate}>继续修改此候选</button>}
              </>}
              {colorCheckFailed && <button type="button" className="di-btn-cancel" disabled={busy || task.request.baseRevision !== capabilities?.baseRevision} title={task.request.baseRevision !== capabilities?.baseRevision ? '源码已变化，请重新发起修改' : undefined} onClick={() => void rerunAllowingColors()}>允许调整配色并重新生成</button>}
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
                  {task.status === 'review' && !task.shared && <button type="button" aria-label={`继续修改 ${result.label}`} disabled={!canApply || !canLocateResult(result)} onClick={() => locateCandidate(result, true)}>继续修改这一处</button>}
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
