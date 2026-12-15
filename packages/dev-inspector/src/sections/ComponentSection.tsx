import { ChevronDown } from 'lucide-react';
import { getUniqueElementSelector } from '../selection';
import { getComponentCapability } from '../capabilities';
import type { ComponentCapability, ComponentTextSlotDefinition } from '../capabilities';
import { getClasses, getComponentDisplayName, getInspectorComponentMeta, inferBadgeStatus } from '../component-identity';
import type { BadgeStatusKey, ButtonVariantKey, CardVariantKey } from '../component-identity';
import type { ComponentElementInfo } from '../dom-target';
import {
  BADGE_STATUS_OPTIONS,
  BUTTON_VARIANT_OPTIONS,
  CARD_VARIANT_OPTIONS,
  ICON_COLOR_OPTIONS,
  getComponentSlotElement,
} from '../component-mutations';
import type { ButtonSizeKey, IconColorKey } from '../component-mutations';
import { MatchBadge } from '../components/InspectorControls';

export type VisibleChildSlot = {
  slot: ComponentTextSlotDefinition;
  value: string;
  element: Element | null;
};

export type ComponentSectionProps = {
  selected: Element;
  componentDisplayName: string;
  technicalName: string;
  componentCapability: ComponentCapability | null;
  componentInfoOpen: boolean;
  onToggleComponentInfo: () => void;
  componentElementInfos: ComponentElementInfo[];
  componentEditableSlots: ComponentTextSlotDefinition[];
  componentTextSlotDrafts: Record<string, string>;
  onUpdateComponentTextSlot: (slot: ComponentTextSlotDefinition, value: string) => void;
  visibleChildSlots: VisibleChildSlot[];
  onUpdateBadgeStatusOnElement: (element: Element, status: BadgeStatusKey) => void;
  onSelectElement: (element: Element) => void;
  componentTextDraft: string;
  onUpdateComponentText: (value: string) => void;
  activeButtonVariant: ButtonVariantKey;
  onUpdateComponentVariant: (variant: ButtonVariantKey) => void;
  activeCardVariant: CardVariantKey;
  onUpdateCardVariant: (variant: CardVariantKey) => void;
  activeIconColor: IconColorKey;
  onUpdateIconColor: (color: IconColorKey) => void;
  activeBadgeStatus: BadgeStatusKey;
  onUpdateBadgeStatus: (status: BadgeStatusKey) => void;
  activeButtonSize: ButtonSizeKey;
  componentSizeOptions: Array<{ key: ButtonSizeKey; label: string; title: string }>;
  onUpdateComponentSize: (size: ButtonSizeKey) => void;
};

