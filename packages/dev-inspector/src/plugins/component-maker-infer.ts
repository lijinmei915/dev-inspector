import { getEditableText as getButtonText } from '../content';
import { getComponentCapability } from '../capabilities';
import { getClasses, getComponentDisplayName, getComponentStateLabel, getInspectorComponentMeta, isStateClass } from '../component-identity';
import { getCardDisplayLabel, getComponentSlotValues } from '../component-mutations';
import { getElementDisplayName, getTextContent } from '../dom-target';
import type { LocalDraftEntry } from '../drafts';
import type { ComponentMakerEditablePart, ComponentMakerSpecDraft } from './component-maker';

export type ComponentCreateResolution = 'reuse' | 'new';
export type ComponentTypeGroup = 'text' | 'action' | 'structure' | 'data' | 'form' | 'media' | 'navigation';
export type ComponentContainerKey = 'page' | 'card' | 'menu' | 'form' | 'modal' | 'list' | 'navigation' | 'action' | 'other';

export type ComponentTypeOption = {
  label: string;
  name: string;
  hint: string;
  group: ComponentTypeGroup;
  category: string;
  codeName: string;
  slotLabel: string;
};

export type ComponentContainerOption = {
  key: ComponentContainerKey;
  label: string;
  codePrefix: string;
  hint: string;
};

export type ComponentPurposeOption = {
  label: string;
  codePart: string;
  slotLabel: string;
  hint: string;
  group: ComponentTypeGroup;
};

export type RecordedComponentSpec = {
  targetLabel: string;
  componentName: string;
  classification: string;
  usage: string;
};

export const EMPTY_COMPONENT_SPEC_DRAFT: ComponentMakerSpecDraft = {
  sourceMode: '',
  action: '',
  classification: '',
  componentName: '',
  usage: '',
  editableParts: [],
  variants: '',
  slots: '',
  styleRules: '',
};

export const COMPONENT_TYPE_GROUP_LABELS: Record<ComponentTypeGroup, string> = {
  text: '文本',
  action: '操作',
  structure: '结构',
  data: '数据',
  form: '表单',
  media: '媒体',
  navigation: '导航',
};

export const COMPONENT_TYPE_ALIASES: Record<string, string> = {
  标题: '页面标题',
  文本: '正文',
  标签: '状态标签',
  输入框: '输入框',
  表单控件: '输入框',
};

export const COMPONENT_CONTAINER_OPTIONS: ComponentContainerOption[] = [
  { key: 'page', label: '页面', codePrefix: 'page', hint: '页面级内容或页面骨架' },
  { key: 'card', label: '卡片', codePrefix: 'card', hint: '卡片内的信息块' },
  { key: 'menu', label: '菜单', codePrefix: 'menu', hint: '菜单或列表导航项' },
  { key: 'form', label: '表单', codePrefix: 'form', hint: '表单字段、控件和提示' },
  { key: 'modal', label: '弹窗', codePrefix: 'modal', hint: '弹窗、抽屉或浮层内容' },
  { key: 'list', label: '列表', codePrefix: 'list', hint: '重复列表或表格单元' },
  { key: 'navigation', label: '导航', codePrefix: 'nav', hint: '导航栏、面包屑和入口' },
  { key: 'action', label: '操作区', codePrefix: 'action', hint: '按钮组或操作工具区' },
  { key: 'other', label: '其他', codePrefix: 'section', hint: '暂未明确语义的区域' },
];

