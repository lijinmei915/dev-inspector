export type ComponentMakerEditablePart = {
  id: string;
  label: string;
  value: string;
  fieldName: string;
  editable: boolean;
  readonlyReason?: string;
};

export type ComponentMakerSpecDraft = {
  sourceMode: string;
  action: string;
  classification?: string;
  componentName: string;
  usage?: string;
  editableParts?: ComponentMakerEditablePart[];
  variants: string;
  slots: string;
  styleRules: string;
};

export function getComponentMakerSpecLines(draft: ComponentMakerSpecDraft): string[] {
  const editableParts = draft.editableParts ?? [];
  const editablePartLines = editableParts
    .filter(part => part.editable)
    .map(part => `${part.label}=${part.value || '空'}（字段名 ${part.fieldName || part.id}）`);
  const readonlyPartLines = editableParts
    .filter(part => !part.editable)
    .map(part => `${part.label}=${part.value || '空'}（只读${part.readonlyReason ? ` / ${part.readonlyReason}` : ''}）`);

  return [
    ['归属方式', draft.sourceMode],
    ['动作', draft.action],
    ['归类', draft.classification ?? ''],
    ['组件名', draft.componentName],
    ['使用场景', draft.usage ?? ''],
    ['变体 / 状态', draft.variants],
    ['可改内容', editablePartLines.length ? editablePartLines.join('；') : draft.slots],
    ['只读内容', readonlyPartLines.join('；')],
    ['样式规则', draft.styleRules],
  ].flatMap(([label, value]) => {
    const normalized = value.trim();
    return normalized ? [`${label}：${normalized}`] : [];
  });
}

export function formatComponentMakerSpecDraft(draft: ComponentMakerSpecDraft): string {
  const lines = getComponentMakerSpecLines(draft);
  return lines.length ? lines.join('；') : '未填写组件规格';
}
