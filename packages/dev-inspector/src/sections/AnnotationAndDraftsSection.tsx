import { Minus, Plus, Trash2 } from 'lucide-react';
import type { LocalDraftEntry } from '../drafts';
import type { StyleIntentSummary } from '../hooks/useStyleIntents';
import { resizeTextareaToContent } from '../style-values';

export type AnnotationAndDraftsSectionProps = {
  annotationOpen: boolean;
  onToggleAnnotation: () => void;
  annotationText: string;
  onAnnotationTextChange: (nextText: string) => void;
  localDraftEntries: LocalDraftEntry[];
  localDraftChangeCount: number;
  styleIntentSummary: StyleIntentSummary;
  onDeleteLocalDraft: (key: string) => void;
  onResetLocalDraftChange: (key: string, prop: string) => void;
  onDeleteStyleIntent: (intentId: string, selector?: string, prop?: string) => void;
  getChangeLabel: (prop: string) => string;
  formatStoredChangeRecordValue: (prop: string, value: string) => string;
};

export function AnnotationAndDraftsSection({
  annotationOpen,
  onToggleAnnotation,
  annotationText,
  onAnnotationTextChange,
  localDraftEntries,
  localDraftChangeCount,
  styleIntentSummary,
  onDeleteLocalDraft,
  onResetLocalDraftChange,
  onDeleteStyleIntent,
  getChangeLabel,
  formatStoredChangeRecordValue,
}: AnnotationAndDraftsSectionProps) {
  return (
    <>
      <div className="di-section di-annotation-section">
        <div className={`di-section-title-row di-section-title-row--action${annotationOpen ? '' : ' di-section-title-row--empty'}`}>
          <div className="di-section-title-group">
            <div className="di-section-title">标注</div>
            {localDraftEntries.some(entry => entry.changes.some(change => change.prop.startsWith('annotation:'))) && (
              <span className="di-annotation-count">已记录</span>
            )}
          </div>
          <button
            type="button"
            className="di-section-icon-action"
            onClick={onToggleAnnotation}
            title={annotationOpen ? '收起标注' : '添加标注'}
            aria-label={annotationOpen ? '收起标注' : '添加标注'}
          >
            {annotationOpen ? <Minus size={14} strokeWidth={2.4} aria-hidden="true" /> : <Plus size={14} strokeWidth={2.4} aria-hidden="true" />}
          </button>
        </div>
        {annotationOpen && (
          <div className="di-annotation-card">
            <label className="di-annotation-row di-annotation-row--text">
              <textarea
                className="di-annotation-textarea"
                value={annotationText}
                placeholder="直接写你的想法，例如：这里要保持高亮但不要用实底主按钮样式。AI 会判断这是设计说明、产品规则还是开发备注。"
                rows={2}
                onChange={event => {
                  const nextText = event.currentTarget.value;
                  onAnnotationTextChange(nextText);
                  resizeTextareaToContent(event.currentTarget);
                }}
                ref={(node) => { if (node) resizeTextareaToContent(node); }}
              />
            </label>
          </div>
        )}
      </div>

      <div className="di-section">
        <div className="di-section-title">本次修改内容 {localDraftChangeCount}</div>
        <div className="di-inbox-summary">
          {localDraftEntries.length > 0 ? (
            <div className="di-inbox-list">
              {localDraftEntries.map((entry) => (
                <div className="di-inbox-card di-inbox-card--draft" key={entry.key}>
                  <div className="di-inbox-card-head">
                    <div>
                      <div className="di-inbox-target">{entry.targetLabel}</div>
                      <div className="di-inbox-meta">{entry.scopeLabel} · {entry.selector}</div>
                    </div>
                    <button
                      className="di-inbox-icon-btn"
                      onClick={() => onDeleteLocalDraft(entry.key)}
                      title="删除这个对象的全部修改"
                      aria-label="删除这个对象的全部修改"
                    >
                      <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                  <ol className="di-inbox-change-list">
                    {entry.changes.map((change, idx) => (
                      <li className="di-inbox-change-item" key={`${entry.key}-${change.prop}-${idx}`}>
                        <span className="di-inbox-change-text">
                          {idx + 1}. {change.label ?? getChangeLabel(change.prop)}：{formatStoredChangeRecordValue(change.prop, change.from)} → {formatStoredChangeRecordValue(change.prop, change.val)}
                        </span>
                        <button
                          className="di-inbox-icon-btn di-inbox-icon-btn--mini"
                          onClick={() => onResetLocalDraftChange(entry.key, change.prop)}
                          title="移除并重置这条修改"
                          aria-label="移除并重置这条修改"
                        >
                          <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          ) : styleIntentSummary.pendingEntries.length === 0 ? (
            <div className="di-empty">还没有记录的修改</div>
          ) : null}
          {styleIntentSummary.pendingEntries.length > 0 ? (
            <div className="di-inbox-list di-inbox-list--stored">
              {styleIntentSummary.pendingEntries.map((entry) => (
                <div className="di-inbox-card" key={entry.id}>
                  <div className="di-inbox-card-head">
                    <div className="di-inbox-target">{entry.targetLabel || entry.selector || '未命名对象'}</div>
                    <button
                      className="di-inbox-icon-btn"
                      onClick={() => onDeleteStyleIntent(entry.id)}
                      title="删除这条已记录对象"
                      aria-label="删除这条已记录对象"
                    >
                      <Trash2 size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                  {entry.note ? <div className="di-inbox-note">{entry.note}</div> : null}
                  <ol className="di-inbox-change-list">
                    {entry.entries.flatMap((group) => group.changes.map((change) => ({ selector: group.selector, ...change }))).map((change, idx) => (
                      <li className="di-inbox-change-item" key={`${entry.id}-${change.selector}-${change.prop}-${idx}`}>
                        <span className="di-inbox-change-text">
                          {idx + 1}. {getChangeLabel(change.prop)}：{change.from ? `${formatStoredChangeRecordValue(change.prop, change.from)} → ` : ''}{formatStoredChangeRecordValue(change.prop, change.val)}
                        </span>
                        <button
                          className="di-inbox-icon-btn di-inbox-icon-btn--mini"
                          onClick={() => onDeleteStyleIntent(entry.id, change.selector, change.prop)}
                          title="删除这条已记录属性"
                          aria-label="删除这条已记录属性"
                        >
                          <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