export const COMPONENT_PURPOSE_OPTIONS: ComponentPurposeOption[] = [
  { label: '标题', codePart: 'title', slotLabel: '标题文字', hint: '标题或主视觉文字', group: 'text' },
  { label: '正文', codePart: 'text', slotLabel: '文本内容', hint: '正文、段落或普通内容', group: 'text' },
  { label: '说明', codePart: 'description', slotLabel: '说明文', hint: '描述、提示或辅助说明', group: 'text' },
  { label: '标签', codePart: 'tag', slotLabel: '标签文案', hint: '分类或短标签', group: 'data' },
  { label: '操作入口', codePart: 'action', slotLabel: '操作文案', hint: '主要操作或入口按钮', group: 'action' },
  { label: '按钮文案', codePart: 'button-label', slotLabel: '按钮文案', hint: '按钮内可替换文案', group: 'text' },
  { label: '占位提示', codePart: 'placeholder', slotLabel: '占位提示', hint: '输入控件里的 placeholder', group: 'form' },
  { label: '输入控件', codePart: 'input', slotLabel: '输入值', hint: '表单输入或选择控件', group: 'form' },
  { label: '帮助说明', codePart: 'help-text', slotLabel: '帮助说明', hint: '字段帮助或补充说明', group: 'text' },
  { label: '错误提示', codePart: 'error-message', slotLabel: '错误提示', hint: '校验失败或错误说明', group: 'form' },
  { label: '数值', codePart: 'value', slotLabel: '数值', hint: '指标、数量或价格', group: 'data' },
  { label: '状态', codePart: 'status', slotLabel: '状态文案', hint: '状态展示或状态标签', group: 'data' },
  { label: '图标', codePart: 'icon', slotLabel: '图标名称', hint: '图形符号或 icon', group: 'media' },
  { label: '内容区块', codePart: 'section', slotLabel: '内容', hint: '承载布局或内容区域', group: 'structure' },
  { label: '菜单项', codePart: 'menu-item', slotLabel: '菜单文案', hint: '菜单或下拉里的选项', group: 'navigation' },
  { label: '分组标题', codePart: 'group-title', slotLabel: '分组标题', hint: '分组或列表的小标题', group: 'text' },
  { label: '导航项', codePart: 'nav-item', slotLabel: '导航文案', hint: '导航入口或跳转项', group: 'navigation' },
  { label: '主操作', codePart: 'primary-action', slotLabel: '主操作文案', hint: '页面或区块的主要动作', group: 'action' },
  { label: '次操作', codePart: 'secondary-action', slotLabel: '次操作文案', hint: '辅助动作或次级按钮', group: 'action' },
  { label: '图标按钮', codePart: 'icon-button', slotLabel: '图标名称', hint: '仅用图标表达的操作', group: 'action' },
  { label: '功能列表', codePart: 'feature-list', slotLabel: '列表内容', hint: '展示功能、能力或任务条目', group: 'structure' },
  { label: '数据列表', codePart: 'data-list', slotLabel: '列表内容', hint: '展示数据记录或业务对象', group: 'structure' },
  { label: '导航列表', codePart: 'nav-list', slotLabel: '列表内容', hint: '展示导航入口集合', group: 'navigation' },
  { label: '步骤列表', codePart: 'step-list', slotLabel: '列表内容', hint: '展示流程步骤或顺序', group: 'structure' },
  { label: '内容列表', codePart: 'content-list', slotLabel: '列表内容', hint: '展示文章、说明或内容集合', group: 'structure' },
  { label: '其他', codePart: 'custom', slotLabel: '内容', hint: '自定义职责，可在任务里补充说明', group: 'structure' },
];

export const COMPONENT_PURPOSES_BY_CONTAINER: Record<ComponentContainerKey, string[]> = {
  page: ['标题', '正文', '说明', '内容区块', '操作入口', '其他'],
  card: ['标题', '正文', '说明', '标签', '操作入口', '内容区块'],
  menu: ['菜单项', '分组标题', '图标', '状态', '操作入口', '其他'],
  form: ['输入控件', '占位提示', '帮助说明', '错误提示', '操作入口', '其他'],
  modal: ['标题', '正文', '说明', '内容区块', '操作入口', '其他'],
  list: ['功能列表', '数据列表', '导航列表', '步骤列表', '内容列表', '其他'],
  navigation: ['导航项', '分组标题', '图标', '状态', '其他'],
  action: ['主操作', '次操作', '按钮文案', '图标按钮', '其他'],
  other: ['内容区块', '标题', '正文', '说明', '操作入口', '其他'],
};

