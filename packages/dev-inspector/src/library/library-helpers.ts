import type { CSSProperties } from 'react';
import { buildColorRoles } from '../color-model';
import { createColorEvidence, discoverUnboundBackgrounds, scanBackgroundReferences, scanProjectColorTokens } from '../color-evidence';
import inspectorTheme from '../tokens/inspector-theme.json';
import { COMPONENT_CAPABILITIES } from '../capabilities';
import type { ComponentCapability } from '../capabilities';
import type {
  DevInspectorComponentMapping,
  DevInspectorComponentPreview,
  DevInspectorComponentPreviewCategory,
  DevInspectorComponentPreviewVariant,
  DevInspectorTokenConfig,
} from '../config';
import { isInsidePanel } from '../dom-target';
import { formatColorDisplay, getContainerStyles, isZeroLengthValue, resolveColorValue } from '../style-values';

export type DesignLibraryTab = 'tokens' | 'components' | 'changes' | 'usage';
export type DesignLibraryTokenUsageFilter = 'all' | 'used' | 'unused' | 'unknown';
export type DesignLibraryCrudAction = 'create' | 'update' | 'delete';
export type LibraryTokenCategory = 'all' | 'background' | 'color' | 'typography' | 'appearance' | 'space' | 'radius' | 'shadow';
export type LibraryTokenItemCategory = Exclude<LibraryTokenCategory, 'all'>;
export type LibraryComponentCategory = 'all' | DevInspectorComponentPreviewCategory;
export type LibraryComponentItemCategory = Exclude<LibraryComponentCategory, 'all'>;

export type LibraryTokenItem = {
  id: string;
  category: LibraryTokenItemCategory;
  categoryLabel: string;
  name: string;
  value: string;
  usage: string;
  status: string;
  preview: 'color' | 'text' | 'appearance' | 'space' | 'radius' | 'shadow';
  previewValue?: string;
  rawValue?: string;
  source?: 'system' | 'custom' | 'draft';
  label?: string;
  origin?: 'project' | 'inspector';
  readOnly?: boolean;
  bindingTargets?: Element[] | null;
  sampleStyle?: CSSProperties;
};

export type LibraryTokenFormDraft = {
  mode: Extract<DesignLibraryCrudAction, 'create' | 'update'>;
  baseId?: string;
  category: LibraryTokenItemCategory;
  name: string;
  label: string;
  value: string;
  usage: string;
  status: string;
};

export type LibraryComponentItem = {
  id: string;
  category: LibraryComponentItemCategory;
  categoryLabel: string;
  type: string;
  label: string;
  summary: string;
  selector: string;
  status: string;
  preview?: DevInspectorComponentPreview;
  mapping?: DevInspectorComponentMapping;
  source?: 'system' | 'mapping' | 'custom' | 'draft';
};

export type LibraryComponentFormDraft = {
  mode: Extract<DesignLibraryCrudAction, 'create' | 'update'>;
  baseId?: string;
  category: LibraryComponentItemCategory;
  type: string;
  label: string;
  summary: string;
  selector: string;
  status: string;
};

export type ComponentImportDraft = {
  type: string;
  label?: string;
  category?: LibraryComponentItemCategory;
  summary?: string;
  selector?: string;
  status?: string;
  variants?: string[];
  sizes?: string[];
  tokenRefs?: string[];
};

export type LibraryComponentSpecDetail = {
  component: LibraryComponentItem;
  variant: DevInspectorComponentPreviewVariant;
  key: string;
  selector: string;
  purpose: string;
  capabilities: string[];
  tokenRefs: string[];
  usageCount: number | null;
};

export const LIBRARY_TOKEN_CATEGORIES: { key: LibraryTokenCategory; label: string }[] = [
  { key: 'background', label: '背景' },
  { key: 'all', label: '全部' },
  { key: 'color', label: '颜色' },
  { key: 'typography', label: '文字' },
  { key: 'appearance', label: '外观' },
  { key: 'space', label: '间距' },
  { key: 'radius', label: '圆角' },
  { key: 'shadow', label: '阴影' },
];

export const LIBRARY_COMPONENT_CATEGORIES: { key: LibraryComponentCategory; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'action', label: '操作' },
  { key: 'display', label: '展示' },
  { key: 'feedback', label: '反馈' },
  { key: 'container', label: '容器' },
  { key: 'form', label: '表单' },
  { key: 'icon', label: '图标' },
  { key: 'custom', label: '自定义' },
];

export const LIBRARY_COMPONENT_LABELS: Record<string, string> = {
  Button: '按钮',
  Icon: '图标',
  Badge: '标签',
  Card: '卡片',
  Form: '表单',
};

