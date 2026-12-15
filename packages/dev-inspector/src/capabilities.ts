export type ComponentTextSlotDefinition = {
  key: string;
  label: string;
  selector: string;
};

export type ComponentCapability = {
  type: string;
  editableText?: boolean;
  textSlots?: ComponentTextSlotDefinition[];
  childSlots?: ComponentTextSlotDefinition[];
  variantKind?: 'button' | 'card';
  statusKind?: 'badge';
  colorKind?: 'icon';
  sizeKind?: 'button' | 'icon' | 'badge';
};

const CARD_EDITABLE_TEXT_SLOTS: ComponentTextSlotDefinition[] = [
  {
    key: 'title',
    label: '标题',
    selector: '[data-di-slot="title"], .task-title, .card-title, h1, h2, h3',
  },
  {
    key: 'description',
    label: '说明文',
    selector: '[data-di-slot="description"], .card-desc, .card-description, p',
  },
];

const CARD_CHILD_SLOTS: ComponentTextSlotDefinition[] = [
  {
    key: 'status',
    label: '状态标签',
    selector: '[data-di-slot="status"], .status-badge, .badge, .tag, .chip',
  },
];

const FORM_CHILD_SLOTS: ComponentTextSlotDefinition[] = [
  {
    key: 'primary-input',
    label: '输入框',
    selector: '[data-di-slot="primary-input"], .demo-input, input',
  },
  {
    key: 'description-input',
    label: '说明输入',
    selector: '[data-di-slot="description-input"], .demo-textarea, textarea',
  },
  {
    key: 'cancel-action',
    label: '取消按钮',
    selector: '[data-di-slot="cancel-action"], .ghost-button',
  },
  {
    key: 'submit-action',
    label: '提交按钮',
    selector: '[data-di-slot="submit-action"], .primary-btn',
  },
];

export const COMPONENT_CAPABILITIES: Record<string, ComponentCapability> = {
  Button: {
    type: 'Button',
    editableText: true,
    variantKind: 'button',
    sizeKind: 'button',
  },
  Icon: {
    type: 'Icon',
    colorKind: 'icon',
    sizeKind: 'icon',
  },
  Badge: {
    type: 'Badge',
    editableText: true,
    statusKind: 'badge',
    sizeKind: 'badge',
  },
  Card: {
    type: 'Card',
    variantKind: 'card',
    textSlots: CARD_EDITABLE_TEXT_SLOTS,
    childSlots: CARD_CHILD_SLOTS,
  },
  Form: {
    type: 'Form',
    childSlots: FORM_CHILD_SLOTS,
  },
};

export function getComponentCapability(meta: { type: string; editingModel?: 'builtin' | 'external' } | null): ComponentCapability | null {
  const capability = meta ? COMPONENT_CAPABILITIES[meta.type] ?? null : null;
  if (!capability || meta?.editingModel !== 'external') return capability;
  // A matching component type does not prove the host implements our class API.
  // Keep generic content editing; source-specific controls need a verified map.
  return capability.editableText ? { type: capability.type, editableText: true } : null;
}