export const COMPONENT_TYPE_OPTIONS: ComponentTypeOption[] = [
  { label: '页面标题', name: 'Heading', hint: '页面主标题', group: 'text', category: '标题', codeName: 'page-title', slotLabel: '标题文字' },
  { label: '区块标题', name: 'Heading', hint: '区块标题', group: 'text', category: '标题', codeName: 'section-title', slotLabel: '标题文字' },
  { label: '小标题', name: 'Heading', hint: '局部小标题', group: 'text', category: '标题', codeName: 'subsection-title', slotLabel: '标题文字' },
  { label: '卡片标题', name: 'Heading', hint: '卡片内标题', group: 'text', category: '标题', codeName: 'card-title', slotLabel: '标题文字' },
  { label: '正文', name: 'Text', hint: '段落正文', group: 'text', category: '文本', codeName: 'body-text', slotLabel: '文本内容' },
  { label: '说明文字', name: 'Text', hint: '辅助说明 / 描述', group: 'text', category: '文本', codeName: 'description-text', slotLabel: '说明文' },
  { label: '链接文字', name: 'Text link', hint: '文本跳转入口', group: 'text', category: '文本', codeName: 'text-link', slotLabel: '链接文案' },
  { label: '按钮文字', name: 'Button label', hint: '按钮内文案', group: 'text', category: '文本', codeName: 'button-label', slotLabel: '按钮文案' },
  { label: '按钮', name: 'Button', hint: '触发操作', group: 'action', category: '操作', codeName: 'button', slotLabel: '按钮文案' },
  { label: '图标按钮', name: 'Icon button', hint: '图标触发操作', group: 'action', category: '操作', codeName: 'icon-button', slotLabel: '无' },
  { label: '文字按钮', name: 'Text button', hint: '轻量文字操作', group: 'action', category: '操作', codeName: 'text-button', slotLabel: '按钮文案' },
  { label: '卡片', name: 'Card', hint: '承载一组信息', group: 'structure', category: '容器', codeName: 'card', slotLabel: '内容' },
  { label: '容器', name: 'Container', hint: '布局承载', group: 'structure', category: '布局', codeName: 'container', slotLabel: '内容' },
  { label: '列表项', name: 'List item', hint: '重复列表单元', group: 'structure', category: '列表', codeName: 'list-item', slotLabel: '内容' },
  { label: '状态标签', name: 'Badge', hint: '状态标识', group: 'data', category: '标识', codeName: 'status-badge', slotLabel: '状态文案' },
  { label: '分类标签', name: 'Tag', hint: '分类标识', group: 'data', category: '标识', codeName: 'tag', slotLabel: '标签文案' },
  { label: '输入框', name: 'Input', hint: '单行文本输入', group: 'form', category: '输入', codeName: 'input', slotLabel: '输入值' },
  { label: '文本域', name: 'Textarea', hint: '多行文本输入', group: 'form', category: '输入', codeName: 'textarea', slotLabel: '输入值' },
  { label: '选择控件', name: 'Select', hint: '选择一个选项', group: 'form', category: '选择', codeName: 'select', slotLabel: '选项值' },
  { label: '图片', name: 'Image', hint: '图片展示', group: 'media', category: '媒体', codeName: 'image', slotLabel: '图片资源' },
  { label: '图标', name: 'Icon', hint: '图形符号', group: 'media', category: '符号', codeName: 'icon', slotLabel: '图标名称' },
  { label: '导航项', name: 'Nav item', hint: '导航入口', group: 'navigation', category: '导航', codeName: 'nav-item', slotLabel: '导航文案' },
  { label: '面包屑项', name: 'Breadcrumb item', hint: '层级导航项', group: 'navigation', category: '导航', codeName: 'breadcrumb-item', slotLabel: '导航文案' },
];