export function getLibraryComponentCategory(type: string): LibraryComponentItemCategory {
  const normalized = type.trim().toLowerCase();
  if (normalized.includes('button') || normalized.includes('action')) return 'action';
  if (normalized.includes('badge') || normalized.includes('tag') || normalized.includes('chip')) return 'feedback';
  if (normalized.includes('card') || normalized.includes('text') || normalized.includes('typography')) return 'display';
  if (normalized.includes('form') || normalized.includes('input') || normalized.includes('textarea') || normalized.includes('control')) return 'form';
  if (normalized.includes('icon')) return 'icon';
  if (normalized.includes('container') || normalized.includes('layout') || normalized.includes('section') || normalized.includes('panel')) return 'container';
  return 'custom';
}

export function getLibraryComponentCategoryLabel(category: LibraryComponentItemCategory): string {
  return LIBRARY_COMPONENT_CATEGORIES.find(item => item.key === category)?.label ?? '自定义';
}

export function getLibraryComponentVariantKey(componentId: string, variantId: string): string {
  return `${componentId}::${variantId}`;
}

export function getLibraryComponentVariantPurpose(component: LibraryComponentItem, variant: DevInspectorComponentPreviewVariant): string {
  if (variant.usage) return variant.usage;
  const normalizedType = component.type.trim().toLowerCase();
  const normalizedProps = (variant.propsLabel ?? '').toLowerCase();
  if (normalizedType.includes('button')) {
    if (normalizedProps.includes('primary')) return '主行动、关键提交、确认操作';
    if (normalizedProps.includes('secondary')) return '次级操作、辅助确认、备用入口';
    if (normalizedProps.includes('ghost')) return '低强调操作、工具区动作、弱边界按钮';
    if (normalizedProps.includes('text')) return '轻量文本操作、链接式动作、局部补充入口';
    return '操作触发、表单提交或流程推进';
  }
  if (normalizedType.includes('badge')) return '状态提示、分类标记和结果反馈';
  if (normalizedType.includes('card')) return '信息分组、任务展示和内容承载';
  if (normalizedType.includes('form')) return '信息录入、编辑和提交';
  if (normalizedType.includes('icon')) return '图形化操作入口或状态表达';
  return component.summary || '组件规格展示和复用治理';
}

export function getLibraryComponentVariantCapabilities(component: LibraryComponentItem, variant: DevInspectorComponentPreviewVariant): string[] {
  if (variant.capabilities?.length) return variant.capabilities;
  const capability = COMPONENT_CAPABILITIES[component.type];
  const normalizedType = component.type.trim().toLowerCase();
  const capabilities = new Set<string>();
  if (capability?.variantKind || variant.propsLabel?.includes('variant=')) capabilities.add('变体');
  if (capability?.sizeKind || variant.propsLabel?.includes('size=')) capabilities.add('尺寸');
  if (capability?.statusKind || variant.propsLabel?.includes('status=')) capabilities.add('状态');
  if (capability?.colorKind || variant.propsLabel?.includes('tone=')) capabilities.add('颜色');
  if (capability?.editableText || capability?.textSlots?.length) capabilities.add('文案');
  if (capability?.childSlots?.length) capabilities.add('子项');
  if (normalizedType.includes('button')) {
    capabilities.add('点击');
    capabilities.add('hover');
    capabilities.add('focus-visible');
    capabilities.add('disabled 待接入');
  }
  if (normalizedType.includes('form')) {
    capabilities.add('输入');
    capabilities.add('提交');
  }
  if (!capabilities.size) capabilities.add('预览');
  return Array.from(capabilities);
}

export function getLibraryComponentVariantTokenRefs(component: LibraryComponentItem, variant: DevInspectorComponentPreviewVariant): string[] {
  if (variant.tokenRefs?.length) return variant.tokenRefs;
  const normalizedType = component.type.trim().toLowerCase();
  const normalizedProps = (variant.propsLabel ?? '').toLowerCase();
  const refs = new Set<string>();
  if (normalizedType.includes('button')) {
    refs.add('--radius-control');
    refs.add('--font-size-m');
    if (normalizedProps.includes('size=s')) refs.add('--font-size-s');
    if (normalizedProps.includes('size=l')) refs.add('--font-size-l');
    if (normalizedProps.includes('primary')) refs.add('--color-brand-primary');
    if (normalizedProps.includes('secondary') || normalizedProps.includes('ghost')) refs.add('--color-border-default');
    if (normalizedProps.includes('text')) refs.add('--color-brand-primary');
  } else if (normalizedType.includes('badge')) {
    refs.add('--radius-pill');
    refs.add('--font-size-xs');
  } else if (normalizedType.includes('card')) {
    refs.add('--color-surface');
    refs.add('--color-border-default');
    refs.add('--shadow-card');
  } else if (normalizedType.includes('form')) {
    refs.add('--color-surface');
    refs.add('--color-border-default');
    refs.add('--radius-control');
  } else if (normalizedType.includes('icon')) {
    refs.add('--color-icon-default');
  }
  return Array.from(refs);
}

