import { useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  buildAiDraftBasketPrompt as formatAiDraftBasketPrompt,
  buildAiTaskPrompt as formatAiTaskPrompt,
  formatStoredSpaceRecordValue,
} from '../ai-task';
import type { DevInspectorDesignGuidance } from '../config';
import { submitDesignTask } from '../design-tasks';
import type { DesignTaskTarget } from '../design-tasks';
import type { DraftTargetInfo, LocalDraftChange, LocalDraftEntry } from '../drafts';
import type { DesignLibraryCrudAction } from '../library/library-helpers';
import { formatComponentMakerSpecDraft } from '../plugins/component-maker';
import type { ComponentMakerSpecDraft } from '../plugins/component-maker';

declare global {
  interface Window {
    __DEV_INSPECTOR_LAST_PROMPT__?: string;
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // 异步请求返回后常常丢失用户激活态，继续尝试 execCommand 兜底
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta);
  ta.select();
  const copied = document.execCommand('copy');
  document.body.removeChild(ta);
  return copied;
}

export function debugAiPrompt(prompt: string, source: 'single' | 'draft-basket' | 'plugin') {
  window.__DEV_INSPECTOR_LAST_PROMPT__ = prompt;
  console.groupCollapsed(`[DevInspector] AI prompt (${source})`);
  console.log(prompt);
  console.groupEnd();
}

export function formatStoredChangeRecordValue(prop: string, value: string): string {
  if (prop === 'padding' || prop === 'margin' || prop === 'gap') {
    return formatStoredSpaceRecordValue(value);
  }
  return value;
}

export type UseDraftSubmissionOptions = {
  designGuidance?: DevInspectorDesignGuidance;
  designTaskEndpoint?: string;
  note: string;
  hasSharedDrafts: boolean;
  onSharedReview?: () => void;
  selectedRef: MutableRefObject<Element>;
  localDraftsRef: MutableRefObject<Record<string, LocalDraftEntry>>;
  setLocalDrafts: Dispatch<SetStateAction<Record<string, LocalDraftEntry>>>;
  getDraftTargetInfo: (el: Element) => DraftTargetInfo;
  getChangeLabel: (prop: string) => string;
};

export function useDraftSubmission({
  designGuidance,
  designTaskEndpoint,
  note,
  hasSharedDrafts,
  onSharedReview,
  selectedRef,
  localDraftsRef,
  setLocalDrafts,
  getDraftTargetInfo,
  getChangeLabel,
}: UseDraftSubmissionOptions) {
  const [submitMsg, setSubmitMsg] = useState('');
  const taskSubmittingRef = useRef(false);

  const promptFormatters = { getChangeLabel, formatStoredChangeRecordValue };

  function buildAiTaskPrompt(params: Parameters<typeof formatAiTaskPrompt>[0]) {
    return formatAiTaskPrompt({ ...params, designGuidance }, promptFormatters);
  }

  function buildAiDraftBasketPrompt(drafts: LocalDraftEntry[]) {
    return formatAiDraftBasketPrompt(drafts, {
      pageLabel: `${document.title || '当前页面'}（${window.location.href}）`,
      note,
      designGuidance,
    }, promptFormatters);
  }

  async function saveDesignTask(prompt: string, targets: DesignTaskTarget[]) {
    if (!designTaskEndpoint || taskSubmittingRef.current) return;
    taskSubmittingRef.current = true;
    setSubmitMsg('保存任务中…');
    try {
      await submitDesignTask(designTaskEndpoint, prompt, targets);
      setSubmitMsg('任务已保存');
    } catch (error) {
      console.error('[DevInspector] Task relay failed', error);
      setSubmitMsg('保存失败，请重试');
    } finally {
      taskSubmittingRef.current = false;
      setTimeout(() => setSubmitMsg(''), 2200);
    }
  }

  function copyDraftEntriesToAi(draftEntries: LocalDraftEntry[]) {
    if (hasSharedDrafts) {
      onSharedReview?.();
      return;
    }
    const prompt = buildAiDraftBasketPrompt(draftEntries);
    debugAiPrompt(prompt, 'draft-basket');
    if (designTaskEndpoint) {
      void saveDesignTask(prompt, draftEntries);
      return;
    }
    copyTextToClipboard(prompt)
      .then((copied) => {
        setSubmitMsg(copied ? '已复制' : '复制失败');
        setTimeout(() => setSubmitMsg(''), copied ? 2200 : 1800);
      })
      .catch(() => {
        setSubmitMsg('复制失败');
        setTimeout(() => setSubmitMsg(''), 1800);
      });
  }

  function buildComponentSpecDraftEntry(draftOverride: ComponentMakerSpecDraft): LocalDraftEntry {
    const el = selectedRef.current;
    const info = getDraftTargetInfo(el);
    const val = formatComponentMakerSpecDraft(draftOverride);
    const existing = localDraftsRef.current[info.key];
    const existingByProp = new Map(existing?.changes.map(change => [change.prop, change]) ?? []);
    const mergedByProp = new Map<string, LocalDraftChange>();
    existing?.changes.forEach(change => mergedByProp.set(change.prop, change));
    const previous = existingByProp.get('component-spec');
    mergedByProp.set('component-spec', {
      prop: 'component-spec',
      from: previous?.from ?? '未记录',
      val,
    });
    return {
      ...info,
      changes: Array.from(mergedByProp.values()),
      updatedAt: Date.now(),
    };
  }

  function recordLibraryCrudChange(params: {
    resource: 'token' | 'component';
    action: DesignLibraryCrudAction;
    name: string;
    from: string;
    val: string;
  }) {
    const actionLabel = params.action === 'create' ? '新增' : params.action === 'update' ? '编辑' : '删除';
    const safeName = params.name.trim() || '未命名';
    const prop = `library-${params.resource}:${params.action}:${safeName}`;
    const info: DraftTargetInfo = {
      key: 'library:design-library',
      selector: 'Library / 设计库',
      targetLabel: 'Library / 设计库',
      scopeLabel: '设计库',
    };
    setLocalDrafts(prev => {
      const existing = prev[info.key];
      const mergedByProp = new Map<string, LocalDraftChange>();
      existing?.changes.forEach(change => mergedByProp.set(change.prop, change));
      mergedByProp.set(prop, {
        prop,
        from: params.from,
        val: `${actionLabel}：${params.val}`,
      });
      return {
        ...prev,
        [info.key]: {
          ...info,
          changes: Array.from(mergedByProp.values()),
          updatedAt: Date.now(),
        },
      };
    });
  }

  return {
    submitMsg,
    setSubmitMsg,
    buildAiTaskPrompt,
    buildAiDraftBasketPrompt,
    saveDesignTask,
    copyDraftEntriesToAi,
    buildComponentSpecDraftEntry,
    recordLibraryCrudChange,
  };
}