export function normalizeComponentMakerCodePart(value: string): string {
  return value
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

export function getComponentMakerComponentOptions(current: Element) {
  const options = new Map<string, { name: string; type: string; layer: string; count: number }>();
  if (typeof document !== 'undefined') {
    document.querySelectorAll('body *').forEach(item => {
      const node = item as HTMLElement;
      if (node.closest('.di-panel') || node.classList.contains('di-selected')) return;
      const meta = getInspectorComponentMeta(item);
      if (!meta) return;
      const name = getComponentDisplayName(meta);
      const existing = options.get(name);
      if (existing) {
        existing.count += 1;
        return;
      }
      options.set(name, {
        name,
        type: meta.type,
        layer: meta.layer,
        count: 1,
      });
    });
  }

  const currentMeta = getInspectorComponentMeta(current);
  if (currentMeta) {
    const name = getComponentDisplayName(currentMeta);
    if (!options.has(name)) {
      options.set(name, {
        name,
        type: currentMeta.type,
        layer: currentMeta.layer,
        count: 1,
      });
    }
  }

  return Array.from(options.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function getSuggestedComponentType(el: Element): string {
  const meta = getInspectorComponentMeta(el);
  if (meta?.type) return COMPONENT_TYPE_ALIASES[meta.type] ?? meta.type;
  const tag = el.tagName.toLowerCase();
  if (tag === 'h1') return '页面标题';
  if (tag === 'h2') return '区块标题';
  if (/^h[3-6]$/.test(tag)) return '小标题';
  if (tag === 'button') return '按钮';
  if (tag === 'a') return '链接文字';
  if (tag === 'img' || tag === 'picture') return '图片';
  if (tag === 'input') return '输入框';
  if (tag === 'textarea') return '文本域';
  if (tag === 'select') return '选择控件';
  if (tag === 'label') return '说明文字';
  if (tag === 'p') return '正文';
  if (tag === 'span' || tag === 'strong' || tag === 'em') return '说明文字';
  if (tag === 'section' || tag === 'main' || tag === 'aside' || tag === 'div') return '容器';
  return '容器';
}

export function normalizeComponentType(value: string): string {
  return value.trim().toLowerCase();
}

export function getComponentContainerOption(key: ComponentContainerKey): ComponentContainerOption {
  return COMPONENT_CONTAINER_OPTIONS.find(option => option.key === key) ?? COMPONENT_CONTAINER_OPTIONS[0];
}

export function getPurposeOptionsForContainer(containerKey: ComponentContainerKey): ComponentPurposeOption[] {
  const labels = COMPONENT_PURPOSES_BY_CONTAINER[containerKey] ?? COMPONENT_PURPOSES_BY_CONTAINER.other;
  return labels
    .map(label => COMPONENT_PURPOSE_OPTIONS.find(option => option.label === label))
    .filter((option): option is ComponentPurposeOption => Boolean(option));
}

export function isPurposeAllowedForContainer(type: string, containerKey: ComponentContainerKey): boolean {
  const label = getComponentPurposeOption(type).label;
  return getPurposeOptionsForContainer(containerKey).some(option => option.label === label);
}

export function getDefaultPurposeForContainer(containerKey: ComponentContainerKey): ComponentPurposeOption {
  return getPurposeOptionsForContainer(containerKey)[0] ?? COMPONENT_PURPOSE_OPTIONS[0];
}

export function getComponentPurposeOption(type: string): ComponentPurposeOption {
  const normalized = COMPONENT_TYPE_ALIASES[type] ?? type.trim();
  if (normalized.includes('标题')) return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '标题')!;
  if (normalized === '正文') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '正文')!;
  if (normalized === '说明文字' || normalized === '链接文字') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '说明')!;
  if (normalized === '状态标签' || normalized === '分类标签') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '标签')!;
  if (normalized === '按钮文字') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '按钮文案')!;
  if (normalized === '按钮') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '操作入口')!;
  if (normalized === '输入框' || normalized === '文本域' || normalized === '选择控件') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '输入控件')!;
  if (normalized === '图标') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '图标')!;
  if (normalized === '列表项') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '功能列表')!;
  if (normalized === '容器' || normalized === '卡片' || normalized === '内容容器' || normalized === '内容区块') return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === '内容区块')!;
  return COMPONENT_PURPOSE_OPTIONS.find(option => option.label === normalized) ?? COMPONENT_PURPOSE_OPTIONS[0];
}

export function getSuggestedComponentContainer(el: Element): ComponentContainerKey {
  const meta = getInspectorComponentMeta(el);
  if (meta?.type === 'Card') return 'card';
  if (meta?.type === 'Button') return 'action';
  if (meta?.type === 'Badge') return 'card';

  const selfAndAncestors: Element[] = [];
  let node: Element | null = el;
  const body = typeof document !== 'undefined' ? document.body : null;
  while (node && node !== body && selfAndAncestors.length < 6) {
    selfAndAncestors.push(node);
    node = node.parentElement;
  }
  const haystack = selfAndAncestors
    .map(item => `${item.tagName.toLowerCase()} ${Array.from(item.classList ?? []).join(' ')} ${item.getAttribute('role') ?? ''}`)
    .join(' ')
    .toLowerCase();

  if (/\b(card|panel|tile|task-card)\b/.test(haystack)) return 'card';
  if (/\b(menu|dropdown|popover|option)\b/.test(haystack)) return 'menu';
  if (/\b(form|field|input|textarea|select)\b/.test(haystack)) return 'form';
  if (/\b(modal|dialog|drawer|sheet)\b/.test(haystack)) return 'modal';
  if (/\b(list|table|row|item|history)\b/.test(haystack)) return 'list';
  if (/\b(nav|navbar|breadcrumb|tabs)\b/.test(haystack)) return 'navigation';
  if (/\b(actions|toolbar|button-group|footer)\b/.test(haystack)) return 'action';

  const tag = el.tagName.toLowerCase();
  if (tag === 'nav') return 'navigation';
  if (tag === 'form') return 'form';
  if (tag === 'button') return 'action';
  if (tag === 'li' || tag === 'tr') return 'list';
  return 'page';
}

