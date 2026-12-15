import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Plus } from 'lucide-react';
import type { DevInspectorTokenConfig } from '../config';
import {
  EMPTY_CUSTOM_SHADOW_PARTS,
  buildShadowValue,
  calcDropPos,
  canonicalizeShadowValue,
  formatLengthControlValue,
  formatShadowDisplay,
  getShadowDisplay,
  parseShadowParts,
} from '../style-values';
import type { ShadowParts } from '../style-values';
import {
  AxisNumberInput,
  ColorDropdown,
  ColorSelectButton,
  SourcePickerButton,
} from '../components/InspectorControls';
import type { ColorDisplayInfo } from './TextSection';

export type ShadowOption = {
  cssVar: string;
  value: string;
  label: string;
  usage: string;
};

export type ShadowSectionProps = {
  renderReset: ReactNode;
  hasShadowChanges: boolean;
  colorPalette: DevInspectorTokenConfig['colorPalette'];
  shadowTokens: DevInspectorTokenConfig['shadowTokens'];
  shadowOptions: ShadowOption[];
  shadowVal: string;
  shadowAuthoredVal: string;
  pendingShadow: string;
  shadowCustomMode: boolean;
  showShadowDrop: boolean;
  showShadowColorDrop: boolean;
  dropPos: { top: number; left: number };
  getColorDisplayLabel: (val: string) => ColorDisplayInfo;
  onDropPosChange: (pos: { top: number; left: number }) => void;
  onPendingShadowChange: (value: string) => void;
  onShadowCustomModeChange: (value: boolean) => void;
  onShowShadowDropChange: Dispatch<SetStateAction<boolean>>;
  onShowShadowColorDropChange: Dispatch<SetStateAction<boolean>>;
  onLiveApply: (prop: string, val: string) => void;
  onSetCustomShadowPart: (part: keyof ShadowParts, value: string) => void;
  onStepCustomShadowPart: (part: Exclude<keyof ShadowParts, 'color'>, delta: number) => void;
};

