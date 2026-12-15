import { useState } from 'react';
import { ChevronDown, Component as ComponentIcon, X } from 'lucide-react';
import { getElementDisplayName, getSelectorForScope, getTextContent } from '../dom-target';
import type { LocalDraftEntry } from '../drafts';
import type { ComponentMakerSpecDraft } from '../plugins/component-maker';
import {
  COMPONENT_CONTAINER_OPTIONS,
  getComponentContainerOption,
  getComponentCreateEditableParts,
  getComponentCreateStyleRules,
  getComponentEditablePartsSummary,
  getComponentMakerSpecDefaults,
  getComponentNameByType,
  getComponentPurposeOption,
  getComponentTypeClassification,
  getExistingComponentCreateMatch,
  getPurposeOptionsForContainer,
  getSuggestedComponentContainer,
  getSuggestedComponentCreatePurposeType,
  getSuggestedComponentName,
  getSuggestedComponentPurpose,
  getSuggestedComponentPurposeByType,
  getSuggestedComponentSlots,
  getSuggestedComponentSlotsByType,
  getUniqueComponentName,
  isPurposeAllowedForContainer,
  normalizeComponentType,
} from '../plugins/component-maker-infer';
import type { ComponentContainerKey, ComponentCreateResolution } from '../plugins/component-maker-infer';

function buildInitialState(el: Element, localDrafts: Record<string, LocalDraftEntry>) {
  const defaults = getComponentMakerSpecDefaults(el);
  const suggestedContainer = getSuggestedComponentContainer(el);
  const suggestedType = getSuggestedComponentCreatePurposeType(el, suggestedContainer);
  const suggestedGroup = getComponentPurposeOption(suggestedType).group;
  const classification = getComponentTypeClassification(suggestedType, suggestedGroup, suggestedContainer).path;
  const suggestedName = getComponentNameByType(suggestedType, el, suggestedContainer);
  const existingMatch = getExistingComponentCreateMatch(classification, suggestedName, localDrafts, el);
  const resolution: ComponentCreateResolution = existingMatch ? 'reuse' : 'new';
  const usage = getSuggestedComponentPurposeByType(suggestedType, el, suggestedContainer);

  return {
    container: suggestedContainer,
    type: suggestedType,
    purpose: usage,
    resolution,
    specDraft: {
      ...defaults,
      sourceMode: resolution === 'reuse' ? '复用已有组件' : '新建组件',
      action: resolution === 'reuse' ? '复用组件' : '创建组件',
      classification,
      componentName: resolution === 'reuse' && existingMatch?.componentName ? existingMatch.componentName : suggestedName,
      usage,
      editableParts: getComponentCreateEditableParts(el, suggestedType),
      variants: '暂不创建',
    } as ComponentMakerSpecDraft,
  };
}