export function getSuggestedComponentCreatePurposeType(el: Element, containerKey: ComponentContainerKey = getSuggestedComponentContainer(el)): string {
  const tag = el.tagName.toLowerCase();
  const text = (getTextContent(el) ?? '').trim();
  if (/^h[1-6]$/.test(tag)) return '标题';
  if (tag === 'p') return '正文';
  if (tag === 'button') return '按钮文案';
  if (tag === 'input' || tag === 'textarea') return '占位提示';
  if (tag === 'img' || tag === 'svg' || tag === 'picture') return '图标';
  if (tag === 'label') return '说明';
  if (/\b(status|badge|tag|chip)\b/i.test(Array.from((el as HTMLElement).classList ?? []).join(' '))) return '标签';
  if (/^\d+([.,]\d+)?%?$/.test(text)) return '数值';
  if (tag === 'span' || tag === 'strong' || tag === 'em' || tag === 'a') return text.length <= 12 ? '说明' : '正文';
  if (containerKey === 'list') return '功能列表';
  if (tag === 'section' || tag === 'main' || tag === 'aside' || tag === 'div') return '内容区块';
  const suggested = getComponentPurposeOption(getSuggestedComponentType(el)).label;
  return isPurposeAllowedForContainer(suggested, containerKey) ? suggested : getDefaultPurposeForContainer(containerKey).label;
}

export function getComponentTypeOption(type: string): ComponentTypeOption | undefined {
  const canonicalType = COMPONENT_TYPE_ALIASES[type] ?? type;
  return COMPONENT_TYPE_OPTIONS.find(item => normalizeComponentType(item.label) === normalizeComponentType(canonicalType));
}

export function getComponentTypeClassification(type: string, fallbackGroup: ComponentTypeGroup = 'structure', containerKey?: ComponentContainerKey) {
  const option = getComponentTypeOption(type);
  const normalized = COMPONENT_TYPE_ALIASES[type] ?? type.trim();
  const purpose = getComponentPurposeOption(type);
  const group = option?.group ?? purpose.group ?? fallbackGroup;
  const groupLabel = containerKey ? getComponentContainerOption(containerKey).label : COMPONENT_TYPE_GROUP_LABELS[group];
  const category = option?.category ?? '自定义';
  const label = containerKey ? purpose.label : (option?.label ?? (normalized || '自定义'));
  return {
    group,
    groupLabel,
    category,
    label,
    path: containerKey ? `${groupLabel} / ${label}` : `${groupLabel} / ${category} / ${label}`,
  };
}

export function getComponentNameByType(type: string, el: Element, containerKey?: ComponentContainerKey): string {
  const normalized = COMPONENT_TYPE_ALIASES[type] ?? type.trim();
  const option = getComponentTypeOption(normalized);
  const purpose = getComponentPurposeOption(type);
  if (containerKey) {
    const container = getComponentContainerOption(containerKey);
    if (container.key === 'other' && purpose.group === 'structure') return purpose.codePart === 'section' ? 'container' : purpose.codePart;
    return `${container.codePrefix}-${purpose.codePart}`;
  }
  const tag = el.tagName.toLowerCase();
  if (normalized === '页面标题' && tag === 'h1') return 'page-title';
  if (normalized === '区块标题' && tag === 'h2') return 'section-title';
  if (normalized === '小标题' && /^h[3-6]$/.test(tag)) return 'subsection-title';
  return option?.codeName ?? normalizeComponentMakerCodePart(normalized) ?? 'component';
}

