import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  ALIGN_ITEMS_OPTIONS,
  JUSTIFY_OPTIONS,
  SIZE_OPTIONS,
  displaySizeValue,
  formatLengthControlValue,
} from '../style-values';
import type { AlignProp, SizeAxis, SizeMode } from '../style-values';
import { AxisNumberInput } from '../components/InspectorControls';

export type LayoutSectionProps = {
  collapsible?: boolean;
  open?: boolean;
  onToggleOpen?: () => void;
  positionAriaLabel: string;
  renderReset: ReactNode;
  displayPosition: { x: number; y: number };
  onChangeTranslateAxis: (axis: 'x' | 'y', value: string) => void;
  onStepTranslateAxis: (axis: 'x' | 'y', delta: number) => void;
  widthVal: string;
  heightVal: string;
  pendingWidth: string;
  pendingHeight: string;
  widthMode: SizeMode;
  heightMode: SizeMode;
  pendingWidthMode: SizeMode | null;
  pendingHeightMode: SizeMode | null;
  sizeDraft: Partial<Record<SizeAxis, string>>;
  onSizeDraftChange: Dispatch<SetStateAction<Partial<Record<SizeAxis, string>>>>;
  onSetSize: (prop: SizeAxis, val: string, mode?: SizeMode) => void;
  onStepSize: (prop: SizeAxis, value: string, delta: number) => void;
  canAlignChildren?: boolean;
  justifyVal?: string;
  alignItemsVal?: string;
  pendingJustifyContent?: string;
  pendingAlignItems?: string;
  onSetAlignment?: (prop: AlignProp, value: string) => void;
};

export function LayoutSection({
  collapsible = false,
  open = true,
  onToggleOpen,
  positionAriaLabel,
  renderReset,
  displayPosition,
  onChangeTranslateAxis,
  onStepTranslateAxis,
  widthVal,
  heightVal,
  pendingWidth,
  pendingHeight,
  widthMode,
  heightMode,
  pendingWidthMode,
  pendingHeightMode,
  sizeDraft,
  onSizeDraftChange,
  onSetSize,
  onStepSize,
  canAlignChildren = false,
  justifyVal = 'normal',
  alignItemsVal = 'normal',
  pendingJustifyContent = '',
  pendingAlignItems = '',
  onSetAlignment,
}: LayoutSectionProps) {
  const isOpen = collapsible ? open : true;

  return (
    <div className={`di-section di-layout-section${collapsible && !isOpen ? ' di-layout-section--collapsed' : ''}`}>
      <div className="di-section-title-row di-section-title-row--action">
        {collapsible ? (
          <>
            <div className="di-section-title-group">
              <div className="di-section-title">布局</div>
            </div>
            <div className="di-section-title-actions">
              {renderReset}
              <button
                type="button"
                className="di-section-icon-action"
                onClick={onToggleOpen}
                title={isOpen ? '收起布局' : '展开布局'}
                aria-label={isOpen ? '收起布局' : '展开布局'}
                aria-expanded={isOpen}
              >
                {isOpen
                  ? <Minus size={14} strokeWidth={2.4} aria-hidden="true" />
                  : <Plus size={14} strokeWidth={2.4} aria-hidden="true" />}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="di-section-title">布局</div>
            {renderReset}
          </>
        )}
      </div>
      {isOpen && (
        <div className="di-layout-grid">
          <div className="di-layout-card di-layout-card--position" data-di-hint="position">
            <div className="di-layout-card-title">位置</div>
            <div className="di-position-fields" aria-label={positionAriaLabel}>
              {([
                { key: 'x', label: 'X', value: displayPosition.x },
                { key: 'y', label: 'Y', value: displayPosition.y },
              ] as const).map(item => (
                <div className="di-position-row" key={item.key} data-di-hint-axis={item.key}>
                  <AxisNumberInput
                    label={item.label}
                    value={formatLengthControlValue(`${Math.round(item.value)}px`)}
                    ariaLabel={`${item.label} 位置`}
                    inputClassName="di-position-value"
                    onChangeValue={next => onChangeTranslateAxis(item.key, next)}
                    onStep={delta => onStepTranslateAxis(item.key, delta)}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="di-layout-card di-layout-card--size" data-di-hint="size">
            <div className="di-layout-card-title">尺寸</div>
            {([
              { key: 'width', label: 'W', current: widthVal, pending: pendingWidth, mode: widthMode, pendingMode: pendingWidthMode },
              { key: 'height', label: 'H', current: heightVal, pending: pendingHeight, mode: heightMode, pendingMode: pendingHeightMode },
            ] as const).map(item => {
              const cur = displaySizeValue(item.pending, item.current);
              const inputVal = formatLengthControlValue(sizeDraft[item.key] ?? cur);
              const activeMode = item.pendingMode ?? item.mode;
              return (
                <div className="di-size-row" key={item.key} data-di-hint-axis={item.key === 'width' ? 'x' : 'y'}>
                  <div className="di-size-field">
                    <AxisNumberInput
                      label={item.label}
                      value={inputVal}
                      ariaLabel={`${item.label} 自定义尺寸`}
                      inputClassName="di-size-value"
                      onChangeValue={next => {
                        onSizeDraftChange(prev => ({ ...prev, [item.key]: next }));
                        onSetSize(item.key, next, 'fixed');
                      }}
                      onFocusValue={() => onSizeDraftChange(prev => ({ ...prev, [item.key]: cur }))}
                      onBlur={() => onSizeDraftChange(prev => {
                        const next = { ...prev };
                        delete next[item.key];
                        return next;
                      })}
                      onStep={delta => onStepSize(item.key, inputVal, delta)}
                      onEnter={event => event.currentTarget.blur()}
                    />
                    <select
                      className="di-size-mode-select"
                      value={activeMode}
                      aria-label={`${item.label} 尺寸模式`}
                      onChange={e => {
                        const mode = e.target.value as SizeMode;
                        onSetSize(item.key, item.current, mode);
                      }}
                    >
                      {SIZE_OPTIONS.map(opt => (
                        <option key={opt.mode} value={opt.mode}>{opt.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          {canAlignChildren && onSetAlignment && (
            <div className="di-layout-card di-layout-card--alignment" data-di-hint="align">
              <div className="di-layout-card-title">对齐</div>
              <div className="di-alignment-fields">
                {([
                  {
                    prop: 'justify-content',
                    label: '水平',
                    value: pendingJustifyContent || justifyVal || 'normal',
                    options: JUSTIFY_OPTIONS,
                  },
                  {
                    prop: 'align-items',
                    label: '垂直',
                    value: pendingAlignItems || alignItemsVal || 'normal',
                    options: ALIGN_ITEMS_OPTIONS,
                  },
                ] as const).map(item => {
                  const selectValue = item.options.some(option => option.value === item.value) ? item.value : 'normal';
                  return (
                    <label className="di-alignment-field" key={item.prop}>
                      <span className="di-alignment-label">{item.label}</span>
                      <select
                        className="di-alignment-select"
                        value={selectValue}
                        aria-label={`${item.label}对齐`}
                        onChange={event => onSetAlignment(item.prop, event.currentTarget.value)}
                      >
                        {item.options.map(option => (
                          <option key={option.value} value={option.value}>{option.label}</option>
                        ))}
                      </select>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
