import { useCallback, useEffect, useState } from 'react';
import type { DevInspectorEndpoints } from '../config';

export type StyleIntentChange = { prop: string; val: string; from?: string };
export type StyleIntentEntryGroup = { selector: string; changes: StyleIntentChange[] };
export type StyleIntentQueueEntry = {
  id: string;
  createdAt: string;
  targetLabel?: string;
  selector?: string;
  note?: string;
  entries: StyleIntentEntryGroup[];
};
export type StyleIntentSummary = {
  pendingCount: number;
  latestPending: StyleIntentQueueEntry | null;
  pendingEntries: StyleIntentQueueEntry[];
};

const EMPTY_STYLE_INTENT_SUMMARY: StyleIntentSummary = {
  pendingCount: 0,
  latestPending: null,
  pendingEntries: [],
};

export function useStyleIntents(
  endpoints: Pick<DevInspectorEndpoints, 'styleIntents' | 'deleteStyleIntent'>,
  onStatusMessage: (msg: string) => void,
) {
  const [styleIntentSummary, setStyleIntentSummary] = useState<StyleIntentSummary>(EMPTY_STYLE_INTENT_SUMMARY);

  const formatStyleIntentSummary = useCallback((r: any): StyleIntentSummary => ({
    pendingCount: r.pendingCount ?? 0,
    latestPending: r.latestPending
      ? {
          id: r.latestPending.id,
          targetLabel: r.latestPending.targetLabel,
          selector: r.latestPending.selector,
          createdAt: r.latestPending.createdAt,
          note: r.latestPending.note,
          entries: r.latestPending.entries ?? [],
        }
      : null,
    pendingEntries: Array.isArray(r.pendingEntries)
      ? r.pendingEntries.map((entry: any) => ({
          id: entry.id,
          targetLabel: entry.targetLabel,
          selector: entry.selector,
          createdAt: entry.createdAt,
          note: entry.note,
          entries: entry.entries ?? [],
        }))
      : [],
  }), []);

  const refreshStyleIntentSummary = useCallback(() => {
    fetch(endpoints.styleIntents)
      .then(r => r.json())
      .then(r => {
        if (r.ok) {
          setStyleIntentSummary(formatStyleIntentSummary(r));
        }
      })
      .catch(() => {});
  }, [endpoints.styleIntents, formatStyleIntentSummary]);

  useEffect(() => {
    refreshStyleIntentSummary();
  }, [refreshStyleIntentSummary]);

  const handleDeleteStyleIntent = useCallback((intentId: string, selector?: string, prop?: string) => {
    fetch(endpoints.deleteStyleIntent, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: intentId, selector, prop }),
    })
      .then(async response => {
        let body: any = null;
        try {
          body = await response.json();
        } catch {
          body = null;
        }
        return {
          httpOk: response.ok,
          ...(body ?? {}),
        };
      })
      .then(r => {
        if (r.ok) {
          setStyleIntentSummary(formatStyleIntentSummary(r));
          onStatusMessage(prop ? '已删除属性' : '已删除对象');
        } else {
          const errorMsg = !r.httpOk
            ? '删除失败：本地服务异常'
            : `删除失败${r.error ? `：${String(r.error)}` : ''}`;
          onStatusMessage(errorMsg);
        }
        setTimeout(() => onStatusMessage(''), 1800);
      })
      .catch(() => {
        onStatusMessage('删除失败：请刷新页面或重启本地 dev');
        setTimeout(() => onStatusMessage(''), 1800);
      });
  }, [endpoints.deleteStyleIntent, formatStyleIntentSummary, onStatusMessage]);

  return {
    styleIntentSummary,
    refreshStyleIntentSummary,
    handleDeleteStyleIntent,
  };
}