export function getComponentSpecValuePart(value: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = value.match(new RegExp(`${escaped}：([^；]+)`));
  return match?.[1]?.trim() ?? '';
}

export function getRecordedComponentSpecs(localDrafts: Record<string, LocalDraftEntry>): RecordedComponentSpec[] {
  return Object.values(localDrafts).flatMap(draft => (
    draft.changes
      .filter(change => change.prop === 'component-spec')
      .map(change => ({
        targetLabel: draft.targetLabel,
        componentName: getComponentSpecValuePart(change.val, '组件名'),
        classification: getComponentSpecValuePart(change.val, '归类'),
        usage: getComponentSpecValuePart(change.val, '使用场景'),
      }))
      .filter(spec => spec.componentName || spec.classification)
  ));
}

export function getExistingComponentCreateMatch(
  classification: string,
  componentName: string,
  localDrafts: Record<string, LocalDraftEntry>,
  current: Element | null,
): RecordedComponentSpec | null {
  const recordedSpecs = getRecordedComponentSpecs(localDrafts);
  const byClassification = recordedSpecs.find(spec => spec.classification === classification);
  if (byClassification) return byClassification;

  const normalizedName = normalizeComponentMakerCodePart(componentName);
  if (!normalizedName) return null;

  const recordedByName = recordedSpecs.find(spec => normalizeComponentMakerCodePart(spec.componentName) === normalizedName);
  if (recordedByName) return recordedByName;

  const existingKnown = current ? getComponentMakerComponentOptions(current).find(option =>
    normalizeComponentMakerCodePart(option.name) === normalizedName,
  ) : null;
  return existingKnown ? {
    targetLabel: existingKnown.name,
    componentName: existingKnown.name,
    classification,
    usage: `${existingKnown.type} · ${existingKnown.count}`,
  } : null;
}