export function getLibraryTokenItems(
  tokens: DevInspectorTokenConfig,
  _tokenMap: Record<string, string>,
  inspectUsage = false,
): LibraryTokenItem[] {
  const items: LibraryTokenItem[] = [];
  const seen = new Set<string>();
  const add = (item: LibraryTokenItem) => {
    const key = `${item.origin || 'project'}:${item.category}:${item.name}:${item.value}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push(item);
  };

  const evidence = createColorEvidence(document, isInsidePanel);
  const projectRoles = buildColorRoles(tokens.colorPalette, tokens.tokenLabels, scanProjectColorTokens(document));
  const backgroundReferences = scanBackgroundReferences(document);
  projectRoles.forEach(role => add({
    id: `color:${role.token}`, category: (role.group === '背景' || backgroundReferences.has(role.token)) ? 'background' : 'color',
    categoryLabel: (role.group === '背景' || backgroundReferences.has(role.token)) ? '背景' : '颜色', name: role.token, label: role.label,
    value: formatColorDisplay(resolveColorValue(role.value)), rawValue: role.value,
    usage: role.usage, status: role.label === role.token ? '未登记角色名' : '项目角色', preview: 'color', previewValue: resolveColorValue(role.value),
    source: 'system', origin: 'project',
    bindingTargets: inspectUsage ? evidence.usage(role.token, 'project', (role.group === '背景' || backgroundReferences.has(role.token))) : null,
  }));
  type ThemeEntry = { value?: string; label?: string; category?: string; usage: string; typographySource?: string };
  const theme = inspectorTheme.tokens as Record<string, ThemeEntry>;
  const themeValue = (name: string, seen = new Set<string>()): string => {
    if (seen.has(name)) return '';
    seen.add(name);
    const entry = theme[name];
    if (!entry) return '';
    if (entry.typographySource) {
      const [level, field] = entry.typographySource.split('.');
      return tokens.inspectorTypography[level as keyof typeof tokens.inspectorTypography]?.[field as 'color'] || '';
    }
    const ref = entry.value?.match(/^var\((--[\w-]+)\)$/)?.[1];
    return ref ? themeValue(ref, seen) : entry.value || '';
  };
  Object.entries(theme).filter(([, entry]) => entry.category === 'background').forEach(([token, entry]) => {
    const value = themeValue(token);
    add({ id: `inspector:${token}`, category: 'background', categoryLabel: '背景', name: token,
      label: entry.label || entry.usage, value: formatColorDisplay(resolveColorValue(value)), rawValue: value,
      usage: entry.usage, status: token.includes('compat') ? '兼容值 · 未归类' : '工具主题',
      preview: 'color', previewValue: value, source: 'system', origin: 'inspector', readOnly: true,
      bindingTargets: inspectUsage ? evidence.usage(token, 'inspector', true) : null });
  });
  discoverUnboundBackgrounds(document).forEach(asset => add({
    id: `unbound:${asset.origin}:${asset.value}`, category: 'background', categoryLabel: '背景',
    name: asset.value, label: asset.value === 'transparent' ? '透明（无背景）' : asset.value.toLowerCase() === 'currentcolor' ? '跟随文字色背景' : /gradient\(|url\(/i.test(asset.value) ? '复合背景' : '未绑定背景',
    value: formatColorDisplay(asset.value), rawValue: asset.value,
    usage: asset.selectors.join(' / '), status: asset.value === 'transparent' ? '空值' : /gradient\(|url\(/i.test(asset.value) ? '复合背景 · 引用需复核' : '未绑定',
    preview: 'color', previewValue: asset.value, source: 'custom', origin: asset.origin, readOnly: true, bindingTargets: null,
  }));

  (tokens.typographyStyles ?? []).forEach(style => add({
    id: `typography-style:${style.key}`,
    category: 'typography',
    categoryLabel: '文字',
    name: style.key,
    label: style.label,
    value: `${style.value} / ${style.fontWeight}`,
    rawValue: style.value,
    usage: style.usage || style.label,
    status: '系统 token',
    preview: 'text',
    previewValue: style.color,
    sampleStyle: { fontSize: style.value, fontWeight: style.fontWeight, color: resolveColorValue(style.color) },
    source: 'system',
  }));

  tokens.typographyTokens.forEach(token => add({
    id: `typography-token:${token.key}`,
    category: 'typography',
    categoryLabel: '文字',
    name: token.key,
    label: token.label,
    value: `${token.fontSize} / ${token.fontWeight}`,
    rawValue: token.fontSize,
    usage: token.usage || token.label,
    status: '系统 token',
    preview: 'text',
    previewValue: token.color,
    sampleStyle: { fontSize: token.fontSize, fontWeight: token.fontWeight, color: resolveColorValue(token.color) },
    source: 'system',
  }));

  getContainerStyles(tokens).forEach(style => add({
    id: `appearance:${style.key}`,
    category: 'appearance',
    categoryLabel: '外观',
    name: style.key,
    label: style.label,
    value: `${style.backgroundVar || formatColorDisplay(style.backgroundColor)} / ${style.borderWidth} / ${style.borderStyle} / ${style.borderRadius}`,
    rawValue: style.backgroundColor,
    usage: style.usage || style.label,
    status: '系统 token',
    preview: 'appearance',
    previewValue: style.borderColor || style.backgroundColor,
    sampleStyle: {
      backgroundColor: resolveColorValue(style.backgroundColor),
      borderColor: resolveColorValue(style.borderColor),
      borderWidth: style.borderWidth,
      borderStyle: style.borderStyle,
      borderRadius: style.borderRadius,
    },
    source: 'system',
  }));

  tokens.spaceSteps.filter(step => !isZeroLengthValue(step.val)).forEach(step => add({
    id: `space:${step.label}:${step.val}`,
    category: 'space',
    categoryLabel: '间距',
    name: step.label,
    value: step.val,
    rawValue: step.val,
    usage: step.size || '空值 / 无间距',
    status: '系统 token',
    preview: 'space',
    source: 'system',
  }));

  tokens.radiusPresets.filter(radius => !isZeroLengthValue(radius.value)).forEach(radius => add({
    id: `radius:${radius.label}:${radius.value}`,
    category: 'radius',
    categoryLabel: '圆角',
    name: radius.token || radius.label,
    label: radius.label,
    value: radius.value,
    rawValue: radius.value,
    usage: radius.sub || '无圆角',
    status: '系统 token',
    preview: 'radius',
    source: 'system',
  }));

  tokens.shadowTokens.forEach(shadow => add({
    id: `shadow:${shadow.cssVar || shadow.label}`,
    category: 'shadow',
    categoryLabel: '阴影',
    name: shadow.cssVar || shadow.label,
    label: shadow.label,
    value: shadow.value,
    rawValue: shadow.value,
    usage: shadow.usage,
    status: '系统 token',
    preview: 'shadow',
    source: 'system',
  }));

  return items;
}

export const LIBRARY_TOKEN_USAGE_PROPS: Record<LibraryTokenItemCategory, string[]> = {
  background: ['background-color'],
  color: ['color', 'background-color', 'border-color'],
  typography: ['font-size'],
  appearance: ['background-color', 'border-color', 'border-radius'],
  space: ['padding-top', 'padding-right', 'padding-bottom', 'padding-left', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'gap'],
  radius: ['border-radius'],
  shadow: ['box-shadow'],
};

export function getLibraryTokenUsageTargets(item: LibraryTokenItem): Element[] | null {
  if (item.category === 'color' || item.category === 'background') return item.bindingTargets ?? null;
  // A compound preset cannot be verified by matching its background alone.
  if (item.category === 'appearance') return null;
  if (!item.rawValue || item.rawValue.includes('var(')) return null;
  const needle = item.rawValue.trim();
  if (!needle || needle === 'transparent') return null;

  const props = LIBRARY_TOKEN_USAGE_PROPS[item.category] ?? [];
  const targets: Element[] = [];
  if (typeof document === 'undefined') return targets;
  document.querySelectorAll('body *').forEach(el => {
    if (isInsidePanel(el)) return;
    const cs = getComputedStyle(el);
    if (props.some(prop => {
      const value = cs.getPropertyValue(prop).trim();
      const normalized = value;
      return normalized === needle;
    })) targets.push(el);
  });
  return targets;
}

export function countLibraryTokenUsage(item: LibraryTokenItem): number | null {
  return getLibraryTokenUsageTargets(item)?.length ?? null;
}

export function getComponentCapabilitySummary(type: string, capability: ComponentCapability): string {
  const parts = [
    capability.editableText ? '文案' : '',
    capability.variantKind ? (capability.variantKind === 'card' ? '展示' : '变体') : '',
    capability.sizeKind ? '尺寸' : '',
    capability.colorKind ? '颜色' : '',
    capability.statusKind ? '状态' : '',
    capability.textSlots?.length ? '可编辑内容' : '',
    capability.childSlots?.length ? '子组件入口' : '',
  ].filter(Boolean);
  return parts.join(' / ') || `${type} 识别`;
}