export function ShadowSection({
  renderReset,
  hasShadowChanges,
  colorPalette,
  shadowTokens,
  shadowOptions,
  shadowVal,
  shadowAuthoredVal,
  pendingShadow,
  shadowCustomMode,
  showShadowDrop,
  showShadowColorDrop,
  dropPos,
  getColorDisplayLabel,
  onDropPosChange,
  onPendingShadowChange,
  onShadowCustomModeChange,
  onShowShadowDropChange,
  onShowShadowColorDropChange,
  onLiveApply,
  onSetCustomShadowPart,
  onStepCustomShadowPart,
}: ShadowSectionProps) {
  const activeShadow = pendingShadow || shadowVal;
  const activeShadowAuthored = pendingShadow ? pendingShadow : shadowAuthoredVal;
  const matchedOption = shadowOptions.find(
    option => canonicalizeShadowValue(option.value) === canonicalizeShadowValue(activeShadow),
  ) ?? null;
  const activeOption = matchedOption ?? shadowOptions[0];
  const isShadowCustom = shadowCustomMode || (!matchedOption && activeShadow !== 'none');
  const shadowDisplay = isShadowCustom
    ? { label: '自定义', sub: formatShadowDisplay(activeShadow), isHardcoded: true }
    : getShadowDisplay(activeShadow, activeShadowAuthored, shadowTokens);
  const shadowParts = parseShadowParts(activeShadow);
  const { label: shadowColorLabel, sub: shadowColorSub, isHardcoded: shadowColorHard } = getColorDisplayLabel(shadowParts.color);
  const shadowControlLabel = isShadowCustom ? '自定义' : activeOption.label;
  const isShadowEmpty = !isShadowCustom && activeShadow === 'none';
  const hasShadowSourceOptions = shadowOptions.some(option => Boolean(option.cssVar));

  const openShadowMenu = (trigger: HTMLElement) => {
    const r = trigger.getBoundingClientRect();
    onDropPosChange(calcDropPos(r));
    onShowShadowDropChange(v => !v);
  };

  const addCustomShadow = () => {
    const value = buildShadowValue(EMPTY_CUSTOM_SHADOW_PARTS);
    onPendingShadowChange(value);
    onShadowCustomModeChange(true);
    onLiveApply('box-shadow', value);
    onShowShadowDropChange(false);
  };

  const shadowDrop = showShadowDrop ? (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowShadowDropChange(false)} />
      <div className="di-border-style-drop di-shadow-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
        {shadowOptions.map(option => {
          const isOn = !isShadowCustom && canonicalizeShadowValue(option.value) === canonicalizeShadowValue(activeShadow);
          return (
            <button
              key={option.cssVar || option.label}
              className={`di-border-style-drop-item${isOn ? ' di-border-style-drop-item--on' : ''}`}
              onClick={() => {
                onPendingShadowChange(option.value);
                onShadowCustomModeChange(false);
                onLiveApply('box-shadow', option.value);
                onShowShadowDropChange(false);
              }}
            >
              <span className="di-border-style-label" style={option.cssVar ? undefined : { color: '#9ca3af' }}>{option.label}</span>
              <span className="di-shadow-drop-meta">
                <span className="di-border-style-name">{option.cssVar || option.usage}</span>
                {option.cssVar && <span className="di-shadow-drop-value">{option.value}</span>}
              </span>
            </button>
          );
        })}
        <button
          className={`di-border-style-drop-item${isShadowCustom ? ' di-border-style-drop-item--on' : ''}`}
          onClick={addCustomShadow}
        >
          <span className="di-custom-option-label">自定义</span>
          <span className="di-shadow-drop-meta">
            <span className="di-border-style-name">手动调整参数</span>
            <span className="di-shadow-drop-value">X / Y / 模糊 / 扩散 / 颜色</span>
          </span>
        </button>
      </div>
    </>
  ) : null;

  return (
    <div className="di-section di-shadow-section" data-di-hint="shadow">
      <div className="di-shadow-panel">
        {isShadowEmpty ? (
          <div className="di-section-title-row di-section-title-row--action di-section-title-row--empty">
            <div className="di-section-title">阴影</div>
            <button
              type="button"
              className="di-section-icon-action"
              onClick={addCustomShadow}
              title="添加阴影"
              aria-label="添加阴影"
            >
              <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <>
            <div className="di-section-title-row di-section-title-row--action">
              <div className="di-section-title">阴影</div>
              {renderReset}
            </div>
            <div className={`di-shadow-card${hasShadowChanges ? ' di-shadow-card--with-reset' : ''}`}>
              <div className="di-shadow-field-row">
                <span className="di-text-field-label">样式</span>
                {isShadowCustom ? (
                  <div className="di-shadow-custom-toolbar">
                    <ColorSelectButton
                      className="di-color-select--fill"
                      value={shadowParts.color}
                      label={shadowColorLabel}
                      sub={shadowColorSub}
                      isHardcoded={shadowColorHard}
                      title="阴影颜色"
                      onClick={event => {
                        const r = (event.currentTarget as HTMLElement).getBoundingClientRect();
                        onDropPosChange(calcDropPos(r));
                        onShowShadowColorDropChange(v => !v);
                      }}
                    />
                    {hasShadowSourceOptions && (
                      <SourcePickerButton
                        className="di-source-action--field"
                        title="选择阴影 token"
                        onClick={event => openShadowMenu(event.currentTarget)}
                      />
                    )}
                  </div>
                ) : (
                  <div className="di-shadow-toolbar">
                    <ColorSelectButton
                      className="di-color-select--fill di-color-select--shadow"
                      value="#ffffff"
                      label={shadowControlLabel}
                      sub={shadowDisplay.sub}
                      isHardcoded={!activeOption.cssVar}
                      title="阴影"
                      swatchClassName="di-color-select-swatch--shadow"
                      swatchStyle={{ boxShadow: activeShadow }}
                      onClick={event => openShadowMenu(event.currentTarget)}
                    />
                  </div>
                )}
              </div>
              {isShadowCustom && (
                <div className="di-shadow-field-row di-shadow-field-row--params">
                  <span className="di-text-field-label">参数</span>
                  <div className="di-shadow-custom-grid">
                    {([
                      { key: 'x', label: 'X', value: shadowParts.x },
                      { key: 'y', label: 'Y', value: shadowParts.y },
                      { key: 'blur', label: '模糊', value: shadowParts.blur },
                      { key: 'spread', label: '扩散', value: shadowParts.spread },
                    ] as const).map(item => (
                      <div className="di-shadow-custom-row" key={item.key}>
                        <AxisNumberInput
                          label={item.label}
                          value={formatLengthControlValue(item.value)}
                          ariaLabel={`阴影${item.label}`}
                          inputClassName="di-shadow-custom-input"
                          wideLabel={item.key === 'blur' || item.key === 'spread'}
                          onChangeValue={next => onSetCustomShadowPart(item.key, next)}
                          onStep={delta => onStepCustomShadowPart(item.key, delta)}
                        />
                      </div>
                    ))}
                    {showShadowColorDrop && (
                      <ColorDropdown
                        value={shadowParts.color}
                        pos={dropPos}
                        colorPalette={colorPalette}
                        onChange={color => onSetCustomShadowPart('color', color)}
                        onClose={() => onShowShadowColorDropChange(false)}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        )}
        {shadowDrop}
      </div>
    </div>
  );
}