export function getUniqueComponentName(
  baseName: string,
  localDrafts: Record<string, LocalDraftEntry>,
  current: Element | null,
): string {
  const normalizedBase = normalizeComponentMakerCodePart(baseName) || 'component';
  const used = new Set([
    ...getRecordedComponentSpecs(localDrafts).map(spec => normalizeComponentMakerCodePart(spec.componentName)),
    ...(current ? getComponentMakerComponentOptions(current).map(option => normalizeComponentMakerCodePart(option.name)) : []),
  ].filter(Boolean));
  if (!used.has(normalizedBase)) return normalizedBase;
  for (const suffix of ['alt', 'custom', 'local', 'variant']) {
    const candidate = `${normalizedBase}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  let index = 2;
  while (used.has(`${normalizedBase}-${index}`)) index += 1;
  return `${normalizedBase}-${index}`;
}

export function getSuggestedComponentPurposeByType(type: string, el: Element, containerKey: ComponentContainerKey = getSuggestedComponentContainer(el)): string {
  const label = getElementDisplayName(el);
  const container = getComponentContainerOption(containerKey).label;
  const purpose = getComponentPurposeOption(type).label;
  if (purpose === '标题') return `用于${container}标题展示`;
  if (purpose === '正文') return `用于${container}正文内容展示`;
  if (purpose === '说明') return `用于${container}辅助说明展示`;
  if (purpose === '标签' || purpose === '状态') return `用于${container}状态或标签展示`;
  if (purpose === '按钮文案') return `用于${container}操作按钮文案`;
  if (purpose === '占位提示') return `用于${container}输入提示`;
  if (purpose === '数值') return `用于${container}数值展示`;
  if (purpose === '图标') return `用于${container}图标展示`;
  if (purpose === '内容区块') return `用于承载${label}区域内容`;
  if (purpose === '功能列表') return `用于${container}功能条目展示`;
  if (purpose === '数据列表') return `用于${container}数据记录展示`;
  if (purpose === '导航列表') return `用于${container}导航入口展示`;
  if (purpose === '步骤列表') return `用于${container}流程步骤展示`;
  if (purpose === '内容列表') return `用于${container}内容集合展示`;
  if (purpose === '菜单项') return `用于${container}菜单项展示`;
  if (purpose === '分组标题') return `用于${container}分组标题展示`;
  if (purpose === '导航项') return `用于${container}导航入口展示`;
  if (purpose === '主操作') return `用于${container}主操作`;
  if (purpose === '次操作') return `用于${container}次级操作`;
  if (purpose === '图标按钮') return `用于${container}图标操作`;
  return `用于${label}展示`;
}

export function getSuggestedComponentSlotsByType(type: string): string {
  const option = getComponentTypeOption(type);
  return option?.slotLabel && option.slotLabel !== '无' ? option.slotLabel : '内容';
}

export function getSuggestedComponentName(el: Element): string {
  const meta = getInspectorComponentMeta(el);
  if (meta) return getComponentDisplayName(meta);
  const tag = el.tagName.toLowerCase();
  const tagNameMap: Record<string, string> = {
    h1: 'page-title',
    h2: 'section-title',
    h3: 'subsection-title',
    p: 'body-text',
    span: 'inline-text',
    strong: 'strong-text',
    em: 'emphasis-text',
    a: 'text-link',
    label: 'form-label',
    button: 'button',
    img: 'image',
    section: 'section',
    main: 'main-content',
    aside: 'side-content',
    div: 'container',
  };
  if (tagNameMap[tag] && /^h[1-6]$/.test(tag)) return tagNameMap[tag];

  const semanticClass = getClasses(el).find(className =>
    !isStateClass(className)
    && !/^lucide(-|$)/.test(className)
    && /[a-zA-Z]/.test(className),
  );
  return normalizeComponentMakerCodePart(semanticClass || tagNameMap[tag] || getElementDisplayName(el)) || 'component';
}

export function getSuggestedComponentPurpose(el: Element): string {
  const container = getSuggestedComponentContainer(el);
  const type = getSuggestedComponentCreatePurposeType(el, container);
  return getSuggestedComponentPurposeByType(type, el, container);
}

export function getSuggestedComponentSlots(el: Element): string {
  const text = (getTextContent(el) ?? '').trim();
  const type = getSuggestedComponentType(el);
  if (!text) return '内容';
  return getSuggestedComponentSlotsByType(type);
}

export function getEditablePartFieldName(label: string, type: string): string {
  const normalized = COMPONENT_TYPE_ALIASES[type] ?? type;
  if (label.includes('说明')) return 'description';
  if (label.includes('标签') || label.includes('状态')) return 'statusBadge';
  if (label.includes('按钮') || normalized === '按钮文字' || normalized === '按钮') return 'label';
  if (label.includes('标题')) return 'title';
  if (label.includes('正文') || label.includes('内容')) return 'content';
  return normalizeComponentMakerCodePart(label) || 'content';
}

export function makeEditablePart(part: {
  id: string;
  label: string;
  value: string;
  type: string;
  editable?: boolean;
  readonlyReason?: string;
}): ComponentMakerEditablePart {
  return {
    id: part.id,
    label: part.label,
    value: part.value.trim(),
    fieldName: getEditablePartFieldName(part.label, part.type),
    editable: part.editable ?? true,
    readonlyReason: part.readonlyReason,
  };
}

export function getComponentCreateEditableParts(el: Element, type = getSuggestedComponentType(el)): ComponentMakerEditablePart[] {
  const meta = getInspectorComponentMeta(el);
  const capability = getComponentCapability(meta);
  const parts: ComponentMakerEditablePart[] = [];
  const pushUnique = (part: ComponentMakerEditablePart) => {
    if (!part.value && !part.label) return;
    if (parts.some(item => item.id === part.id || (item.label === part.label && item.value === part.value))) return;
    parts.push(part);
  };

  if (capability?.textSlots?.length) {
    capability.textSlots.forEach(slot => pushUnique(makeEditablePart({
      id: slot.key,
      label: slot.label,
      value: getComponentSlotValues(el, [slot])[slot.key] ?? '',
      type,
    })));
  }
  if (capability?.editableText) {
    pushUnique(makeEditablePart({
      id: 'text',
      label: getSuggestedComponentSlotsByType(type),
      value: getButtonText(el),
      type,
    }));
  }
  if (capability?.childSlots?.length) {
    capability.childSlots.forEach(slot => {
      const value = getComponentSlotValues(el, [slot])[slot.key] ?? '';
      if (!value) return;
      pushUnique(makeEditablePart({
        id: slot.key,
        label: slot.label,
        value,
        type,
        editable: false,
        readonlyReason: '子组件',
      }));
    });
  }

  if (!parts.length) {
    const directText = (getTextContent(el) ?? '').trim();
    if (directText) {
      pushUnique(makeEditablePart({
        id: 'text',
        label: getSuggestedComponentSlotsByType(type),
        value: directText,
        type,
      }));
    }
  }

  if (!parts.length) {
    const candidates: Array<{ id: string; label: string; selector: string; editable: boolean; readonlyReason?: string }> = [
      { id: 'title', label: '标题', selector: '[data-di-slot="title"], .task-title, .card-title, h1, h2, h3', editable: true },
      { id: 'description', label: '说明文', selector: '[data-di-slot="description"], .card-desc, .card-description, p', editable: true },
      { id: 'statusBadge', label: '标签', selector: '[data-di-slot="status"], .status-badge, .badge, .tag, .chip', editable: false, readonlyReason: '子组件' },
    ];
    candidates.forEach(candidate => {
      const target = el.querySelector(candidate.selector);
      const value = (target?.textContent ?? '').trim();
      if (!value) return;
      pushUnique(makeEditablePart({
        id: candidate.id,
        label: candidate.label,
        value,
        type,
        editable: candidate.editable,
        readonlyReason: candidate.readonlyReason,
      }));
    });
  }

  if (!parts.length) {
    const allText = (el.textContent ?? '').trim();
    if (allText) {
      pushUnique(makeEditablePart({
        id: 'content',
        label: '内容',
        value: allText,
        type,
      }));
    }
  }

  return parts;
}

export function getComponentEditablePartsSummary(parts: ComponentMakerEditablePart[]): string {
  const editable = parts.filter(part => part.editable);
  if (editable.length) return editable.map(part => part.label).join('；');
  return parts.length ? parts.map(part => `${part.label}（只读）`).join('；') : '内容';
}

export function getComponentCreateStyleRules(type: string, purpose: string, fallbackGroup: ComponentTypeGroup = 'structure', containerKey?: ComponentContainerKey): string {
  const classification = getComponentTypeClassification(type, fallbackGroup, containerKey);
  return [
    `组件归类：${classification.path}`,
    `使用场景：${purpose.trim() || '用于当前元素复用'}`,
    '使用当前元素的文字、外观、布局、阴影和间距作为组件默认样式',
    'token 优先：能匹配 token 的使用 token，无法匹配的保留自定义值',
    '暂不创建变体',
    '创建后用新组件替换当前元素',
    '不修改业务逻辑',
  ].join('；');
}

export function getComponentMakerSpecDefaults(el: Element): ComponentMakerSpecDraft {
  const meta = getInspectorComponentMeta(el);
  const capability = getComponentCapability(meta);
  const suggestedContainer = getSuggestedComponentContainer(el);
  const suggestedType = getSuggestedComponentCreatePurposeType(el, suggestedContainer);
  const suggestedTypeGroup = getComponentPurposeOption(suggestedType).group;
  const classification = getComponentTypeClassification(suggestedType, suggestedTypeGroup, suggestedContainer).path;
  const editableParts = getComponentCreateEditableParts(el, suggestedType);
  const variantLabel = meta
    ? [
        capability?.variantKind === 'card' ? `展示=${getCardDisplayLabel(meta.variant)}` : `变体=${meta.variant || 'default'}`,
        `状态=${getComponentStateLabel(meta.state)}`,
      ].join('；')
    : 'default';
  return {
    sourceMode: meta ? '已有组件' : '新建组件',
    action: meta ? '新增当前变体' : '创建组件',
    classification: meta ? '' : classification,
    componentName: meta ? getComponentDisplayName(meta) : getComponentNameByType(suggestedType, el, suggestedContainer),
    usage: meta ? '' : getSuggestedComponentPurpose(el),
    editableParts,
    variants: variantLabel,
    slots: editableParts.length ? getComponentEditablePartsSummary(editableParts) : getSuggestedComponentSlots(el),
    styleRules: meta
      ? '沿用当前组件白名单，只开放允许修改的 props、可编辑内容、variant 和 token。'
      : getComponentCreateStyleRules(suggestedType, getSuggestedComponentPurpose(el), suggestedTypeGroup, suggestedContainer),
  };
}
