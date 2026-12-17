import { useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Component as ComponentIcon, Library as LibraryIcon, Lock, Upload, WandSparkles, X } from 'lucide-react';
import { LibraryTokenPreview } from '../LibraryTokenPreview';
import { COMPONENT_CAPABILITIES } from '../capabilities';
import type {
  DevInspectorComponentMapping,
  DevInspectorComponentPreview,
  DevInspectorComponentPreviewVariant,
  DevInspectorTokenConfig,
} from '../config';
import type { LocalDraftEntry } from '../drafts';
import {
  BADGE_SIZE_OPTIONS,
  BADGE_STATUS_OPTIONS,
  BUTTON_SIZE_OPTIONS,
  BUTTON_VARIANT_OPTIONS,
  CARD_VARIANT_OPTIONS,
  ICON_COLOR_OPTIONS,
  ICON_SIZE_OPTIONS,
} from '../component-mutations';
import {
  LIBRARY_COMPONENT_CATEGORIES,
  LIBRARY_COMPONENT_LABELS,
  LIBRARY_TOKEN_CATEGORIES,
  countLibraryTokenUsage,
  getComponentCapabilitySummary,
  getLibraryComponentCategory,
  getLibraryComponentCategoryLabel,
  getLibraryComponentVariantCapabilities,
  getLibraryComponentVariantKey,
  getLibraryComponentVariantPurpose,
  getLibraryComponentVariantTokenRefs,
  getLibraryTokenItems,
  getLibraryTokenUsageTargets,
} from './library-helpers';
import type {
  ComponentImportDraft,
  DesignLibraryCrudAction,
  DesignLibraryTab,
  DesignLibraryTokenUsageFilter,
  LibraryComponentCategory,
  LibraryComponentFormDraft,
  LibraryComponentItem,
  LibraryComponentItemCategory,
  LibraryComponentSpecDetail,
  LibraryTokenCategory,
  LibraryTokenFormDraft,
  LibraryTokenItem,
  LibraryTokenItemCategory,
} from './library-helpers';

export type LibraryShellProps = {
  /** Increments when the toolbar asks to change this component's spec; opens the spec detail. */
  specRequest?: number;
  specComponentType?: string;
  libraryOpen: boolean;
  libraryWorkbenchOpen: boolean;
  onLibraryOpenChange: (open: boolean) => void;
  onLibraryWorkbenchOpenChange: (open: boolean) => void;
  onCloseComponentCreate: () => void;
  tokens: DevInspectorTokenConfig;
  tokenMap: Record<string, string>;
  componentMappings: DevInspectorComponentMapping[];
  componentPreviews: DevInspectorComponentPreview[];
  fallbackTokenValue: string;
  localDraftEntries: LocalDraftEntry[];
  localDraftChangeCount: number;
  hasSharedDrafts: boolean;
  submitMsg: string;
  onSetSubmitMsg: (msg: string) => void;
  onRecordCrudChange: (params: {
    resource: 'token' | 'component';
    action: DesignLibraryCrudAction;
    name: string;
    from: string;
    val: string;
  }) => void;
  onSelectElement: (el: Element) => void;
  onSubmitToAi: () => void;
  onResetLocalDraftChange: (key: string, prop: string) => void;
  onDeleteLocalDraft: (key: string) => void;
  getChangeLabel: (prop: string) => string;
  formatStoredChangeRecordValue: (prop: string, value: string) => string;
  copyTextToClipboard: (text: string) => Promise<boolean>;
  onDebugAiPrompt: (prompt: string, source: 'plugin') => void;
  renderSubmitLabel: (submitMsg: string) => ReactNode;
};