export function ComponentSection({
  selected,
  componentDisplayName,
  technicalName,
  componentCapability,
  componentInfoOpen,
  onToggleComponentInfo,
  componentElementInfos,
  componentEditableSlots,
  componentTextSlotDrafts,
  onUpdateComponentTextSlot,
  visibleChildSlots,
  onUpdateBadgeStatusOnElement,
  onSelectElement,
  componentTextDraft,
  onUpdateComponentText,
  activeButtonVariant,
  onUpdateComponentVariant,
  activeCardVariant,
  onUpdateCardVariant,
  activeIconColor,
  onUpdateIconColor,
  activeBadgeStatus,
  onUpdateBadgeStatus,
  activeButtonSize,
  componentSizeOptions,
  onUpdateComponentSize,
}: ComponentSectionProps) {
  return (
    <div className="di-section">
      <div className="di-section-title">组件</div>
      <div className="di-component-card" data-di-hint="component">
        <div className="di-component-head">
          <div className="di-component-main">
            <div className="di-component-title-row">
              <span className="di-component-name">{componentDisplayName}</span>
              {!componentCapability && (
                <MatchBadge
                  label="待补充"
                  tone="pending"
                  tooltip="当前还没有可复用规则，先按当前样式处理，后续可补充到设计库。"
                />
              )}
            </div>
          </div>
          <button
            type="button"
            className={`di-component-meta-toggle${componentInfoOpen ? ' di-component-meta-toggle--on' : ''}`}
            onClick={onToggleComponentInfo}
            aria-expanded={componentInfoOpen}
            aria-label={componentInfoOpen ? '收起元素信息' : '查看元素信息'}
            title={componentInfoOpen ? '收起元素信息' : '查看元素信息'}
          >
            <span>元素信息</span>
            <ChevronDown size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
        <div className="di-component-meta-block">
          {componentInfoOpen && (
            <div className="di-component-info-panel">
              <code className="di-selection-technical-name">{technicalName}</code>
              {componentElementInfos.length > 0 && (
                <div className="di-component-info-elements">
                  <div className="di-component-info-element-list">
                    {componentElementInfos.map(item => (
                      <section className="di-component-info-element-card" key={item.key}>
                        <div className="di-component-info-element-head">
                          <span className="di-component-info-element-label">{item.label}</span>
                        </div>
                        <dl className="di-component-info-element-meta">
                          <div className="di-component-info-row">
                            <dt>内容</dt>
                            <dd title={item.text}>{item.text}</dd>
                          </div>
                          <div className="di-component-info-row">
                            <dt>样式</dt>
                            <dd title={item.style}>{item.style}</dd>
                          </div>
                          <div className="di-component-info-row">
                            <dt>间距</dt>
                            <dd title={item.spacing}>{item.spacing}</dd>
                          </div>
                        </dl>
                      </section>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        {componentCapability && (
          <div className="di-component-fields">
            {componentEditableSlots.map(slot => (
              <label
                className="di-component-field di-component-field--text"
                key={slot.key}
                data-di-hint="text"
                data-di-hint-label={slot.label}
                data-di-hint-target={getUniqueElementSelector(getComponentSlotElement(selected, slot) ?? selected, '*')}
              >
                <span>{slot.label}</span>
                <input
                  className="di-component-text-input"
                  value={componentTextSlotDrafts[slot.key] ?? ''}
                  onChange={event => onUpdateComponentTextSlot(slot, event.currentTarget.value)}
                />
              </label>
            ))}
            {visibleChildSlots.length > 0 && (
              <div className="di-component-field di-component-field--children">
                <span>{visibleChildSlots.length === 1 ? visibleChildSlots[0].slot.label : '可选项'}</span>
                <div className="di-component-child-list">
                  {visibleChildSlots.map(({ slot, value, element }) => {
                    const childMeta = element ? getInspectorComponentMeta(element) : null;
                    const childCapability = getComponentCapability(childMeta);
                    const childName = childMeta ? getComponentDisplayName(childMeta) : slot.label;
                    const childValue = value || childMeta?.variant || childName;
                    const showChildLabel = visibleChildSlots.length > 1;
                    const childBadgeStatus = element && childCapability?.statusKind === 'badge'
                      ? inferBadgeStatus(getClasses(element))
                      : null;
                    return (
                      <div
                        className={`di-component-child-item${showChildLabel ? ' di-component-child-item--with-label' : ''}`}
                        key={slot.key}
                        data-di-hint="component"
                        data-di-hint-label={childName}
                        data-di-hint-target={element ? getUniqueElementSelector(element, element.tagName.toLowerCase()) : undefined}
                      >
                        {showChildLabel && <span className="di-component-child-label">{slot.label}</span>}
                        {element && childCapability?.statusKind === 'badge' ? (
                          <div className="di-component-child-variant-grid" role="group" aria-label={`${childName} 状态`}>
                            {BADGE_STATUS_OPTIONS.map(option => (
                              <button
                                key={option.key}
                                type="button"
                                className={`di-component-child-variant-tile${childBadgeStatus === option.key ? ' di-component-child-variant-tile--on' : ''}`}
                                onClick={() => onUpdateBadgeStatusOnElement(element, option.key)}
                                title={`${childName} · ${option.label}`}
                              >
                                {option.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <>
                            <span className="di-component-child-value">{childValue}</span>
                            <button
                              type="button"
                              className="di-component-child-select"
                              onClick={() => { if (element) onSelectElement(element); }}
                              title={`选择 ${childName}`}
                            >
                              选择
                            </button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
            {componentCapability.editableText && (
              <label className="di-component-field di-component-field--text">
                <span>文案</span>
                <input
                  className="di-component-text-input"
                  value={componentTextDraft}
                  onChange={event => onUpdateComponentText(event.currentTarget.value)}
                />
              </label>
            )}
            {componentCapability.variantKind === 'button' && (
              <div className="di-component-field">
                <span>变体</span>
                <div className="di-component-segment" role="group" aria-label="按钮变体">
                  {BUTTON_VARIANT_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={`di-component-segment-btn${activeButtonVariant === option.key ? ' di-component-segment-btn--on' : ''}`}
                      onClick={() => onUpdateComponentVariant(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {componentCapability.variantKind === 'card' && (
              <div className="di-component-field">
                <span>展示</span>
                <div className="di-component-segment" role="group" aria-label="卡片展示方式">
                  {CARD_VARIANT_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={`di-component-segment-btn${activeCardVariant === option.key ? ' di-component-segment-btn--on' : ''}`}
                      onClick={() => onUpdateCardVariant(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {componentCapability.colorKind === 'icon' && (
              <div className="di-component-field">
                <span>颜色</span>
                <div className="di-component-segment di-component-segment--tone" role="group" aria-label="图标颜色">
                  {ICON_COLOR_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={`di-component-segment-btn${activeIconColor === option.key ? ' di-component-segment-btn--on' : ''}`}
                      onClick={() => onUpdateIconColor(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {componentCapability.statusKind === 'badge' && (
              <div className="di-component-field">
                <span>状态</span>
                <div className="di-component-variant-grid" role="group" aria-label="标签状态">
                  {BADGE_STATUS_OPTIONS.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={`di-component-variant-tile${activeBadgeStatus === option.key ? ' di-component-variant-tile--on' : ''}`}
                      onClick={() => onUpdateBadgeStatus(option.key)}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {componentCapability.sizeKind && (
              <div className="di-component-field">
                <span>尺寸</span>
                <div className="di-component-segment di-component-segment--size" role="group" aria-label="组件尺寸">
                  {componentSizeOptions.map(option => (
                    <button
                      key={option.key}
                      type="button"
                      className={`di-component-segment-btn${activeButtonSize === option.key ? ' di-component-segment-btn--on' : ''}`}
                      onClick={() => onUpdateComponentSize(option.key)}
                      title={option.title}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