export function ComponentCreateDrawer({
  selected,
  localDrafts,
  submitLabel,
  onCommitSpec,
  onClose,
}: {
  selected: Element;
  localDrafts: Record<string, LocalDraftEntry>;
  submitLabel: string;
  onCommitSpec: (draft: ComponentMakerSpecDraft) => void;
  onClose: () => void;
}) {
  const [initial] = useState(() => buildInitialState(selected, localDrafts));
  const [specDraft, setSpecDraft] = useState<ComponentMakerSpecDraft>(initial.specDraft);
  const [container, setContainer] = useState<ComponentContainerKey>(initial.container);
  const [containerMenuOpen, setContainerMenuOpen] = useState(false);
  const [type, setType] = useState(initial.type);
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);
  const [purpose, setPurpose] = useState(initial.purpose);
  const [nameTouched, setNameTouched] = useState(false);
  const [resolution, setResolution] = useState<ComponentCreateResolution>(initial.resolution);

  function syncDraft(updates: Partial<ComponentMakerSpecDraft>) {
    setSpecDraft(prev => ({ ...prev, ...updates }));
  }

  function applyContainer(nextContainer: ComponentContainerKey) {
    const currentType = type || getSuggestedComponentCreatePurposeType(selected, container);
    const nextType = isPurposeAllowedForContainer(currentType, nextContainer)
      ? currentType
      : getSuggestedComponentCreatePurposeType(selected, nextContainer);
    const group = getComponentPurposeOption(nextType).group;
    const classification = getComponentTypeClassification(nextType, group, nextContainer).path;
    const nextSuggestedName = getComponentNameByType(nextType, selected, nextContainer);
    const existingMatch = getExistingComponentCreateMatch(classification, nextSuggestedName, localDrafts, selected);
    const nextResolution: ComponentCreateResolution = existingMatch ? 'reuse' : 'new';
    const currentName = specDraft.componentName.trim();
    const previousSuggestedName = getComponentNameByType(nextType, selected, container);
    const shouldUpdateName = !nameTouched || !currentName || currentName === previousSuggestedName || currentName === getSuggestedComponentName(selected);
    const nextPurpose = getSuggestedComponentPurposeByType(nextType, selected, nextContainer);

    setContainer(nextContainer);
    setType(nextType);
    setContainerMenuOpen(false);
    setPurpose(nextPurpose);
    setResolution(nextResolution);
    syncDraft({
      sourceMode: nextResolution === 'reuse' ? '复用已有组件' : '新建组件',
      action: nextResolution === 'reuse' ? '复用组件' : '创建组件',
      classification,
      usage: nextPurpose,
      ...(shouldUpdateName ? { componentName: nextResolution === 'reuse' && existingMatch?.componentName ? existingMatch.componentName : nextSuggestedName } : {}),
      styleRules: getComponentCreateStyleRules(nextType, nextPurpose, group, nextContainer),
    });
  }

  function applyType(nextTypeRaw: string) {
    const nextType = nextTypeRaw.trim();
    if (!nextType) return;
    const previousType = type;
    const currentName = specDraft.componentName.trim();
    const currentSlots = specDraft.slots.trim();
    const previousSuggestedName = previousType ? getComponentNameByType(previousType, selected, container) : getSuggestedComponentName(selected);
    const previousSuggestedSlots = previousType ? getSuggestedComponentSlotsByType(previousType) : getSuggestedComponentSlots(selected);
    const nextEditableParts = getComponentCreateEditableParts(selected, nextType);
    const group = getComponentPurposeOption(nextType).group;
    const classification = getComponentTypeClassification(nextType, group, container).path;
    const nextSuggestedName = getComponentNameByType(nextType, selected, container);
    const existingMatch = getExistingComponentCreateMatch(classification, nextSuggestedName, localDrafts, selected);
    const nextResolution: ComponentCreateResolution = existingMatch ? 'reuse' : 'new';
    const shouldUpdateName = !nameTouched
      || !currentName
      || currentName === previousSuggestedName
      || currentName === getSuggestedComponentName(selected);
    const shouldUpdateSlots = !currentSlots || currentSlots === previousSuggestedSlots || currentSlots === getSuggestedComponentSlots(selected);
    const nextPurpose = getSuggestedComponentPurposeByType(nextType, selected, container);

    setType(nextType);
    setPurpose(nextPurpose);
    setResolution(nextResolution);
    syncDraft({
      sourceMode: nextResolution === 'reuse' ? '复用已有组件' : '新建组件',
      action: nextResolution === 'reuse' ? '复用组件' : '创建组件',
      classification,
      usage: nextPurpose,
      editableParts: nextEditableParts,
      ...(shouldUpdateName ? { componentName: nextResolution === 'reuse' && existingMatch?.componentName ? existingMatch.componentName : nextSuggestedName } : {}),
      ...(shouldUpdateSlots ? { slots: getComponentEditablePartsSummary(nextEditableParts) } : {}),
      styleRules: getComponentCreateStyleRules(nextType, nextPurpose, group, container),
    });
    setTypeMenuOpen(false);
  }

  function handleSubmit() {
    const draft: ComponentMakerSpecDraft = {
      ...specDraft,
      sourceMode: resolution === 'reuse' ? '复用已有组件' : '新建组件',
      action: resolution === 'reuse' ? '复用组件' : '创建组件',
      classification: getComponentTypeClassification(type, getComponentPurposeOption(type).group, container).path,
      componentName: specDraft.componentName.trim() || getComponentNameByType(type, selected, container),
      usage: purpose.trim() || getSuggestedComponentPurpose(selected),
      editableParts: specDraft.editableParts?.length
        ? specDraft.editableParts
        : getComponentCreateEditableParts(selected, type),
      variants: '暂不创建',
      slots: specDraft.slots.trim()
        || getComponentEditablePartsSummary(specDraft.editableParts ?? [])
        || getSuggestedComponentSlots(selected),
      styleRules: getComponentCreateStyleRules(type, purpose, getComponentPurposeOption(type).group, container),
    };
    setSpecDraft(draft);
    setContainerMenuOpen(false);
    setTypeMenuOpen(false);
    onCommitSpec(draft);
  }

  const suggestedTypeGroup = getComponentPurposeOption(type || getSuggestedComponentCreatePurposeType(selected)).group;
  const containerOption = getComponentContainerOption(container);
  const typeQuery = normalizeComponentType(type);
  const classification = getComponentTypeClassification(
    type || getSuggestedComponentCreatePurposeType(selected),
    suggestedTypeGroup,
    container,
  );
  const purposeOptions = getPurposeOptionsForContainer(container);
  const hasExactType = purposeOptions.some(option => normalizeComponentType(option.label) === typeQuery);
  const typeOptions = purposeOptions
    .filter(option => {
      if (!typeQuery || hasExactType) return true;
      return normalizeComponentType(option.label).includes(typeQuery)
        || normalizeComponentType(option.hint).includes(typeQuery);
    })
    .slice(0, 10);
  const targetLabel = getElementDisplayName(selected, null);
  const selector = getSelectorForScope(selected, 'current');
  const defaultText = (getTextContent(selected) ?? '').trim();
  const rulePreview = getComponentCreateStyleRules(type, purpose, suggestedTypeGroup, container)
    .split('；')
    .filter(Boolean);
  const existingMatch = getExistingComponentCreateMatch(
    classification.path,
    specDraft.componentName || getComponentNameByType(
      type || getSuggestedComponentCreatePurposeType(selected, container),
      selected,
      container,
    ),
    localDrafts,
    selected,
  );

  return (
    <div className="di-component-create-layer" role="presentation">
      <div className="di-component-create-drawer" role="dialog" aria-modal="true" aria-label="创建组件规范">
        <div className="di-component-create-head">
          <div className="di-component-create-title">
            <ComponentIcon size={15} strokeWidth={2.2} aria-hidden="true" />
            创建组件
          </div>
          <button
            type="button"
            className="di-head-icon-btn"
            onClick={onClose}
            title="关闭创建组件"
            aria-label="关闭创建组件"
          >
            <X size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>

        <div className="di-component-create-scroll">
          <div className="di-component-create-summary">
            <div>
              <span>当前元素</span>
              <strong>{targetLabel}</strong>
            </div>
            <code title={selector}>{selector}</code>
            {defaultText ? (
              <p title={defaultText}>{defaultText}</p>
            ) : null}
          </div>

          <div className="di-component-create-form">
            <div className="di-component-create-field di-component-create-field--wide">
              <span>容器</span>
              <div className="di-component-type-combobox">
                <button
                  type="button"
                  className="di-component-type-trigger"
                  onClick={() => {
                    setContainerMenuOpen(v => !v);
                    setTypeMenuOpen(false);
                  }}
                  aria-label="选择所属容器"
                  aria-expanded={containerMenuOpen}
                  aria-haspopup="listbox"
                >
                  <span className="di-component-type-trigger-value">{containerOption.label}</span>
                  <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
                </button>
                {containerMenuOpen && (
                  <div className="di-component-type-menu" role="listbox">
                    <div className="di-component-type-menu-head">
                      先确定这个元素服务于哪个结构
                    </div>
                    {COMPONENT_CONTAINER_OPTIONS.map(option => (
                      <button
                        type="button"
                        key={option.key}
                        className={`di-component-type-option${option.key === container ? ' di-component-type-option--active' : ''}`}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => applyContainer(option.key)}
                        role="option"
                        aria-selected={option.key === container}
                      >
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="di-component-create-field di-component-create-field--wide">
              <span>用途</span>
              <div className="di-component-type-combobox">
                <button
                  type="button"
                  className="di-component-type-trigger"
                  onClick={() => {
                    setTypeMenuOpen(v => !v);
                    setContainerMenuOpen(false);
                  }}
                  aria-label="选择元素用途"
                  aria-expanded={typeMenuOpen}
                  aria-haspopup="listbox"
                >
                  <span className="di-component-type-trigger-value">{type || '选择用途'}</span>
                  <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
                </button>
                {typeMenuOpen && (
                  <div className="di-component-type-menu" role="listbox">
                    <div className="di-component-type-menu-head">
                      再确定它在容器里的职责
                    </div>
                    {typeOptions.map(option => (
                      <button
                        type="button"
                        key={option.label}
                        className={`di-component-type-option${normalizeComponentType(option.label) === typeQuery ? ' di-component-type-option--active' : ''}`}
                        onMouseDown={event => event.preventDefault()}
                        onClick={() => applyType(option.label)}
                        role="option"
                        aria-selected={normalizeComponentType(option.label) === typeQuery}
                      >
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </button>
                    ))}
                    {!typeOptions.length ? (
                      <div className="di-component-type-empty">没有匹配用途</div>
                    ) : null}
                  </div>
                )}
              </div>
            </div>
            <label className="di-component-create-field di-component-create-field--wide">
              <span>名称</span>
              <input
                value={specDraft.componentName}
                onChange={event => {
                  setNameTouched(true);
                  syncDraft({ componentName: event.currentTarget.value });
                }}
                placeholder="page-title"
              />
            </label>
            {existingMatch ? (
              <div className="di-component-create-existing">
                <div className="di-component-create-existing-copy">
                  <span>已有同类</span>
                  <strong>{existingMatch.componentName}</strong>
                  <small>{existingMatch.usage || existingMatch.targetLabel}</small>
                </div>
                <div className="di-component-create-existing-actions">
                  <button
                    type="button"
                    className={resolution === 'reuse' ? 'di-segment-pill di-segment-pill--active' : 'di-segment-pill'}
                    onClick={() => {
                      setResolution('reuse');
                      setNameTouched(false);
                      syncDraft({
                        sourceMode: '复用已有组件',
                        action: '复用组件',
                        componentName: existingMatch.componentName,
                      });
                    }}
                  >
                    复用已有组件
                  </button>
                  <button
                    type="button"
                    className={resolution === 'new' ? 'di-segment-pill di-segment-pill--active' : 'di-segment-pill'}
                    onClick={() => {
                      const nextName = getUniqueComponentName(getComponentNameByType(type, selected, container), localDrafts, selected);
                      setResolution('new');
                      setNameTouched(false);
                      syncDraft({
                        sourceMode: '新建同类组件',
                        action: '创建组件',
                        componentName: nextName,
                      });
                    }}
                  >
                    新建同类组件
                  </button>
                </div>
              </div>
            ) : null}
            <label className="di-component-create-field di-component-create-field--wide">
              <span>使用场景</span>
              <input
                value={purpose}
                onChange={event => {
                  const { value } = event.currentTarget;
                  setPurpose(value);
                  syncDraft({ usage: value });
                }}
                placeholder="用于页面顶部主标题展示"
              />
            </label>
          </div>

          <div className="di-component-create-rules">
            <div className="di-component-create-rules-title">组件规则</div>
            <ul>
              {rulePreview.map(rule => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="di-component-create-actions">
          <button type="button" className="di-btn-save" onClick={handleSubmit}>
            {submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
