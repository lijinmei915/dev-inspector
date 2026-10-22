import type { LocalDraftChange, LocalDraftEntry } from './drafts';

export type PromptFormatters = {
  getChangeLabel: (prop: string) => string;
  formatStoredChangeRecordValue: (prop: string, value: string) => string;
};

export function buildAiTaskPrompt(params: {
  entryId?: string;
  pageLabel: string;
  targetLabel: string;
  selector: string;
  scopeLabel: string;
  changes: LocalDraftChange[];
  note?: string;
}, formatters: PromptFormatters) {
  const changes = formatPromptChanges(params.changes, formatters);
  return [
    `页面：${params.pageLabel}`,
    '待处理对象：1',
    `1. 元素：${params.targetLabel}`,
    `范围：${params.scopeLabel}`,
    `选择器：${params.selector}`,
    `类型：${getPromptChangeTypes(params.changes).join(' / ') || 'none'}`,
    '改动：',
    changes || '1. 无改动',
    ...(params.note ? ['补充：', params.note] : []),
    '给AI：按选择器先定位源码，再判断落为组件样式、token、局部覆盖或实现约束；不要手改 dist。',
  ].join('\n');
}

export function buildAiDraftBasketPrompt(drafts: LocalDraftEntry[], context: { pageLabel: string; note?: string }, formatters: PromptFormatters) {
  const hasComponentSpec = drafts.some(draft => draft.changes.some(change => (
    change.prop === 'component-spec'
    || change.prop.startsWith('component-new-variant:')
    || change.prop.startsWith('component-variant-group:')
  )));
  const hasLibraryChange = drafts.some(draft => draft.changes.some(change => change.prop.startsWith('library-')));
  const sections = [...drafts]
    .sort((a, b) => a.updatedAt - b.updatedAt)
    .map((draft, index) => {
      const changes = formatPromptChanges(draft.changes, formatters);
      return [
        `${index + 1}. 元素：${draft.targetLabel}`,
        `范围：${draft.scopeLabel}`,
        `选择器：${draft.selector}`,
        `类型：${getPromptChangeTypes(draft.changes).join(' / ') || 'none'}`,
        '改动：',
        changes || '1. 无改动',
      ].join('\n');
    })
    .join('\n\n');
  const aiHint = hasLibraryChange
    ? '给AI：先定位正式 token 配置、组件能力表或源码定义，再处理增删改；删除前先检查使用关系；不要手改 dist。'
    : hasComponentSpec
    ? '给AI：组件规格和新变体按已确认草稿处理；先定位组件定义、可编辑内容、变体维度和 token 映射；不要手改 dist。'
    : '给AI：按对象逐一定位源码，再判断落为组件样式、token、局部覆盖或实现约束；不要手改 dist。';
  return [
    `页面：${context.pageLabel}`,
    `待处理对象：${drafts.length}`,
    sections,
    ...(context.note ? ['补充：', context.note] : []),
    aiHint,
  ].join('\n');
}

export function getPromptChangeType(prop: string) {
  if (prop.startsWith('annotation:')) return 'annotation';
  if (prop === 'component-spec') return 'component-spec';
  if (prop.startsWith('component-new-variant:')) return 'component-new-variant';
  if (prop.startsWith('component-variant-group:')) return 'component-variant-group';
  if (prop.startsWith('library-token:create')) return 'library-token-create';
  if (prop.startsWith('library-token:update')) return 'library-token-update';
  if (prop.startsWith('library-token:delete')) return 'library-token-delete';
  if (prop.startsWith('library-component:create')) return 'library-component-create';
  if (prop.startsWith('library-component:update')) return 'library-component-update';
  if (prop.startsWith('library-component:delete')) return 'library-component-delete';
  return 'style';
}

function getPromptChangeTypes(changes: { prop: string; from: string; val: string }[]) {
  return Array.from(new Set(changes.map(change => getPromptChangeType(change.prop))));
}

function formatPromptChanges(changes: LocalDraftChange[], formatters: PromptFormatters) {
  return changes.map((change, index) => {
    const type = getPromptChangeType(change.prop);
    if (type === 'annotation') {
      return [
        `${index + 1}. 标注：${change.val || '空'}`,
      ].join('\n');
    }
    return [
      `${index + 1}. ${change.label ?? formatters.getChangeLabel(change.prop)}：${formatters.formatStoredChangeRecordValue(change.prop, change.from) || '空'} → ${formatters.formatStoredChangeRecordValue(change.prop, change.val) || '空'}`,
    ].join('\n');
  }).join('\n');
}