export function LibraryShell({
  specRequest = 0,
  specComponentType,
  libraryOpen,
  libraryWorkbenchOpen,
  onLibraryOpenChange,
  onLibraryWorkbenchOpenChange,
  onCloseComponentCreate,
  tokens,
  tokenMap,
  componentMappings,
  componentPreviews,
  fallbackTokenValue,
  localDraftEntries,
  localDraftChangeCount,
  hasSharedDrafts,
  submitMsg,
  onSetSubmitMsg,
  onRecordCrudChange,
  onSelectElement,
  onSubmitToAi,
  onResetLocalDraftChange,
  onDeleteLocalDraft,
  getChangeLabel,
  formatStoredChangeRecordValue,
  copyTextToClipboard,
  onDebugAiPrompt,
  renderSubmitLabel,
}: LibraryShellProps) {
  const [libraryTab, setLibraryTab] = useState<DesignLibraryTab>('tokens');
  const [libraryTokenView, setLibraryTokenView] = useState<'preview' | 'details'>('preview');
  const [libraryTokenCategory, setLibraryTokenCategory] = useState<LibraryTokenCategory>('all');
  const [libraryComponentCategory, setLibraryComponentCategory] = useState<LibraryComponentCategory>('all');
  const [libraryTokenUsageFilter, setLibraryTokenUsageFilter] = useState<DesignLibraryTokenUsageFilter>('all');
  const [librarySearch, setLibrarySearch] = useState('');
  const [libraryOrigin, setLibraryOrigin] = useState<'all' | 'project' | 'inspector'>('project');
  const [selectedLibraryTokenId, setSelectedLibraryTokenId] = useState('');
  const [selectedLibraryComponentId, setSelectedLibraryComponentId] = useState('');
  const [selectedLibraryComponentVariantId, setSelectedLibraryComponentVariantId] = useState('');
  const [libraryTokenForm, setLibraryTokenForm] = useState<LibraryTokenFormDraft | null>(null);
  const [libraryComponentForm, setLibraryComponentForm] = useState<LibraryComponentFormDraft | null>(null);
  const [libraryComponentImportOpen, setLibraryComponentImportOpen] = useState(false);
  const [libraryComponentImportMsg, setLibraryComponentImportMsg] = useState('');
  const [libraryCustomTokens, setLibraryCustomTokens] = useState<LibraryTokenItem[]>([]);
  const [libraryTokenOverrides, setLibraryTokenOverrides] = useState<Record<string, Partial<LibraryTokenItem>>>({});
  const [libraryDeletedTokenIds, setLibraryDeletedTokenIds] = useState<Record<string, string>>({});
  const [libraryCustomComponents, setLibraryCustomComponents] = useState<LibraryComponentItem[]>([]);
  const [libraryComponentOverrides, setLibraryComponentOverrides] = useState<Record<string, Partial<LibraryComponentItem>>>({});
  const [libraryDeletedComponentIds, setLibraryDeletedComponentIds] = useState<Record<string, string>>({});

  function getLibraryTokenPreviewKind(category: LibraryTokenItemCategory): LibraryTokenItem['preview'] {
    if (category === 'typography') return 'text';
    if (category === 'radius') return 'radius';
    if (category === 'shadow') return 'shadow';
    if (category === 'space') return 'space';
    if (category === 'appearance') return 'appearance';
    return 'color';
  }

  function getLibraryTokenCategoryLabel(category: LibraryTokenItemCategory): string {
    return LIBRARY_TOKEN_CATEGORIES.find(item => item.key === category)?.label ?? category;
  }

  function formatLibraryTokenSummary(item: Pick<LibraryTokenItem, 'categoryLabel' | 'name' | 'label' | 'value' | 'usage' | 'status'>): string {
    return `${item.categoryLabel} / ${item.label || item.name} / ${item.name} / ${item.value} / ${item.usage || '未登记用途'} / ${item.status}`;
  }

  function buildLibraryTokenItemFromForm(form: LibraryTokenFormDraft): LibraryTokenItem {
    const categoryLabel = getLibraryTokenCategoryLabel(form.category);
    const original = libraryTokenItems.find(item => item.id === form.baseId);
    const unchangedValue = original?.category === form.category && (original.rawValue || original.value) === form.value.trim();
    return {
      id: form.baseId || `draft-token:${Date.now()}:${form.name}`,
      category: form.category,
      categoryLabel,
      name: form.name.trim(),
      label: form.label.trim() || form.name.trim(),
      bindingTargets: null,
      value: unchangedValue ? original.value : form.value.trim(),
      rawValue: unchangedValue ? original.rawValue : form.value.trim(),
      usage: form.usage.trim() || '未登记用途',
      status: form.status.trim() || (form.mode === 'create' ? '新增草稿' : '编辑草稿'),
      preview: getLibraryTokenPreviewKind(form.category),
      previewValue: unchangedValue ? original.previewValue : form.value.trim(),
      sampleStyle: unchangedValue ? original.sampleStyle : undefined,
      source: 'draft',
    };
  }

  function openLibraryTokenCreate() {
    const fallbackValue = fallbackTokenValue;
    setLibraryTokenForm({
      mode: 'create',
      category: 'color',
      name: '--color-custom',
      label: '',
      value: fallbackValue,
      usage: '用于当前页面样式',
      status: '新增草稿',
    });
  }

  function openLibraryTokenEdit(item: LibraryTokenItem) {
    if (item.readOnly) return;
    setSelectedLibraryTokenId(item.id);
    setLibraryTokenForm({
      mode: 'update',
      baseId: item.id,
      category: item.category,
      name: item.name,
      label: item.label || '',
      value: item.rawValue || item.value,
      usage: item.usage,
      status: item.status.includes('草稿') ? item.status : '编辑草稿',
    });
  }

  function submitLibraryTokenForm() {
    if (!libraryTokenForm) return;
    const nextItem = buildLibraryTokenItemFromForm(libraryTokenForm);
    if (!nextItem.name || !nextItem.value) return;
    if (libraryTokenForm.mode === 'create') {
      setLibraryCustomTokens(prev => [nextItem, ...prev]);
      setSelectedLibraryTokenId(nextItem.id);
      onRecordCrudChange({
        resource: 'token',
        action: 'create',
        name: nextItem.name,
        from: '未登记',
        val: formatLibraryTokenSummary(nextItem),
      });
    } else {
      setLibraryTokenOverrides(prev => ({ ...prev, [nextItem.id]: { ...nextItem, status: '编辑草稿', source: 'draft' } }));
      setSelectedLibraryTokenId(nextItem.id);
      const original = libraryTokenItems.find(item => item.id === nextItem.id);
      onRecordCrudChange({
        resource: 'token',
        action: 'update',
        name: nextItem.name,
        from: original ? formatLibraryTokenSummary(original) : '未登记',
        val: formatLibraryTokenSummary({ ...nextItem, status: '编辑草稿' }),
      });
    }
    setLibraryTokenForm(null);
  }

  function deleteLibraryToken(item: LibraryTokenItem) {
    if (item.readOnly) return;
    const usageCount = countLibraryTokenUsage(item);
    const deleteHint = usageCount === null
      ? '删除草稿（使用情况无法统计，需 AI 复核）'
      : usageCount > 0
        ? `删除草稿（${usageCount} 处使用，需先替换）`
        : '删除草稿（未使用）';
    if (item.source === 'draft') {
      setLibraryCustomTokens(prev => prev.filter(token => token.id !== item.id));
    } else {
      setLibraryDeletedTokenIds(prev => ({ ...prev, [item.id]: deleteHint }));
    }
    if (selectedLibraryTokenId === item.id) setSelectedLibraryTokenId('');
    onRecordCrudChange({
      resource: 'token',
      action: 'delete',
      name: item.name,
      from: formatLibraryTokenSummary(item),
      val: `${item.name} / ${deleteHint}`,
    });
  }

  function focusLibraryTokenUsage(item: LibraryTokenItem) {
    if (item.origin === 'inspector') return;
    setSelectedLibraryTokenId(item.id);
    const targets = getLibraryTokenUsageTargets(item);
    if (targets === null) {
      onSetSubmitMsg('该 token 暂无法统计使用');
      setTimeout(() => onSetSubmitMsg(''), 1800);
      return;
    }
    const target = targets[0];
    if (!target) {
      onSetSubmitMsg('当前页面未使用该 token');
      setTimeout(() => onSetSubmitMsg(''), 1800);
      return;
    }
    onLibraryWorkbenchOpenChange(false);
    onLibraryOpenChange(false);
    onCloseComponentCreate();
    target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
    onSelectElement(target);
    onSetSubmitMsg(`已定位 1 / ${targets.length}`);
    setTimeout(() => onSetSubmitMsg(''), 1800);
  }

  function formatLibraryComponentSummary(item: Pick<LibraryComponentItem, 'categoryLabel' | 'type' | 'label' | 'summary' | 'selector' | 'status'>): string {
    return `${item.label} / ${item.type} / ${item.categoryLabel} / ${item.summary || '未登记能力'} / ${item.selector || '未登记 selector'} / ${item.status}`;
  }

  function openLibraryComponentCreate() {
    setLibraryComponentImportOpen(false);
    setLibraryComponentForm({
      mode: 'create',
      category: libraryComponentCategory === 'all' ? 'custom' : libraryComponentCategory,
      type: 'Custom',
      label: '自定义组件',
      summary: '待补能力',
      selector: '.custom-component',
      status: '新增草稿',
    });
  }

  function openLibraryComponentEdit(item: LibraryComponentItem) {
    setLibraryComponentImportOpen(false);
    setSelectedLibraryComponentId(item.id);
    setLibraryComponentForm({
      mode: 'update',
      baseId: item.id,
      category: item.category,
      type: item.type,
      label: item.label,
      summary: item.summary,
      selector: item.selector,
      status: item.status.includes('草稿') ? item.status : '编辑草稿',
    });
  }

  function normalizeComponentImportDraft(raw: ComponentImportDraft): LibraryComponentFormDraft {
    const type = String(raw.type || '').trim() || 'Custom';
    const category = raw.category || getLibraryComponentCategory(type);
    const variantText = Array.isArray(raw.variants) && raw.variants.length ? `变体：${raw.variants.join(' / ')}` : '';
    const sizeText = Array.isArray(raw.sizes) && raw.sizes.length ? `尺寸：${raw.sizes.join(' / ')}` : '';
    const tokenText = Array.isArray(raw.tokenRefs) && raw.tokenRefs.length ? `Token：${raw.tokenRefs.join(' / ')}` : '';
    return {
      mode: 'create',
      category,
      type,
      label: String(raw.label || LIBRARY_COMPONENT_LABELS[type] || type).trim(),
      summary: String(raw.summary || [variantText, sizeText, tokenText].filter(Boolean).join('；') || '导入组件草稿').trim(),
      selector: String(raw.selector || `.${type.toLowerCase()}`).trim(),
      status: String(raw.status || '导入草稿').trim(),
    };
  }

  function submitImportedLibraryComponents(drafts: ComponentImportDraft[]) {
    const normalized = drafts.map(normalizeComponentImportDraft);
    const nextItems: LibraryComponentItem[] = normalized.map((form, index) => ({
      id: `draft-component-import:${Date.now()}:${index}:${form.type}`,
      category: form.category,
      categoryLabel: getLibraryComponentCategoryLabel(form.category),
      type: form.type,
      label: form.label,
      summary: form.summary,
      selector: form.selector,
      status: form.status,
      source: 'draft',
    }));
    if (!nextItems.length) {
      setLibraryComponentImportMsg('没有识别到组件');
      setTimeout(() => setLibraryComponentImportMsg(''), 1800);
      return;
    }
    setLibraryCustomComponents(prev => [...nextItems, ...prev]);
    setSelectedLibraryComponentId(nextItems[0].id);
    nextItems.forEach(item => {
      onRecordCrudChange({
        resource: 'component',
        action: 'create',
        name: item.type,
        from: '未登记',
        val: formatLibraryComponentSummary(item),
      });
    });
    setLibraryComponentImportMsg(`已导入 ${nextItems.length} 个组件草稿`);
    setTimeout(() => setLibraryComponentImportMsg(''), 2200);
  }

  async function handleComponentImportFile(file: File | null) {
    if (!file) return;
    try {
      const content = await file.text();
      const parsed = JSON.parse(content) as { components?: ComponentImportDraft[] } | ComponentImportDraft[];
      const drafts = Array.isArray(parsed) ? parsed : parsed.components ?? [];
      submitImportedLibraryComponents(drafts);
    } catch {
      setLibraryComponentImportMsg('JSON 解析失败');
      setTimeout(() => setLibraryComponentImportMsg(''), 1800);
    }
  }

  function copyComponentLibraryImportPrompt() {
    const prompt = [
      '请为当前项目生成 DevInspector 组件库接入草稿。',
      '',
      '目标：',
      '1. 扫描现有组件源码，识别组件 type、中文 label、selector、变体、尺寸和 tokenRefs。',
      '2. 优先使用 data-component / registry / 稳定 class；不确定项标为“待确认”。',
      '3. 把识别规则写入 src/dev-inspector.config.ts 的 componentMappings；未人工确认前 status 必须是 pending。',
      '4. 能提供真实 React 预览时，再补 componentPreviews；不要建立第二份 JSON 数据源。',
      '',
      '配置格式：',
      'componentMappings: [',
      '  {',
      '    id: "button",',
      '    type: "Button",',
      '    label: "按钮",',
      '    category: "action",',
      '    selector: ".button, [data-component=\\"Button\\"]",',
      '    status: "pending",',
      '    tokenRefs: ["--color-brand-primary"],',
      '  },',
      '],',
      '',
      '约束：请修改源码层接入，不要直接改 dist 产物。',
    ].join('\n');
    onDebugAiPrompt(prompt, 'plugin');
    copyTextToClipboard(prompt)
      .then(copied => {
        setLibraryComponentImportMsg(copied ? '接入提示已复制' : '复制失败');
        setTimeout(() => setLibraryComponentImportMsg(''), copied ? 2200 : 1800);
      })
      .catch(() => {
        setLibraryComponentImportMsg('复制失败');
        setTimeout(() => setLibraryComponentImportMsg(''), 1800);
      });
  }

  function submitLibraryComponentForm() {
    if (!libraryComponentForm) return;
    const category = libraryComponentForm.category || getLibraryComponentCategory(libraryComponentForm.type);
    const nextItem: LibraryComponentItem = {
      id: libraryComponentForm.baseId || `draft-component:${Date.now()}:${libraryComponentForm.type}`,
      category,
      categoryLabel: getLibraryComponentCategoryLabel(category),
      type: libraryComponentForm.type.trim() || 'Custom',
      label: libraryComponentForm.label.trim() || libraryComponentForm.type.trim() || '自定义组件',
      summary: libraryComponentForm.summary.trim() || '待补能力',
      selector: libraryComponentForm.selector.trim() || '未登记 selector',
      status: libraryComponentForm.status.trim() || (libraryComponentForm.mode === 'create' ? '新增草稿' : '编辑草稿'),
      source: 'draft',
    };
    if (libraryComponentForm.mode === 'create') {
      setLibraryCustomComponents(prev => [nextItem, ...prev]);
      setSelectedLibraryComponentId(nextItem.id);
      onRecordCrudChange({
        resource: 'component',
        action: 'create',
        name: nextItem.type,
        from: '未登记',
        val: formatLibraryComponentSummary(nextItem),
      });
    } else {
      setLibraryComponentOverrides(prev => ({ ...prev, [nextItem.id]: { ...nextItem, status: '编辑草稿', source: 'draft' } }));
      setSelectedLibraryComponentId(nextItem.id);
      const original = componentLibraryItems.find(item => item.id === nextItem.id);
      onRecordCrudChange({
        resource: 'component',
        action: 'update',
        name: nextItem.type,
        from: original ? formatLibraryComponentSummary(original) : '未登记',
        val: formatLibraryComponentSummary({ ...nextItem, status: '编辑草稿' }),
      });
    }
    setLibraryComponentForm(null);
  }

  function deleteLibraryComponent(item: LibraryComponentItem) {
    const deleteHint = item.source === 'draft' ? '删除新增草稿' : '删除规格草稿（不删除源码组件）';
    if (item.source === 'draft') {
      setLibraryCustomComponents(prev => prev.filter(component => component.id !== item.id));
    } else {
      setLibraryDeletedComponentIds(prev => ({ ...prev, [item.id]: deleteHint }));
    }
    if (selectedLibraryComponentId === item.id) setSelectedLibraryComponentId('');
    onRecordCrudChange({
      resource: 'component',
      action: 'delete',
      name: item.type,
      from: formatLibraryComponentSummary(item),
      val: `${item.type} / ${deleteHint}`,
    });
  }

  function confirmLibraryComponentMapping(item: LibraryComponentItem) {
    const mapping = item.mapping;
    if (!mapping || mapping.status !== 'pending') return;
    const nextItem = {
      ...item,
      status: '确认草稿',
      mapping: { ...mapping, status: 'confirmed' as const },
      source: 'draft' as const,
    };
    setLibraryComponentOverrides(prev => ({ ...prev, [item.id]: nextItem }));
    onRecordCrudChange({
      resource: 'component',
      action: 'update',
      name: mapping.type,
      from: `${mapping.id} / pending / ${mapping.selector}`,
      val: `${mapping.id} / confirmed / ${mapping.selector}；写回 src/dev-inspector.config.ts 的 componentMappings，不新建 JSON 数据源`,
    });
  }

  // The retained property panel still renders when the selected object changes.
  // Only scan the host for library assets when the library can display them.
  const baseLibraryTokenItems = libraryOpen || libraryWorkbenchOpen ? getLibraryTokenItems(tokens, tokenMap, true) : [];
  const libraryTokenItems = [
    ...baseLibraryTokenItems
      .filter(item => !libraryDeletedTokenIds[item.id])
      .map(item => libraryTokenOverrides[item.id] ? { ...item, ...libraryTokenOverrides[item.id] } : item),
    ...libraryCustomTokens,
  ].filter(item => libraryOrigin === 'all' || (item.origin || 'project') === libraryOrigin);
  const normalizedLibrarySearch = librarySearch.trim().toLowerCase();
  const filteredLibraryTokenItems = libraryTokenItems.filter(item => {
    const matchesCategory = libraryTokenCategory === 'all' || item.category === libraryTokenCategory;
    if (!matchesCategory) return false;
    const usageCount = countLibraryTokenUsage(item);
    if (libraryTokenUsageFilter === 'used' && !(usageCount !== null && usageCount > 0)) return false;
    if (libraryTokenUsageFilter === 'unused' && usageCount !== 0) return false;
    if (libraryTokenUsageFilter === 'unknown' && usageCount !== null) return false;
    if (!normalizedLibrarySearch) return true;
    return [
      item.name,
      item.label || '',
      item.value,
      item.usage,
      item.status,
      item.categoryLabel,
    ].some(value => value.toLowerCase().includes(normalizedLibrarySearch));
  });
  const visibleLibraryTokenItems = filteredLibraryTokenItems.slice(0, 80);
  const libraryTokenCategoryCounts = LIBRARY_TOKEN_CATEGORIES.reduce<Record<LibraryTokenCategory, number>>((acc, category) => {
    acc[category.key] = category.key === 'all'
      ? libraryTokenItems.length
      : libraryTokenItems.filter(item => item.category === category.key).length;
    return acc;
  }, {} as Record<LibraryTokenCategory, number>);
  const selectedLibraryToken = filteredLibraryTokenItems.find(item => item.id === selectedLibraryTokenId) ?? visibleLibraryTokenItems[0] ?? null;
  const componentPreviewByType = new Map(
    componentPreviews.map(preview => [preview.type.trim().toLowerCase(), preview]),
  );
  const componentMappingByType = new Map(
    componentMappings.map(mapping => [mapping.type.trim().toLowerCase(), mapping]),
  );
  const getComponentMappingStatusLabel = (mapping?: DevInspectorComponentMapping) => {
    if (!mapping) return '';
    return mapping.status === 'confirmed' ? '映射已确认' : '映射待确认';
  };
  const systemComponentTypes = new Set(Object.keys(COMPONENT_CAPABILITIES).map(type => type.toLowerCase()));
  const previewComponentTypes = new Set(componentPreviews.map(preview => preview.type.trim().toLowerCase()));
  const buildLibraryComponentItemFromPreview = (preview: DevInspectorComponentPreview): LibraryComponentItem => {
    const type = preview.type.trim() || 'Custom';
    const mapping = componentMappingByType.get(type.toLowerCase());
    const category = preview.category ?? mapping?.category ?? getLibraryComponentCategory(type);
    return {
      id: `component-preview:${type}`,
      category,
      categoryLabel: getLibraryComponentCategoryLabel(category),
      type: mapping?.type || type,
      label: mapping?.label || preview.label || LIBRARY_COMPONENT_LABELS[type] || type,
      summary: mapping?.summary || preview.summary || '真实组件预览',
      selector: mapping?.selector || preview.selector || `真实组件 ${type}`,
      status: getComponentMappingStatusLabel(mapping) || preview.status || '真实组件',
      preview,
      mapping,
      source: 'system',
    };
  };
  const buildLibraryComponentItemFromMapping = (mapping: DevInspectorComponentMapping): LibraryComponentItem => {
    const type = mapping.type.trim() || 'Custom';
    const category = mapping.category ?? getLibraryComponentCategory(type);
    return {
      id: `component-mapping:${mapping.id}`,
      category,
      categoryLabel: getLibraryComponentCategoryLabel(category),
      type,
      label: mapping.label || LIBRARY_COMPONENT_LABELS[type] || type,
      summary: mapping.summary || '项目组件映射',
      selector: mapping.selector,
      status: getComponentMappingStatusLabel(mapping),
      mapping,
      source: 'mapping',
    };
  };
  const componentLibraryItems: LibraryComponentItem[] = [
    ...Object.entries(COMPONENT_CAPABILITIES)
      .map(([type, capability]) => {
        const id = `component:${type}`;
        const registeredPreview = componentPreviewByType.get(type.toLowerCase());
        const mapping = componentMappingByType.get(type.toLowerCase());
        const category = registeredPreview?.category ?? mapping?.category ?? getLibraryComponentCategory(type);
        const item: LibraryComponentItem = {
          id,
          category,
          categoryLabel: getLibraryComponentCategoryLabel(category),
          type,
          label: mapping?.label || registeredPreview?.label || LIBRARY_COMPONENT_LABELS[type] || type,
          summary: mapping?.summary || registeredPreview?.summary || getComponentCapabilitySummary(type, capability),
          selector: mapping?.selector || registeredPreview?.selector || (type === 'Icon' ? 'svg.lucide' : `.${type.toLowerCase()}, [data-component="${type}"]`),
          status: getComponentMappingStatusLabel(mapping) || registeredPreview?.status || '已接入',
          preview: registeredPreview,
          mapping,
          source: 'system',
        };
        return libraryComponentOverrides[id] ? { ...item, ...libraryComponentOverrides[id] } : item;
      })
      .filter(item => !libraryDeletedComponentIds[item.id]),
    ...componentPreviews
      .filter(preview => !systemComponentTypes.has(preview.type.trim().toLowerCase()))
      .map(preview => {
        const item = buildLibraryComponentItemFromPreview(preview);
        return libraryComponentOverrides[item.id] ? { ...item, ...libraryComponentOverrides[item.id] } : item;
      })
      .filter(item => !libraryDeletedComponentIds[item.id]),
    ...componentMappings
      .filter(mapping => {
        const type = mapping.type.trim().toLowerCase();
        return !systemComponentTypes.has(type) && !previewComponentTypes.has(type);
      })
      .map(buildLibraryComponentItemFromMapping)
      .map(item => libraryComponentOverrides[item.id] ? { ...item, ...libraryComponentOverrides[item.id] } : item)
      .filter(item => !libraryDeletedComponentIds[item.id]),
    ...libraryCustomComponents,
  ];
  const filteredLibraryComponentItems = componentLibraryItems.filter(item => {
    const matchesCategory = libraryComponentCategory === 'all' || item.category === libraryComponentCategory;
    if (!matchesCategory) return false;
    if (!normalizedLibrarySearch) return true;
    return [item.type, item.label, item.categoryLabel, item.summary, item.selector, item.status]
      .some(value => value.toLowerCase().includes(normalizedLibrarySearch));
  });
  const filteredLibraryComponentSpecCount = filteredLibraryComponentItems.reduce((count, item) =>
    count + (item.preview?.variants.length || 1),
  0);
  const libraryComponentCategoryCounts = LIBRARY_COMPONENT_CATEGORIES.reduce<Record<LibraryComponentCategory, number>>((acc, category) => {
    acc[category.key] = category.key === 'all'
      ? componentLibraryItems.length
      : componentLibraryItems.filter(item => item.category === category.key).length;
    return acc;
  }, {} as Record<LibraryComponentCategory, number>);
  const selectedLibraryComponent = componentLibraryItems.find(item => item.id === selectedLibraryComponentId)
    ?? filteredLibraryComponentItems[0]
    ?? null;
  const selectedLibraryComponentVariant = selectedLibraryComponent?.preview?.variants.find(variant =>
    getLibraryComponentVariantKey(selectedLibraryComponent.id, variant.id) === selectedLibraryComponentVariantId,
  ) ?? selectedLibraryComponent?.preview?.variants[0] ?? null;
  const selectedLibraryComponentSpecKey = selectedLibraryComponent && selectedLibraryComponentVariant
    ? getLibraryComponentVariantKey(selectedLibraryComponent.id, selectedLibraryComponentVariant.id)
    : '';
  const getLibraryComponentSpecSelector = (component: LibraryComponentItem, variant: DevInspectorComponentPreviewVariant) =>
    variant.selector?.trim() || component.selector.trim();
  const countLibraryComponentSelectorUsage = (selector: string): number | null => {
    const normalizedSelector = selector.trim();
    if (!normalizedSelector || normalizedSelector.startsWith('真实组件') || normalizedSelector === '未登记 selector') return null;
    try {
      return Array.from(document.querySelectorAll(normalizedSelector))
        .filter(element => !element.closest('.di-panel'))
        .length;
    } catch {
      return null;
    }
  };
  const selectedLibraryComponentSpec: LibraryComponentSpecDetail | null = selectedLibraryComponent && selectedLibraryComponentVariant
    ? {
        component: selectedLibraryComponent,
        variant: selectedLibraryComponentVariant,
        key: selectedLibraryComponentSpecKey,
        selector: getLibraryComponentSpecSelector(selectedLibraryComponent, selectedLibraryComponentVariant),
        purpose: getLibraryComponentVariantPurpose(selectedLibraryComponent, selectedLibraryComponentVariant),
        capabilities: getLibraryComponentVariantCapabilities(selectedLibraryComponent, selectedLibraryComponentVariant),
        tokenRefs: getLibraryComponentVariantTokenRefs(selectedLibraryComponent, selectedLibraryComponentVariant),
        usageCount: countLibraryComponentSelectorUsage(getLibraryComponentSpecSelector(selectedLibraryComponent, selectedLibraryComponentVariant)),
      }
    : null;
  // 「去设计库改规范」落在能看见规范的地方：完整设计库的组件规格详情。
  useEffect(() => {
    if (!specRequest) return;
    setLibraryTab('components');
    setLibraryComponentForm(null);
    const type = specComponentType?.trim().toLowerCase();
    if (!type) return;
    const item = componentLibraryItems.find(entry => entry.type.trim().toLowerCase() === type);
    if (!item) return;
    setSelectedLibraryComponentId(item.id);
    const variant = item.preview?.variants[0];
    setSelectedLibraryComponentVariantId(variant ? getLibraryComponentVariantKey(item.id, variant.id) : '');
  }, [specRequest]);
  const libraryDraftChangeRows = localDraftEntries.flatMap((entry) => (
    entry.changes.map((change, index) => ({ entry, change, index }))
  ));
  const libraryUsageItems = libraryTokenItems
    .map(item => ({ item, usageCount: countLibraryTokenUsage(item) }))
    .filter(({ usageCount }) => usageCount !== null)
    .sort((a, b) => (b.usageCount ?? 0) - (a.usageCount ?? 0))
    .slice(0, 60);
  const libraryNavItems: Array<{ key: DesignLibraryTab; label: string; count: number; hint: string }> = [
    { key: 'tokens', label: 'Tokens', count: libraryTokenItems.length, hint: '设计 token' },
    { key: 'components', label: 'Components', count: componentLibraryItems.length, hint: '组件规格' },
    { key: 'changes', label: 'Changes', count: localDraftChangeCount, hint: '修改篮' },
    { key: 'usage', label: 'Usage', count: libraryUsageItems.length, hint: '使用治理' },
  ];

  function groupRegisteredPreviewVariants(variants: DevInspectorComponentPreviewVariant[]) {
    const groups = new Map<string, DevInspectorComponentPreviewVariant[]>();
    variants.forEach(variant => {
      const key = variant.group || '默认';
      groups.set(key, [...(groups.get(key) ?? []), variant]);
    });
    return Array.from(groups.entries()).map(([label, items]) => ({ label, items }));
  }

  function selectLibraryComponentSpec(component: LibraryComponentItem, variant: DevInspectorComponentPreviewVariant) {
    setSelectedLibraryComponentId(component.id);
    setSelectedLibraryComponentVariantId(getLibraryComponentVariantKey(component.id, variant.id));
    setLibraryComponentForm(null);
  }

  function renderRegisteredComponentPreview(component: LibraryComponentItem, preview: DevInspectorComponentPreview, mode: 'card' | 'detail') {
    const groups = groupRegisteredPreviewVariants(preview.variants);
    return (
      <div
        className={`di-library-real-preview${mode === 'detail' ? ' di-library-real-preview--detail' : ''}`}
        onClick={event => event.stopPropagation()}
        onKeyDown={event => event.stopPropagation()}
      >
        {groups.map(group => (
          <div className="di-library-real-preview-group" key={group.label}>
            <div className="di-library-real-preview-group-title">{group.label}</div>
            <div className="di-library-real-preview-grid">
              {group.items.map(variant => {
                const specKey = getLibraryComponentVariantKey(component.id, variant.id);
                const isSelected = selectedLibraryComponentSpecKey === specKey;
                return (
                <div
                  className={`di-library-real-preview-item${isSelected ? ' di-library-real-preview-item--selected' : ''}`}
                  key={variant.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={isSelected}
                  onMouseDownCapture={() => selectLibraryComponentSpec(component, variant)}
                  onKeyDown={event => {
                    if (event.key !== 'Enter' && event.key !== ' ') return;
                    event.preventDefault();
                    selectLibraryComponentSpec(component, variant);
                  }}
                >
                  <div className="di-library-real-preview-slot">
                    {variant.render()}
                  </div>
                  <div className="di-library-real-preview-meta">
                    <span>{variant.label}</span>
                    {variant.propsLabel ? <small>{variant.propsLabel}</small> : null}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  }

  function renderLibraryComponentPreview(item: LibraryComponentItem, mode: 'card' | 'detail' = 'card') {
    if (item.preview?.variants.length) {
      return renderRegisteredComponentPreview(item, item.preview, mode);
    }

    if (item.mapping) {
      return (
        <div className="di-library-preview-generic" aria-label={`${item.label} 暂无真实预览`}>
          <ComponentIcon size={22} strokeWidth={2.2} aria-hidden="true" />
          <strong>暂无真实预览</strong>
          <span>{item.selector}</span>
        </div>
      );
    }

    const normalizedType = item.type.trim().toLowerCase();
    const matrixModeClass = mode === 'detail' ? ' di-library-preview-matrix--detail' : '';
    if (normalizedType.includes('button') || item.category === 'action') {
      const gridStyle = {
        '--di-library-matrix-columns': `34px repeat(${BUTTON_VARIANT_OPTIONS.length}, minmax(76px, max-content))`,
      } as CSSProperties;
      return (
        <div className={`di-library-preview-matrix di-library-preview-matrix--button${matrixModeClass}`} aria-hidden="true" style={gridStyle}>
          <div className="di-library-preview-matrix-head">
            <span>尺寸</span>
            {BUTTON_VARIANT_OPTIONS.map(variant => <span key={variant.key}>{variant.label}</span>)}
          </div>
          {BUTTON_SIZE_OPTIONS.map(size => (
            <div className="di-library-preview-matrix-row" key={size.key}>
              <span className="di-library-preview-matrix-label">{size.label}</span>
              {BUTTON_VARIANT_OPTIONS.map(variant => (
                <span
                  key={`${size.key}-${variant.key}`}
                  className={`di-library-preview-button di-library-preview-button--${variant.key}`}
                  style={{ minHeight: size.minHeight, padding: size.padding, fontSize: size.fontSize }}
                >
                  {variant.label}
                </span>
              ))}
            </div>
          ))}
        </div>
      );
    }
    if (normalizedType.includes('badge') || normalizedType.includes('tag') || item.category === 'feedback') {
      const gridStyle = {
        '--di-library-matrix-columns': `34px repeat(${BADGE_STATUS_OPTIONS.length}, minmax(58px, max-content))`,
      } as CSSProperties;
      return (
        <div className={`di-library-preview-matrix di-library-preview-matrix--badge${matrixModeClass}`} aria-hidden="true" style={gridStyle}>
          <div className="di-library-preview-matrix-head">
            <span>尺寸</span>
            {BADGE_STATUS_OPTIONS.map(status => <span key={status.key}>{status.label}</span>)}
          </div>
          {BADGE_SIZE_OPTIONS.map(size => (
            <div className="di-library-preview-matrix-row" key={size.key}>
              <span className="di-library-preview-matrix-label">{size.label}</span>
              {BADGE_STATUS_OPTIONS.map(status => (
                <span
                  key={`${size.key}-${status.key}`}
                  className={`di-library-preview-badge di-library-preview-badge--${status.key}`}
                  style={{ minHeight: size.minHeight, padding: size.padding, fontSize: size.fontSize }}
                >
                  {status.label}
                </span>
              ))}
            </div>
          ))}
        </div>
      );
    }
    if (normalizedType.includes('card') || item.category === 'display') {
      return (
        <div className={`di-library-preview-card-gallery${mode === 'detail' ? ' di-library-preview-card-gallery--detail' : ''}`} aria-hidden="true">
          {CARD_VARIANT_OPTIONS.map(variant => (
            <div className={`di-library-preview-card-sample di-library-preview-card-sample--${variant.key}`} key={variant.key}>
              <span>{variant.label}</span>
              <strong>任务标题</strong>
              <p>{variant.key === 'compact' ? '紧凑信息层级。' : '这是一段示例描述文字，用于展示卡片内容层级。'}</p>
            </div>
          ))}
        </div>
      );
    }
    if (normalizedType.includes('form') || normalizedType.includes('input') || item.category === 'form') {
      return (
        <div className="di-library-preview-form-sample" aria-hidden="true">
          <span>门店名称</span>
          <div>例如：西湖旗舰店</div>
          <strong>提交</strong>
        </div>
      );
    }
    if (normalizedType.includes('icon') || item.category === 'icon') {
      const gridStyle = {
        '--di-library-matrix-columns': `34px repeat(${ICON_COLOR_OPTIONS.length}, minmax(44px, 1fr))`,
      } as CSSProperties;
      return (
        <div className={`di-library-preview-matrix di-library-preview-matrix--icon${matrixModeClass}`} aria-hidden="true" style={gridStyle}>
          <div className="di-library-preview-matrix-head">
            <span>尺寸</span>
            {ICON_COLOR_OPTIONS.map(color => <span key={color.key}>{color.label}</span>)}
          </div>
          {ICON_SIZE_OPTIONS.map(size => (
            <div className="di-library-preview-matrix-row" key={size.key}>
              <span className="di-library-preview-matrix-label">{size.label}</span>
              {ICON_COLOR_OPTIONS.map(color => (
                <span className="di-library-preview-icon-cell" key={`${size.key}-${color.key}`}>
                  <ComponentIcon size={Number.parseFloat(size.size)} strokeWidth={2.2} style={{ color: color.value }} />
                </span>
              ))}
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="di-library-preview-generic" aria-hidden="true">
        <ComponentIcon size={22} strokeWidth={2.2} />
        <strong>{item.label}</strong>
        <span>{item.selector}</span>
      </div>
    );
  }

  function renderLibraryComponentSpecPreview(spec: LibraryComponentSpecDetail) {
    return (
      <div className="di-library-spec-preview">
        <div className="di-library-spec-preview-slot">
          {spec.variant.render()}
        </div>
        <div className="di-library-spec-preview-meta">
          <span>{spec.variant.label}</span>
          {spec.variant.propsLabel ? <small>{spec.variant.propsLabel}</small> : null}
        </div>
      </div>
    );
  }


  function renderLibraryComponentRules(preview?: DevInspectorComponentPreview) {
    const props = preview?.props ?? [];
    const slots = preview?.slots ?? [];
    if (!props.length && !slots.length) {
      return (
        <div className="di-library-rules di-library-rules--empty">
          <div className="di-library-rules-head">组件规范</div>
          <p>未登记规范。AI 不能改这个组件的任何属性，先在宿主声明的规范文件里登记可改项。</p>
        </div>
      );
    }
    const external = preview?.source === 'external';
    return (
      <div className="di-library-rules">
        <div className="di-library-rules-head">
          组件规范
          <span>{external ? '外部组件库 · 只读' : '本项目组件库'}</span>
        </div>
        <p className="di-library-rules-note">
          AI 只能在这里列出的范围内改；固定槽位与未列出的属性一律不动，改不了会直接说明原因。
          {external ? '外部组件库的规范只读，要改去上游库。' : '规范维护在宿主声明的规范文件，这里只读展示。'}
        </p>
        {props.length ? (
          <div className="di-library-rules-group">
            <div className="di-library-rules-group-title">可切换 props</div>
            {props.map(prop => (
              <div className="di-library-rules-row" key={prop.name}>
                <span className="di-library-rules-name">{prop.label || prop.name}</span>
                <span className="di-library-rules-values">{prop.values.join(' / ')}</span>
              </div>
            ))}
          </div>
        ) : null}
        {slots.length ? (
          <div className="di-library-rules-group">
            <div className="di-library-rules-group-title">样式槽位</div>
            {slots.map(slot => {
              const fixed = slot.tokens.length === 1;
              return (
                <div className={`di-library-rules-row${fixed ? ' di-library-rules-row--fixed' : ''}`} key={slot.id}>
                  <span className="di-library-rules-name">
                    {fixed ? <Lock size={11} strokeWidth={2.4} aria-hidden="true" /> : null}
                    {slot.label}
                    <small>{slot.property}</small>
                  </span>
                  <span className="di-library-rules-values">
                    <em>{fixed ? '固定' : '可选'}</em>
                    {slot.tokens.map(token => `var(${token})`).join(' / ')}
                    {fixed && slot.reason ? <small>{slot.reason}</small> : null}
                  </span>
                </div>
              );
            })}
          </div>
        ) : null}
      </div>
    );
  }

  if (!libraryOpen && !libraryWorkbenchOpen) return null;

  return (
    <>
          {libraryOpen && (
            <div className="di-library-layer" role="presentation">
              <div className="di-library-drawer" role="dialog" aria-modal="true" aria-label="设计库">
                <div className="di-library-head">
                  <div className="di-library-title">
                    <LibraryIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                    Library
                    <span>设计库</span>
                  </div>
                  <div className="di-library-head-actions">
                    <button
                      type="button"
                      className="di-library-workbench-trigger"
                      onClick={() => {
                        onLibraryWorkbenchOpenChange(true);
                        onLibraryOpenChange(false);
                        onCloseComponentCreate();
                      }}
                    >
                      完整设计库
                    </button>
                    <button
                      type="button"
                      className="di-head-icon-btn"
                      onClick={() => onLibraryOpenChange(false)}
                      title="关闭设计库"
                      aria-label="关闭设计库"
                    >
                      <X size={15} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="di-library-tabs" role="tablist" aria-label="设计库分类">
                  <button
                    type="button"
                    className={`di-library-tab${libraryTab === 'tokens' ? ' di-library-tab--active' : ''}`}
                    onClick={() => setLibraryTab('tokens')}
                    role="tab"
                    aria-selected={libraryTab === 'tokens'}
                  >
                    Tokens
                  </button>
                  <button
                    type="button"
                    className={`di-library-tab${libraryTab === 'components' ? ' di-library-tab--active' : ''}`}
                    onClick={() => setLibraryTab('components')}
                    role="tab"
                    aria-selected={libraryTab === 'components'}
                  >
                    Components
                  </button>
                </div>

                {libraryTab === 'tokens' ? (
                  <div className="di-library-content" role="tabpanel" aria-label="Tokens">
                    <div className="di-library-tools">
                      <label className="di-library-search">
                        <span>搜索</span>
                        <input
                          value={librarySearch}
                          onChange={event => setLibrarySearch(event.currentTarget.value)}
                          placeholder="名称、值、用途"
                        />
                      </label>
                      <label className="di-library-category-select">
                        <span>分类</span>
                        <select
                          value={libraryTokenCategory}
                          aria-label="Token 分类"
                          onChange={event => setLibraryTokenCategory(event.currentTarget.value as LibraryTokenCategory)}
                        >
                          {LIBRARY_TOKEN_CATEGORIES.map(category => (
                            <option key={category.key} value={category.key}>
                              {category.label}（{libraryTokenCategoryCounts[category.key] ?? 0}）
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <label className="di-library-category-select">
                        <span>来源</span>
                        <select aria-label="资源来源" value={libraryOrigin} onChange={event => { setLibraryOrigin(event.currentTarget.value as typeof libraryOrigin); setLibraryTokenCategory('all'); setLibraryTokenUsageFilter('all'); setSelectedLibraryTokenId(''); setLibraryTokenForm(null); }}>
                          <option value="project">当前项目</option><option value="inspector">Inspector 自身</option><option value="all">全部来源</option>
                        </select>
                      </label>
                    <div className="di-library-summary">
                      <strong>{filteredLibraryTokenItems.length}</strong>
                      <span>个资源</span>
                      <small>统一查看、筛选和定位使用情况</small>
                    </div>

                    <div className="di-library-list">
                      {visibleLibraryTokenItems.map(item => {
                        const usageCount = countLibraryTokenUsage(item);
                        const previewValue = item.previewValue || item.rawValue;
                        const previewStyle = previewValue
                          ? ({ '--di-library-preview': previewValue } as CSSProperties)
                          : undefined;
                        return (
                          <div className="di-library-token-row" key={item.id}>
                            <span
                              className={`di-library-token-preview di-library-token-preview--${item.preview}`}
                              style={previewStyle}
                              aria-hidden="true"
                            />
                            <div className="di-library-token-main">
                              <div className="di-library-token-name">{item.label || item.name}</div>
                              <div className="di-library-token-meta">
                                <span>{item.categoryLabel} · {item.origin === 'inspector' ? 'Inspector 自身' : '当前项目'}</span>
                                <span>{item.name}</span>
                                <span>{item.usage}</span>
                              </div>
                            </div>
                            <div className="di-library-token-side">
                              <code>{item.value}</code>
                              <span>{item.status}</span>
                            </div>
                            <button
                              type="button"
                              className="di-library-token-usage"
                              disabled={item.origin === 'inspector'} onClick={() => focusLibraryTokenUsage(item)}
                              title={usageCount === null ? '引用来源无法确认' : usageCount > 0 ? '定位已确认引用' : '当前页面无已确认引用'}
                            >
                              <strong>{usageCount === null ? '—' : usageCount}</strong>
                              <span>{item.category === 'color' || item.category === 'background' ? '引用' : '同值匹配'}</span>
                            </button>
                          </div>
                        );
                      })}
                      {!visibleLibraryTokenItems.length ? (
                        <div className="di-library-empty">没有匹配的 token</div>
                      ) : null}
                      {filteredLibraryTokenItems.length > visibleLibraryTokenItems.length ? (
                        <div className="di-library-more">仅展示前 {visibleLibraryTokenItems.length} 个结果</div>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  <div className="di-library-content" role="tabpanel" aria-label="Components">
                    <div className="di-library-note">
                      Components 在轻入口展示当前识别能力概览；增删改查进入完整设计库，以设计库草稿形式进入修改内容。
                    </div>
                    <div className="di-library-list">
                      {componentLibraryItems.map(item => (
                        <div className="di-library-component-row" key={item.id}>
                          <div className="di-library-component-icon" aria-hidden="true">
                            <ComponentIcon size={15} strokeWidth={2.2} />
                          </div>
                          <div className="di-library-component-main">
                            <div className="di-library-component-title">
                              {item.label}
                              <span>{item.type}</span>
                            </div>
                            <div className="di-library-component-summary">{item.summary}</div>
                          </div>
                          <span className="di-library-component-status">{item.status}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {libraryWorkbenchOpen && (
            <div className="di-library-workbench-layer" role="presentation">
              <div className="di-library-workbench" role="dialog" aria-modal="true" aria-label="完整设计库">
                <div className="di-library-workbench-head">
                  <div className="di-library-workbench-title">
                    <LibraryIcon size={18} strokeWidth={2.2} aria-hidden="true" />
                    <div>
                      <strong>Library</strong>
                      <span>完整设计库管理页</span>
                    </div>
                  </div>
                  <div className="di-library-workbench-head-actions">
                    <button
                      type="button"
                      className="di-library-workbench-soft-btn"
                      onClick={() => onLibraryOpenChange(true)}
                    >
                      回到面板入口
                    </button>
                    <button
                      type="button"
                      className="di-head-icon-btn"
                      onClick={() => {
                        onLibraryWorkbenchOpenChange(false);
                        setLibraryTokenForm(null);
                        setLibraryComponentForm(null);
                      }}
                      title="关闭完整设计库"
                      aria-label="关闭完整设计库"
                    >
                      <X size={15} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="di-library-workbench-grid">
                  <aside className="di-library-workbench-nav">
                    <div className="di-library-workbench-brand">
                      <strong>Design Library</strong>
                      <span>可视化资源管理</span>
                    </div>
                    <div className="di-library-workbench-tabs" role="tablist" aria-label="设计库资源">
                      {libraryNavItems.map(item => (
                        <button
                          type="button"
                          key={item.key}
                          className={`di-library-workbench-tab${libraryTab === item.key ? ' di-library-workbench-tab--active' : ''}`}
                          onClick={() => {
                            setLibraryTab(item.key);
                            setLibraryTokenForm(null);
                            setLibraryComponentForm(null);
                          }}
                          role="tab"
                          aria-selected={libraryTab === item.key}
                        >
                          <span>
                            {item.label}
                            <small>{item.hint}</small>
                          </span>
                          <strong>{item.count}</strong>
                        </button>
                      ))}
                    </div>

                    {(libraryTab === 'tokens' || libraryTab === 'components') && (
                      <label className="di-library-workbench-search">
                        <span>搜索</span>
                        <input
                          value={librarySearch}
                          onChange={event => setLibrarySearch(event.currentTarget.value)}
                          placeholder="名称、值、用途、selector"
                        />
                      </label>
                    )}

                    {libraryTab === 'tokens' ? (
                      <>
                        <label className="di-library-category-select">
                        <span>来源</span>
                        <select aria-label="资源来源" value={libraryOrigin} onChange={event => { setLibraryOrigin(event.currentTarget.value as typeof libraryOrigin); setLibraryTokenCategory('all'); setLibraryTokenUsageFilter('all'); setSelectedLibraryTokenId(''); setLibraryTokenForm(null); }}>
                          <option value="project">当前项目</option><option value="inspector">Inspector 自身</option><option value="all">全部来源</option>
                        </select>
                      </label>
                        <div className="di-library-workbench-nav-title">分类</div>
                        <div className="di-library-workbench-filter-list">
                          {LIBRARY_TOKEN_CATEGORIES.map(category => (
                            <button
                              type="button"
                              key={category.key}
                              className={`di-library-workbench-filter${libraryTokenCategory === category.key ? ' di-library-workbench-filter--active' : ''}`}
                              onClick={() => setLibraryTokenCategory(category.key)}
                            >
                              <span>{category.label}</span>
                              <strong>{libraryTokenCategoryCounts[category.key] ?? 0}</strong>
                            </button>
                          ))}
                        </div>
                        <div className="di-library-workbench-nav-title">使用情况</div>
                        <div className="di-library-workbench-filter-list">
                          {([
                            ['all', '全部'],
                            ['used', '已使用'],
                            ['unused', '未使用'],
                            ['unknown', '无法统计'],
                          ] as const).map(([key, label]) => (
                            <button
                              type="button"
                              key={key}
                              className={`di-library-workbench-filter${libraryTokenUsageFilter === key ? ' di-library-workbench-filter--active' : ''}`}
                              onClick={() => setLibraryTokenUsageFilter(key)}
                            >
                              <span>{label}</span>
                            </button>
                          ))}
                        </div>
                      </>
                    ) : libraryTab === 'components' ? (
                      <>
                        <div className="di-library-workbench-nav-title">组件分类</div>
                        <div className="di-library-workbench-filter-list">
                          {LIBRARY_COMPONENT_CATEGORIES.map(category => (
                            <button
                              type="button"
                              key={category.key}
                              className={`di-library-workbench-filter${libraryComponentCategory === category.key ? ' di-library-workbench-filter--active' : ''}`}
                              onClick={() => setLibraryComponentCategory(category.key)}
                            >
                              <span>{category.label}</span>
                              <strong>{libraryComponentCategoryCounts[category.key] ?? 0}</strong>
                            </button>
                          ))}
                        </div>
                        <div className="di-library-workbench-note">
                          中间展示真实组件预览；新增、编辑、删除仍只进入设计库草稿，不直接改源码组件。
                        </div>
                      </>
                    ) : libraryTab === 'changes' ? (
                      <div className="di-library-workbench-note">
                        Changes 是发送给 AI 前的复核区。这里展示所有设计库和样式草稿，不直接写源码。
                      </div>
                    ) : (
                      <div className="di-library-workbench-note">
                        Usage 用于删除或替换前的影响检查。点击使用次数会回到页面定位第一个命中元素。
                      </div>
                    )}
                  </aside>

                  <main className="di-library-workbench-main">
                    {libraryTab === 'tokens' ? (
                      <>
                        <div className="di-library-workbench-toolbar">
                          <div>
                            <strong>{filteredLibraryTokenItems.length}</strong>
                            <span>个资源</span>
                          </div>
                          <div className="di-library-view-switch" role="group" aria-label="资源查看方式">
                            <button type="button" className="di-library-workbench-soft-btn" aria-pressed={libraryTokenView === 'preview'} onClick={() => setLibraryTokenView('preview')}>场景预览</button>
                            <button type="button" className="di-library-workbench-soft-btn" aria-pressed={libraryTokenView === 'details'} onClick={() => setLibraryTokenView('details')}>明细列表</button>
                          </div>
                          <button type="button" className="di-btn-save" disabled={libraryOrigin === 'inspector'} onClick={openLibraryTokenCreate}>
                            + Token
                          </button>
                        </div>
                        {libraryTokenView === 'preview' ? <LibraryTokenPreview
                          items={visibleLibraryTokenItems}
                          selectedId={selectedLibraryToken?.id}
                          onSelect={id => { setSelectedLibraryTokenId(id); setLibraryTokenForm(null); }}
                        /> : <div className="di-library-workbench-table" role="table" aria-label="Token 列表">
                          <div className="di-library-workbench-table-head" role="row">
                            <span>Token</span>
                            <span>值 / 用途</span>
                            <span>状态</span>
                            <span>使用</span>
                            <span>操作</span>
                          </div>
                          {visibleLibraryTokenItems.map(item => {
                            const usageCount = countLibraryTokenUsage(item);
                            const isSelected = selectedLibraryToken?.id === item.id;
                            return (
                              <div
                                className={`di-library-workbench-row${isSelected ? ' di-library-workbench-row--selected' : ''}`}
                                role="row"
                                key={item.id}
                                onClick={() => {
                                  setSelectedLibraryTokenId(item.id);
                                  setLibraryTokenForm(null);
                                }}
                              >
                                <div className="di-library-workbench-token-cell">
                                  <span
                                    className={`di-library-token-preview di-library-token-preview--${item.preview}`}
                                    style={item.previewValue ? ({ '--di-library-preview': item.previewValue } as CSSProperties) : undefined}
                                    aria-hidden="true"
                                  />
                                  <div>
                                    <strong>{item.label || item.name}</strong>
                                    <small>{item.name} · {item.origin === 'inspector' ? 'Inspector 自身' : '当前项目'}</small>
                                  </div>
                                </div>
                                <div className="di-library-workbench-copy-cell">
                                  <code>{item.value}</code>
                                  <span>{item.usage}</span>
                                </div>
                                <span className="di-library-workbench-status">{libraryDeletedTokenIds[item.id] || item.status}</span>
                                <button
                                  type="button"
                                  className="di-library-workbench-count"
                                  disabled={item.origin === 'inspector'}
                                  onClick={event => {
                                    event.stopPropagation();
                                    focusLibraryTokenUsage(item);
                                  }}
                                  title={usageCount === null ? '引用来源无法确认' : usageCount > 0 ? '定位已确认引用' : '当前页面无已确认引用'}
                                >
                                  {usageCount === null ? '—' : usageCount}
                                </button>
                                <div className="di-library-workbench-actions">
                                  <button type="button" onClick={event => { event.stopPropagation(); copyTextToClipboard(item.name); }}>复制名</button>
                                  <button type="button" disabled={item.readOnly} onClick={event => { event.stopPropagation(); openLibraryTokenEdit(item); }}>编辑</button>
                                  <button type="button" disabled={item.readOnly} onClick={event => { event.stopPropagation(); deleteLibraryToken(item); }}>删除</button>
                                </div>
                              </div>
                            );
                          })}
                          {!visibleLibraryTokenItems.length ? (
                            <div className="di-library-workbench-empty">没有匹配的 token</div>
                          ) : null}
                        </div>}
                        {filteredLibraryTokenItems.length > visibleLibraryTokenItems.length ? <div className="di-library-more">仅展示前 {visibleLibraryTokenItems.length} 个结果，请按分类或名称筛选。</div> : null}
                      </>
                    ) : libraryTab === 'components' ? (
                      <>
                        <div className="di-library-workbench-toolbar">
                          <div>
                            <strong>{filteredLibraryComponentItems.length}</strong>
                            <span>个组件 / {filteredLibraryComponentSpecCount} 个规格</span>
                          </div>
                          <div className="di-library-toolbar-actions">
                            <button
                              type="button"
                              className="di-library-workbench-soft-btn"
                              onClick={() => {
                                setLibraryComponentImportOpen(true);
                                setLibraryComponentForm(null);
                              }}
                            >
                              <Upload size={13} strokeWidth={2.2} aria-hidden="true" />
                              导入组件库
                            </button>
                            <button type="button" className="di-btn-save" onClick={openLibraryComponentCreate}>
                              + 组件规格
                            </button>
                          </div>
                        </div>
                        <div className="di-library-component-preview-grid" role="list" aria-label="组件真实预览">
                          {filteredLibraryComponentItems.map(item => {
                            const isSelected = selectedLibraryComponent?.id === item.id;
                            return (
                              <div
                                className={`di-library-component-preview-card${isSelected ? ' di-library-component-preview-card--selected' : ''}`}
                                role="listitem"
                                tabIndex={0}
                                aria-current={isSelected ? 'true' : undefined}
                                key={item.id}
                                onClick={() => {
                                  setSelectedLibraryComponentId(item.id);
                                  setSelectedLibraryComponentVariantId(item.preview?.variants[0]
                                    ? getLibraryComponentVariantKey(item.id, item.preview.variants[0].id)
                                    : '');
                                  setLibraryComponentForm(null);
                                }}
                                onKeyDown={event => {
                                  if (event.key !== 'Enter' && event.key !== ' ') return;
                                  event.preventDefault();
                                  setSelectedLibraryComponentId(item.id);
                                  setSelectedLibraryComponentVariantId(item.preview?.variants[0]
                                    ? getLibraryComponentVariantKey(item.id, item.preview.variants[0].id)
                                    : '');
                                  setLibraryComponentForm(null);
                                }}
                              >
                                <div className="di-library-component-preview-head">
                                  <div>
                                    <span>{item.categoryLabel}</span>
                                    <strong>{item.label}</strong>
                                  </div>
                                  <small>{libraryDeletedComponentIds[item.id] || item.status}</small>
                                </div>
                                <div className="di-library-component-preview-stage">
                                  {renderLibraryComponentPreview(item)}
                                </div>
                                <div className="di-library-component-preview-copy">
                                  <span>{item.type}</span>
                                  <p>{item.summary}</p>
                                  <code>{item.selector}</code>
                                </div>
                                <div className="di-library-component-preview-actions">
                                  <button type="button" onClick={event => { event.stopPropagation(); copyTextToClipboard(item.selector); }}>复制 selector</button>
                                  <button type="button" onClick={event => { event.stopPropagation(); openLibraryComponentEdit(item); }}>编辑</button>
                                  <button type="button" onClick={event => { event.stopPropagation(); deleteLibraryComponent(item); }}>删除</button>
                                </div>
                              </div>
                            );
                          })}
                          {!filteredLibraryComponentItems.length ? (
                            <div className="di-library-workbench-empty">没有匹配的组件规格</div>
                          ) : null}
                        </div>
                      </>
                    ) : libraryTab === 'changes' ? (
                      <>
                        <div className="di-library-workbench-toolbar">
                          <div>
                            <strong>{localDraftChangeCount}</strong>
                            <span>条待处理修改</span>
                          </div>
                          <button
                            type="button"
                            className="di-btn-save"
                            disabled={localDraftChangeCount === 0}
                            onClick={onSubmitToAi}
                          >
                            {hasSharedDrafts ? '整理修改' : renderSubmitLabel(submitMsg)}
                          </button>
                        </div>
                        <div className="di-library-workbench-table" role="table" aria-label="修改篮列表">
                          <div className="di-library-workbench-table-head di-library-workbench-table-head--changes" role="row">
                            <span>对象</span>
                            <span>修改内容</span>
                            <span>范围</span>
                            <span>操作</span>
                          </div>
                          {libraryDraftChangeRows.map(({ entry, change, index }) => (
                            <div
                              className="di-library-workbench-row di-library-workbench-row--changes"
                              role="row"
                              key={`${entry.key}-${change.prop}-${index}`}
                            >
                              <div className="di-library-workbench-token-cell">
                                <span className="di-library-change-index">{index + 1}</span>
                                <div>
                                  <strong>{entry.targetLabel}</strong>
                                  <small>{entry.selector}</small>
                                </div>
                              </div>
                              <div className="di-library-workbench-copy-cell">
                                <code>{change.label ?? getChangeLabel(change.prop)}</code>
                                <span>{formatStoredChangeRecordValue(change.prop, change.from)} → {formatStoredChangeRecordValue(change.prop, change.val)}</span>
                              </div>
                              <span className="di-library-workbench-status">{entry.scopeLabel}</span>
                              <div className="di-library-workbench-actions">
                                <button type="button" onClick={() => onResetLocalDraftChange(entry.key, change.prop)}>移除</button>
                                <button type="button" onClick={() => onDeleteLocalDraft(entry.key)}>删除对象</button>
                              </div>
                            </div>
                          ))}
                          {!libraryDraftChangeRows.length ? (
                            <div className="di-library-workbench-empty">修改篮为空</div>
                          ) : null}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="di-library-workbench-toolbar">
                          <div>
                            <strong>{libraryUsageItems.length}</strong>
                            <span>个可统计资源</span>
                          </div>
                          <button
                            type="button"
                            className="di-library-workbench-soft-btn"
                            onClick={() => setLibraryTab('tokens')}
                          >
                            返回 Tokens
                          </button>
                        </div>
                        <div className="di-library-workbench-table" role="table" aria-label="使用治理列表">
                          <div className="di-library-workbench-table-head di-library-workbench-table-head--usage" role="row">
                            <span>Token</span>
                            <span>用途</span>
                            <span>使用</span>
                            <span>治理动作</span>
                          </div>
                          {libraryUsageItems.map(({ item, usageCount }) => (
                            <div
                              className="di-library-workbench-row di-library-workbench-row--usage"
                              role="row"
                              key={`usage-${item.id}`}
                              onClick={() => {
                                setSelectedLibraryTokenId(item.id);
                                setLibraryTokenForm(null);
                              }}
                            >
                              <div className="di-library-workbench-token-cell">
                                <span
                                  className={`di-library-token-preview di-library-token-preview--${item.preview}`}
                                  style={item.previewValue ? ({ '--di-library-preview': item.previewValue } as CSSProperties) : undefined}
                                  aria-hidden="true"
                                />
                                <div>
                                  <strong>{item.name}</strong>
                                  <small>{item.categoryLabel}</small>
                                </div>
                              </div>
                              <div className="di-library-workbench-copy-cell">
                                <code>{item.value}</code>
                                <span>{item.usage}</span>
                              </div>
                              <button
                                type="button"
                                className="di-library-workbench-count"
                                  disabled={item.origin === 'inspector'}
                                onClick={event => {
                                  event.stopPropagation();
                                  focusLibraryTokenUsage(item);
                                }}
                              >
                                {usageCount}
                              </button>
                              <div className="di-library-workbench-actions">
                                <button type="button" disabled={item.origin === 'inspector'} onClick={event => { event.stopPropagation(); focusLibraryTokenUsage(item); }}>定位</button>
                                <button type="button" onClick={event => { event.stopPropagation(); openLibraryTokenEdit(item); }}>替换草稿</button>
                                <button type="button" onClick={event => { event.stopPropagation(); deleteLibraryToken(item); }}>删除草稿</button>
                              </div>
                            </div>
                          ))}
                          {!libraryUsageItems.length ? (
                            <div className="di-library-workbench-empty">当前没有可统计使用情况的 token</div>
                          ) : null}
                        </div>
                      </>
                    )}
                  </main>

                  <aside className="di-library-workbench-detail">
                    {libraryTab === 'tokens' ? (
                      libraryTokenForm ? (
                        <div className="di-library-edit-panel">
                          <div className="di-library-edit-head">
                            <strong>{libraryTokenForm.mode === 'create' ? '新增 Token' : '编辑 Token'}</strong>
                            <button type="button" className="di-head-icon-btn" onClick={() => setLibraryTokenForm(null)} aria-label="关闭 token 表单">
                              <X size={15} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                          </div>
                          <label>
                            <span>稳定标识</span>
                            <input value={libraryTokenForm.name} onChange={event => { const value = event.currentTarget.value; setLibraryTokenForm(prev => prev ? { ...prev, name: value } : prev); }} />
                          </label>
                          <label>
                            <span>分类</span>
                            <select value={libraryTokenForm.category} onChange={event => { const category = event.currentTarget.value as LibraryTokenItemCategory; setLibraryTokenForm(prev => prev ? { ...prev, category } : prev); }}>
                              {LIBRARY_TOKEN_CATEGORIES.filter(item => item.key !== 'all').map(item => (
                                <option key={item.key} value={item.key}>{item.label}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            <span>中文角色名</span>
                            <input value={libraryTokenForm.label} placeholder="例如：容器背景" onChange={event => { const value = event.currentTarget.value; setLibraryTokenForm(prev => prev ? { ...prev, label: value } : prev); }} />
                          </label>
                          <label>
                            <span>值</span>
                            <input value={libraryTokenForm.value} onChange={event => { const value = event.currentTarget.value; setLibraryTokenForm(prev => prev ? { ...prev, value: value } : prev); }} />
                          </label>
                          <label>
                            <span>用途</span>
                            <input value={libraryTokenForm.usage} onChange={event => { const value = event.currentTarget.value; setLibraryTokenForm(prev => prev ? { ...prev, usage: value } : prev); }} />
                          </label>
                          <label>
                            <span>状态</span>
                            <input value={libraryTokenForm.status} onChange={event => { const value = event.currentTarget.value; setLibraryTokenForm(prev => prev ? { ...prev, status: value } : prev); }} />
                          </label>
                          <button type="button" className="di-btn-save" onClick={submitLibraryTokenForm}>保存到修改内容</button>
                        </div>
                      ) : selectedLibraryToken ? (
                        <div className="di-library-detail-card">
                          <div className="di-library-detail-kicker">{selectedLibraryToken.categoryLabel}</div>
                          <h3>{selectedLibraryToken.label || selectedLibraryToken.name}</h3>
                          <div className="di-library-detail-preview">
                            <span
                              className={`di-library-token-preview di-library-token-preview--${selectedLibraryToken.preview}`}
                              style={selectedLibraryToken.previewValue ? ({ '--di-library-preview': selectedLibraryToken.previewValue } as CSSProperties) : undefined}
                              aria-hidden="true"
                            />
                            <code>{selectedLibraryToken.value}</code>
                          </div>
                          <dl>
                            <div><dt>标识</dt><dd>{selectedLibraryToken.name}</dd></div>
                            <div><dt>用途</dt><dd>{selectedLibraryToken.usage}</dd></div>
                            <div><dt>来源</dt><dd>{selectedLibraryToken.origin === 'inspector' ? 'Inspector 自身 · ' : '当前项目 · '}{selectedLibraryToken.status}</dd></div>
                            <div><dt>{selectedLibraryToken.category === 'color' || selectedLibraryToken.category === 'background' ? '引用' : '同值匹配'}</dt><dd>{countLibraryTokenUsage(selectedLibraryToken) ?? '无法统计'}</dd></div>
                            <div><dt>CSS var</dt><dd>{selectedLibraryToken.name.startsWith('--') ? `var(${selectedLibraryToken.name})` : '未绑定'}</dd></div>
                          </dl>
                          <div className="di-library-detail-actions">
                            <button type="button" onClick={() => copyTextToClipboard(selectedLibraryToken.name)}>复制名称</button>
                            <button type="button" onClick={() => copyTextToClipboard(selectedLibraryToken.value)}>复制值</button>
                            <button type="button" disabled={!selectedLibraryToken.name.startsWith('--')} onClick={() => copyTextToClipboard(selectedLibraryToken.name.startsWith('--') ? `var(${selectedLibraryToken.name})` : selectedLibraryToken.name)}>复制 var</button>
                            <button type="button" disabled={selectedLibraryToken.origin === 'inspector'} onClick={() => focusLibraryTokenUsage(selectedLibraryToken)}>定位使用</button>
                            <button type="button" disabled={selectedLibraryToken.readOnly} onClick={() => openLibraryTokenEdit(selectedLibraryToken)}>编辑</button>
                          </div>
                        </div>
                      ) : (
                        <div className="di-library-workbench-empty">选择一个 token 查看详情</div>
                      )
                    ) : libraryTab === 'components' ? (
                      libraryComponentImportOpen ? (
                        <div className="di-library-import-panel">
                          <div className="di-library-edit-head">
                            <strong>导入组件库</strong>
                            <button type="button" className="di-head-icon-btn" onClick={() => setLibraryComponentImportOpen(false)} aria-label="关闭导入组件库">
                              <X size={15} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="di-library-import-steps">
                            <span>选一种方式</span>
                            <span>生成接入草稿</span>
                            <span>发送给 AI 落地</span>
                          </div>
                          <div className="di-library-import-option di-library-import-option--primary">
                            <div>
                              <WandSparkles size={15} strokeWidth={2.2} aria-hidden="true" />
                              <strong>让 AI 帮你整理</strong>
                              <span>适合第一次接入。会复制一段提示，让 AI 扫描项目并生成组件清单。</span>
                            </div>
                            <button type="button" onClick={copyComponentLibraryImportPrompt}>复制提示</button>
                          </div>
                          <label className="di-library-import-option">
                            <div>
                              <Upload size={15} strokeWidth={2.2} aria-hidden="true" />
                              <strong>已有组件清单</strong>
                              <span>上传 JSON 后先变成草稿，不会直接改源码。</span>
                            </div>
                            <input
                              type="file"
                              accept="application/json,.json"
                              onChange={event => {
                                void handleComponentImportFile(event.currentTarget.files?.[0] ?? null);
                                event.currentTarget.value = '';
                              }}
                            />
                          </label>
                          <div className="di-library-import-option">
                            <div>
                              <ComponentIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                              <strong>先加一个试试</strong>
                              <span>只登记一个组件，比如 Button 或 Card。</span>
                            </div>
                            <button type="button" onClick={openLibraryComponentCreate}>添加组件</button>
                          </div>
                          <details className="di-library-import-format">
                            <summary>查看 JSON 格式</summary>
                            <pre>{`{
  "components": [
    {
      "type": "Button",
      "label": "按钮",
      "category": "action",
      "selector": ".button",
      "variants": ["primary", "secondary"],
      "tokenRefs": ["--color-brand-primary"]
    }
  ]
}`}</pre>
                          </details>
                          {libraryComponentImportMsg ? <div className="di-library-import-msg">{libraryComponentImportMsg}</div> : null}
                        </div>
                      ) : libraryComponentForm ? (
                        <div className="di-library-edit-panel">
                          <div className="di-library-edit-head">
                            <strong>{libraryComponentForm.mode === 'create' ? '新增组件规格' : '编辑组件规格'}</strong>
                            <button type="button" className="di-head-icon-btn" onClick={() => setLibraryComponentForm(null)} aria-label="关闭组件规格表单">
                              <X size={15} strokeWidth={2.2} aria-hidden="true" />
                            </button>
                          </div>
                          <label>
                            <span>分类</span>
                            <select value={libraryComponentForm.category} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, category: event.currentTarget.value as LibraryComponentItemCategory } : prev)}>
                              {LIBRARY_COMPONENT_CATEGORIES.filter(item => item.key !== 'all').map(item => (
                                <option key={item.key} value={item.key}>{item.label}</option>
                              ))}
                            </select>
                          </label>
                          <label>
                            <span>类型</span>
                            <input value={libraryComponentForm.type} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, type: event.currentTarget.value } : prev)} />
                          </label>
                          <label>
                            <span>名称</span>
                            <input value={libraryComponentForm.label} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, label: event.currentTarget.value } : prev)} />
                          </label>
                          <label>
                            <span>能力</span>
                            <input value={libraryComponentForm.summary} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, summary: event.currentTarget.value } : prev)} />
                          </label>
                          <label>
                            <span>Selector</span>
                            <input value={libraryComponentForm.selector} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, selector: event.currentTarget.value } : prev)} />
                          </label>
                          <label>
                            <span>状态</span>
                            <input value={libraryComponentForm.status} onChange={event => setLibraryComponentForm(prev => prev ? { ...prev, status: event.currentTarget.value } : prev)} />
                          </label>
                          <button type="button" className="di-btn-save" onClick={submitLibraryComponentForm}>保存到修改内容</button>
                        </div>
                      ) : selectedLibraryComponentSpec ? (
                        <div className="di-library-detail-card">
                          <div className="di-library-detail-kicker">{selectedLibraryComponentSpec.component.categoryLabel} / 具体规格</div>
                          <h3>{selectedLibraryComponentSpec.component.label} / {selectedLibraryComponentSpec.variant.label}</h3>
                          <div className="di-library-detail-preview di-library-detail-preview--component">
                            {renderLibraryComponentSpecPreview(selectedLibraryComponentSpec)}
                          </div>
                          <div className="di-library-spec-pills" aria-label="组件规格能力">
                            {selectedLibraryComponentSpec.capabilities.map(capability => (
                              <span key={capability}>{capability}</span>
                            ))}
                          </div>
                          <dl>
                            <div><dt>组件族</dt><dd>{selectedLibraryComponentSpec.component.type}</dd></div>
                            <div><dt>用途</dt><dd>{selectedLibraryComponentSpec.purpose}</dd></div>
                            <div><dt>Props</dt><dd>{selectedLibraryComponentSpec.variant.propsLabel || '默认 props'}</dd></div>
                            <div><dt>使用</dt><dd>{selectedLibraryComponentSpec.usageCount === null ? '无法统计' : `${selectedLibraryComponentSpec.usageCount} 次`}</dd></div>
                            <div><dt>Selector</dt><dd>{selectedLibraryComponentSpec.selector}</dd></div>
                            <div><dt>Token 绑定</dt><dd>{selectedLibraryComponentSpec.tokenRefs.length ? selectedLibraryComponentSpec.tokenRefs.join(' / ') : '未登记'}</dd></div>
                            <div><dt>状态</dt><dd>{selectedLibraryComponentSpec.variant.status || selectedLibraryComponentSpec.component.status}</dd></div>
                          </dl>
                          {renderLibraryComponentRules(selectedLibraryComponentSpec.component.preview)}
                          <div className="di-library-detail-actions">
                            <button type="button" onClick={() => copyTextToClipboard(selectedLibraryComponentSpec.selector)}>复制 selector</button>
                            <button type="button" onClick={() => copyTextToClipboard(selectedLibraryComponentSpec.variant.propsLabel || '')}>复制 props</button>
                            {selectedLibraryComponentSpec.component.mapping?.status === 'pending' ? (
                              <button type="button" onClick={() => confirmLibraryComponentMapping(selectedLibraryComponentSpec.component)}>确认映射</button>
                            ) : null}
                            <button type="button" onClick={() => openLibraryComponentEdit(selectedLibraryComponentSpec.component)}>编辑组件</button>
                            <button type="button" onClick={() => deleteLibraryComponent(selectedLibraryComponentSpec.component)}>删除草稿</button>
                          </div>
                        </div>
                      ) : selectedLibraryComponent ? (
                        <div className="di-library-detail-card">
                          <div className="di-library-detail-kicker">{selectedLibraryComponent.categoryLabel}</div>
                          <h3>{selectedLibraryComponent.label}</h3>
                          <div className="di-library-detail-preview di-library-detail-preview--component">
                            <div className="di-library-component-preview-stage">
                              {renderLibraryComponentPreview(selectedLibraryComponent, 'detail')}
                            </div>
                          </div>
                          <dl>
                            <div><dt>类型</dt><dd>{selectedLibraryComponent.type}</dd></div>
                            <div><dt>分类</dt><dd>{selectedLibraryComponent.categoryLabel}</dd></div>
                            <div><dt>能力</dt><dd>{selectedLibraryComponent.summary}</dd></div>
                            <div><dt>Selector</dt><dd>{selectedLibraryComponent.selector}</dd></div>
                            <div><dt>状态</dt><dd>{selectedLibraryComponent.status}</dd></div>
                          </dl>
                          <div className="di-library-detail-actions">
                            <button type="button" onClick={() => copyTextToClipboard(selectedLibraryComponent.selector)}>复制 selector</button>
                            {selectedLibraryComponent.mapping?.status === 'pending' ? (
                              <button type="button" onClick={() => confirmLibraryComponentMapping(selectedLibraryComponent)}>确认映射</button>
                            ) : null}
                            <button type="button" onClick={() => openLibraryComponentEdit(selectedLibraryComponent)}>编辑</button>
                            <button type="button" onClick={() => deleteLibraryComponent(selectedLibraryComponent)}>删除</button>
                          </div>
                        </div>
                      ) : (
                        <div className="di-library-workbench-empty">选择一个组件规格查看详情</div>
                      )
                    ) : libraryTab === 'changes' ? (
                      <div className="di-library-detail-card">
                        <div className="di-library-detail-kicker">Changes</div>
                        <h3>修改篮</h3>
                        <dl>
                          <div><dt>对象</dt><dd>{localDraftEntries.length}</dd></div>
                          <div><dt>修改</dt><dd>{localDraftChangeCount}</dd></div>
                          <div><dt>链路</dt><dd>只生成 AI 任务，不直接写源码</dd></div>
                        </dl>
                        <div className="di-library-detail-actions">
                          <button type="button" onClick={onSubmitToAi} disabled={localDraftChangeCount === 0}>{hasSharedDrafts ? '整理修改' : renderSubmitLabel(submitMsg)}</button>
                        </div>
                      </div>
                    ) : (
                      <div className="di-library-detail-card">
                        <div className="di-library-detail-kicker">Usage</div>
                        <h3>使用治理</h3>
                        <dl>
                          <div><dt>可统计资源</dt><dd>{libraryUsageItems.length}</dd></div>
                          <div><dt>删除规则</dt><dd>已使用 token 只能生成“先替换再删除”的任务</dd></div>
                          <div><dt>定位规则</dt><dd>点击使用次数回到页面选中第一个命中元素</dd></div>
                        </dl>
                      </div>
                    )}
                    <div className="di-library-basket-card">
                      <div>
                        <span>修改篮</span>
                        <strong>{localDraftChangeCount}</strong>
                      </div>
                      <p>{localDraftChangeCount > 0 ? '发送给 AI 前统一复核' : '暂无设计库或样式草稿'}</p>
                      <button
                        type="button"
                        className="di-btn-save"
                        disabled={localDraftChangeCount === 0}
                        onClick={onSubmitToAi}
                      >
                        {hasSharedDrafts ? '整理修改' : renderSubmitLabel(submitMsg)}
                      </button>
                    </div>
                  </aside>
                </div>
              </div>
            </div>
          )}
    </>
  );
}
