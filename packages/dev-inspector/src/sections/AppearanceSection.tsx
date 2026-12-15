import type { Dispatch, SetStateAction } from 'react';
import { Plus } from 'lucide-react';
import { createColorEvidence } from '../color-evidence';
import type { ContainerStyleOption, DevInspectorTokenConfig } from '../config';
import { isInsidePanel } from '../dom-target';
import {
  BORDER_STYLE_OPTIONS,
  calcDropPos,
  formatLengthControlValue,
  getContainerStyle,
  isTransparentColor,
  isZeroLengthValue,
  matchPreset,
  normalizeCssLengthInput,
  supportsCssValue,
} from '../style-values';
import { ColorDropdown, ColorSelectButton, CustomSelectButton } from '../components/InspectorControls';
import type { ColorDisplayInfo } from './TextSection';

export type AppearanceSectionProps = {
  selected: Element;
  colorPalette: DevInspectorTokenConfig['colorPalette'];
  tokenLabels: DevInspectorTokenConfig['tokenLabels'];
  radiusPresets: DevInspectorTokenConfig['radiusPresets'];
  borderWidthSteps: DevInspectorTokenConfig['borderWidthSteps'];
  containerStyles: ContainerStyleOption[];
  colors: Record<string, string>;
  pendingColors: Record<string, string>;
  borderWidthVal: string;
  pendingBorderWidth: string;
  borderStyleVal: string;
  pendingBorderStyle: string;
  borderColorVal: string;
  pendingBorderColor: string;
  radiusVal: string;
  pendingRadius: string;
  customRadius: string;
  containerCustomMode: boolean;
  showContainerStyleDrop: boolean;
  expandedColor: string | null;
  expandedBorderColor: boolean;
  showBorderWidthDrop: boolean;
  showStyleDrop: boolean;
  showRadiusDrop: boolean;
  dropPos: { top: number; left: number };
  getColorDisplayLabel: (val: string, context?: { target: Element; prop: string }) => ColorDisplayInfo;
  onDropPosChange: (pos: { top: number; left: number }) => void;
  onContainerCustomModeChange: (value: boolean) => void;
  onShowContainerStyleDropChange: Dispatch<SetStateAction<boolean>>;
  onExpandedColorChange: (value: string | null) => void;
  onExpandedBorderColorChange: Dispatch<SetStateAction<boolean>>;
  onShowBorderWidthDropChange: Dispatch<SetStateAction<boolean>>;
  onShowStyleDropChange: Dispatch<SetStateAction<boolean>>;
  onShowRadiusDropChange: Dispatch<SetStateAction<boolean>>;
  onPendingColorsChange: Dispatch<SetStateAction<Record<string, string>>>;
  onPendingBorderColorChange: (value: string) => void;
  onPendingBorderWidthChange: (value: string) => void;
  onPendingBorderStyleChange: (value: string) => void;
  onPendingRadiusChange: (value: string) => void;
  onCustomRadiusChange: (value: string) => void;
  onApplyContainerStyle: (style: ContainerStyleOption) => void;
  onLiveApply: (prop: string, val: string) => void;
  onAddToken: (val: string, cssProp?: string) => void;
};

const CHEVRON_ICON = (
  <svg width="8" height="5" viewBox="0 0 8 5" fill="none" aria-hidden="true">
    <path d="M1 1l3 3 3-3" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export function AppearanceSection({
  selected,
  colorPalette,
  tokenLabels,
  radiusPresets,
  borderWidthSteps,
  containerStyles,
  colors,
  pendingColors,
  borderWidthVal,
  pendingBorderWidth,
  borderStyleVal,
  pendingBorderStyle,
  borderColorVal,
  pendingBorderColor,
  radiusVal,
  pendingRadius,
  customRadius,
  containerCustomMode,
  showContainerStyleDrop,
  expandedColor,
  expandedBorderColor,
  showBorderWidthDrop,
  showStyleDrop,
  showRadiusDrop,
  dropPos,
  getColorDisplayLabel,
  onDropPosChange,
  onContainerCustomModeChange,
  onShowContainerStyleDropChange,
  onExpandedColorChange,
  onExpandedBorderColorChange,
  onShowBorderWidthDropChange,
  onShowStyleDropChange,
  onShowRadiusDropChange,
  onPendingColorsChange,
  onPendingBorderColorChange,
  onPendingBorderWidthChange,
  onPendingBorderStyleChange,
  onPendingRadiusChange,
  onCustomRadiusChange,
  onApplyContainerStyle,
  onLiveApply,
  onAddToken,
}: AppearanceSectionProps) {
  const curBackgroundColor = pendingColors['background-color'] ?? colors['background-color'] ?? 'transparent';
  const curBorderWidth = pendingBorderWidth || borderWidthVal || '0px';
  const curBorderStyleValue = pendingBorderStyle || borderStyleVal || 'none';
  const curBorderColor = pendingBorderColor || borderColorVal || 'transparent';
  const curBorderRadius = pendingRadius || radiusVal || '0px';
  const curContainerPreset = getContainerStyle(
    curBackgroundColor,
    curBorderWidth,
    curBorderStyleValue,
    curBorderColor,
    curBorderRadius,
    containerStyles,
  );
  const showContainerCustomControls = containerCustomMode || !curContainerPreset;
  const curLineOpt = BORDER_STYLE_OPTIONS.find(o => o.value === curBorderStyleValue) ?? BORDER_STYLE_OPTIONS[0];
  const curRadiusPreset = matchPreset(radiusPresets, curBorderRadius);
  const { label: backgroundLabel, sub: backgroundSub, isHardcoded: backgroundHard } = getColorDisplayLabel(
    curBackgroundColor,
    { target: selected, prop: 'background-color' },
  );
  const { label: borderColorLabel, sub: borderColorSub, isHardcoded: borderColorHard } = getColorDisplayLabel(
    curBorderColor,
    { target: selected, prop: 'border-top-color' },
  );
  const backgroundIsEmpty = isTransparentColor(curBackgroundColor);
  const borderColorIsEmpty = isTransparentColor(curBorderColor);
  const hasVisibleBorder = !isZeroLengthValue(curBorderWidth)
    && curBorderStyleValue !== 'none'
    && !borderColorIsEmpty;
  const isAppearanceEmpty = backgroundIsEmpty
    && !hasVisibleBorder
    && isZeroLengthValue(curBorderRadius);
  const borderSummary = `${formatLengthControlValue(curBorderWidth)} / ${curLineOpt.title} / ${formatLengthControlValue(curBorderRadius)}`;
  const containerSummary = `${backgroundLabel} / ${borderSummary}`;

  const ensureVisibleBorder = () => {
    if (curBorderWidth === '0px') {
      onPendingBorderWidthChange('1px');
      onLiveApply('border-width', '1px');
    }
    if (curBorderStyleValue === 'none') {
      onPendingBorderStyleChange('solid');
      onLiveApply('border-style', 'solid');
    }
  };

  return (
    <div className="di-section di-appearance-section" data-di-hint="appearance">
      {isAppearanceEmpty && !containerCustomMode ? (
        <div className="di-section-title-row di-section-title-row--action di-section-title-row--empty">
          <div className="di-section-title">外观</div>
          <button
            type="button"
            className="di-section-icon-action"
            onClick={() => onContainerCustomModeChange(true)}
            title="添加外观"
            aria-label="添加外观"
          >
            <Plus size={14} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <>
          <div className="di-section-title">外观</div>
          <div className={`di-container-toolbar di-appearance-toolbar${showContainerCustomControls ? ' di-container-toolbar--custom di-appearance-toolbar--custom' : ''}`}>
            <div className="di-typography-control-wrap di-appearance-field">
              {showContainerCustomControls && <span className="di-appearance-field-label">样式</span>}
              {showContainerCustomControls ? (
                <CustomSelectButton
                  title="自定义容器样式"
                  onClick={e => {
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    onDropPosChange(calcDropPos(r));
                    onExpandedBorderColorChange(false);
                    onShowBorderWidthDropChange(false);
                    onShowStyleDropChange(false);
                    onShowRadiusDropChange(false);
                    onShowContainerStyleDropChange(v => !v);
                  }}
                />
              ) : (
                <button
                  className="di-typography-control di-typography-control--style-compact"
                  type="button"
                  title="容器样式"
                  onClick={e => {
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    onDropPosChange(calcDropPos(r));
                    onExpandedBorderColorChange(false);
                    onShowBorderWidthDropChange(false);
                    onShowStyleDropChange(false);
                    onShowRadiusDropChange(false);
                    onShowContainerStyleDropChange(v => !v);
                  }}
                >
                  <span className="di-token-name">{curContainerPreset?.label}</span>
                  {CHEVRON_ICON}
                </button>
              )}
              {showContainerStyleDrop && (
                <>
                  <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowContainerStyleDropChange(false)} />
                  <div className="di-border-style-drop di-container-preset-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                    {containerStyles.map(style => (
                      <button
                        key={style.key}
                        className={`di-border-style-drop-item${!showContainerCustomControls && curContainerPreset?.key === style.key ? ' di-border-style-drop-item--on' : ''}`}
                        onClick={() => {
                          onApplyContainerStyle(style);
                          onShowContainerStyleDropChange(false);
                        }}
                      >
                        <span className="di-border-style-label">{style.label}</span>
                        <span className="di-typography-style-drop-meta">
                          <span className="di-border-style-name">{`${style.backgroundVar || style.backgroundColor} / ${formatLengthControlValue(style.borderWidth)} ${BORDER_STYLE_OPTIONS.find(o => o.value === style.borderStyle)?.title ?? style.borderStyle} / ${formatLengthControlValue(style.borderRadius)}`}</span>
                          <span className="di-shadow-drop-value">{style.colorVar || style.borderColor}</span>
                        </span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className={`di-border-style-drop-item${showContainerCustomControls ? ' di-border-style-drop-item--on' : ''}`}
                      onClick={() => {
                        onContainerCustomModeChange(true);
                        onShowContainerStyleDropChange(false);
                      }}
                    >
                      <span className="di-border-style-label">自定义</span>
                      <span className="di-typography-style-drop-meta">
                        <span className="di-border-style-name">{containerSummary}</span>
                        <span className="di-shadow-drop-value">使用右侧单项调整</span>
                      </span>
                    </button>
                  </div>
                </>
              )}
            </div>

            {showContainerCustomControls ? (
              <>
                <div className="di-typography-control-wrap di-appearance-field" data-di-hint="background">
                  <span className="di-appearance-field-label">背景</span>
                  <ColorSelectButton
                    className="di-typography-control di-typography-control--color"
                    value={backgroundIsEmpty ? 'transparent' : curBackgroundColor}
                    label={backgroundIsEmpty ? '无' : backgroundLabel}
                    sub={backgroundSub}
                    isHardcoded={backgroundHard || backgroundIsEmpty}
                    title="背景色"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowContainerStyleDropChange(false);
                      onExpandedBorderColorChange(false);
                      onShowBorderWidthDropChange(false);
                      onShowStyleDropChange(false);
                      onShowRadiusDropChange(false);
                      onExpandedColorChange(expandedColor === 'background-color' ? null : 'background-color');
                    }}
                  />
                  {expandedColor === 'background-color' && (
                    <ColorDropdown
                      value={backgroundIsEmpty ? '' : curBackgroundColor}
                      pos={dropPos}
                      colorPalette={colorPalette}
                      tokenLabels={tokenLabels}
                      selectedToken={createColorEvidence(document, isInsidePanel).binding(selected, 'background-color').token || ''}
                      onChange={(c, token) => {
                        const next = token ? `var(${token})` : c;
                        onContainerCustomModeChange(true);
                        onPendingColorsChange(prev => ({ ...prev, 'background-color': next }));
                        onLiveApply('background-color', next);
                      }}
                      onClose={() => onExpandedColorChange(null)}
                      onAddToken={v => onAddToken(v, 'background-color')}
                    />
                  )}
                </div>

                <div className="di-typography-control-wrap di-appearance-field" data-di-hint="border">
                  <span className="di-appearance-field-label">边框</span>
                  <ColorSelectButton
                    className="di-typography-control di-typography-control--color"
                    value={borderColorIsEmpty ? 'transparent' : curBorderColor}
                    label={borderColorIsEmpty ? '无' : borderColorLabel}
                    sub={borderColorSub}
                    isHardcoded={borderColorHard || borderColorIsEmpty}
                    title="边框颜色"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowContainerStyleDropChange(false);
                      onExpandedColorChange(null);
                      onShowBorderWidthDropChange(false);
                      onShowStyleDropChange(false);
                      onShowRadiusDropChange(false);
                      onExpandedBorderColorChange(v => !v);
                    }}
                  />
                  {expandedBorderColor && (
                    <ColorDropdown
                      value={borderColorIsEmpty ? '' : curBorderColor}
                      pos={dropPos}
                      colorPalette={colorPalette}
                      tokenLabels={tokenLabels}
                      selectedToken={createColorEvidence(document, isInsidePanel).binding(selected, 'border-top-color').token || ''}
                      onChange={(c, token) => {
                        const next = token ? `var(${token})` : c;
                        onContainerCustomModeChange(true);
                        onPendingBorderColorChange(next);
                        onLiveApply('border-color', next);
                        ensureVisibleBorder();
                      }}
                      onClose={() => onExpandedBorderColorChange(false)}
                      onAddToken={v => onAddToken(v, 'border-color')}
                    />
                  )}
                </div>

                <div className="di-typography-control-wrap di-appearance-field" data-di-hint="border">
                  <span className="di-appearance-field-label">粗细</span>
                  <button
                    className="di-typography-control di-border-control--width"
                    type="button"
                    title="边框粗细"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowContainerStyleDropChange(false);
                      onExpandedBorderColorChange(false);
                      onShowStyleDropChange(false);
                      onShowRadiusDropChange(false);
                      onShowBorderWidthDropChange(v => !v);
                    }}
                  >
                    <span className="di-typography-control-value">{formatLengthControlValue(curBorderWidth)}</span>
                    {CHEVRON_ICON}
                  </button>
                  {showBorderWidthDrop && (
                    <>
                      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowBorderWidthDropChange(false)} />
                      <div className="di-border-style-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                        {borderWidthSteps.map(step => (
                          <button
                            key={step}
                            className={`di-border-style-drop-item${curBorderWidth === step ? ' di-border-style-drop-item--on' : ''}`}
                            onClick={() => {
                              onContainerCustomModeChange(true);
                              onPendingBorderWidthChange(step);
                              onLiveApply('border-width', step);
                              if (step === '0px') {
                                onPendingBorderStyleChange('none');
                                onLiveApply('border-style', 'none');
                              } else if (curBorderStyleValue === 'none') {
                                onPendingBorderStyleChange('solid');
                                onLiveApply('border-style', 'solid');
                              }
                              onShowBorderWidthDropChange(false);
                            }}
                          >
                            <span className="di-border-style-name">{formatLengthControlValue(step)}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="di-typography-control-wrap di-appearance-field" data-di-hint="border">
                  <span className="di-appearance-field-label">线条</span>
                  <button
                    className="di-typography-control di-border-control--line"
                    type="button"
                    title="边框线型"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowContainerStyleDropChange(false);
                      onExpandedBorderColorChange(false);
                      onShowBorderWidthDropChange(false);
                      onShowRadiusDropChange(false);
                      onShowStyleDropChange(v => !v);
                    }}
                  >
                    <span className="di-border-style-label" style={curLineOpt.value === 'none' ? { color: '#9ca3af' } : undefined}>{curLineOpt.label}</span>
                    <span className="di-typography-control-value">{curLineOpt.title}</span>
                    {CHEVRON_ICON}
                  </button>
                  {showStyleDrop && (
                    <>
                      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowStyleDropChange(false)} />
                      <div className="di-border-style-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                        {BORDER_STYLE_OPTIONS.map(opt => (
                          <button
                            key={opt.value}
                            className={`di-border-style-drop-item${curBorderStyleValue === opt.value ? ' di-border-style-drop-item--on' : ''}`}
                            onClick={() => {
                              onContainerCustomModeChange(true);
                              onPendingBorderStyleChange(opt.value);
                              onLiveApply('border-style', opt.value);
                              if (opt.value === 'none') {
                                onPendingBorderWidthChange('0px');
                                onLiveApply('border-width', '0px');
                              } else if (curBorderWidth === '0px') {
                                onPendingBorderWidthChange('1px');
                                onLiveApply('border-width', '1px');
                              }
                              onShowStyleDropChange(false);
                            }}
                          >
                            <span className="di-border-style-label" style={opt.value === 'none' ? { color: '#9ca3af' } : undefined}>{opt.label}</span>
                            <span className="di-border-style-name">{opt.title}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="di-typography-control-wrap di-appearance-field" data-di-hint="radius">
                  <span className="di-appearance-field-label">圆角</span>
                  <button
                    className="di-typography-control di-border-control--radius"
                    type="button"
                    title="圆角"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowContainerStyleDropChange(false);
                      onExpandedBorderColorChange(false);
                      onShowBorderWidthDropChange(false);
                      onShowStyleDropChange(false);
                      onCustomRadiusChange(curBorderRadius === '0px' ? '' : formatLengthControlValue(curBorderRadius));
                      onShowRadiusDropChange(v => !v);
                    }}
                  >
                    {curRadiusPreset && <span className="di-border-style-label">{curRadiusPreset.label}</span>}
                    <span className="di-typography-control-value">{formatLengthControlValue(curBorderRadius)}</span>
                    {CHEVRON_ICON}
                  </button>
                  {showRadiusDrop && (
                    <>
                      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowRadiusDropChange(false)} />
                      <div className="di-border-style-drop di-radius-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                        {radiusPresets.map(opt => (
                          <button
                            key={opt.label}
                            className={`di-border-style-drop-item${curRadiusPreset?.value === opt.value ? ' di-border-style-drop-item--on' : ''}`}
                            onClick={() => {
                              onContainerCustomModeChange(true);
                              onPendingRadiusChange(opt.value);
                              onCustomRadiusChange('');
                              onLiveApply('border-radius', opt.value);
                              onShowRadiusDropChange(false);
                            }}
                          >
                            <span className="di-border-style-label">{opt.label}</span>
                            {opt.sub && <span className="di-border-style-name">{formatLengthControlValue(opt.sub)}</span>}
                          </button>
                        ))}
                        <div className="di-dropdown-custom">
                          <input
                            className="di-dropdown-custom-input"
                            value={customRadius}
                            placeholder="12"
                            onChange={(e) => {
                              const draft = e.target.value;
                              const next = normalizeCssLengthInput(draft);
                              onCustomRadiusChange(draft);
                              if (!next || !supportsCssValue('border-radius', next)) return;
                              onContainerCustomModeChange(true);
                              onPendingRadiusChange(next);
                              onLiveApply('border-radius', next);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const next = normalizeCssLengthInput(customRadius);
                                if (!next || !supportsCssValue('border-radius', next)) return;
                                onContainerCustomModeChange(true);
                                onPendingRadiusChange(next);
                                onLiveApply('border-radius', next);
                                onShowRadiusDropChange(false);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="di-dropdown-custom-apply"
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = normalizeCssLengthInput(customRadius);
                              if (!next || !supportsCssValue('border-radius', next)) return;
                              onContainerCustomModeChange(true);
                              onPendingRadiusChange(next);
                              onLiveApply('border-radius', next);
                              onShowRadiusDropChange(false);
                            }}
                          >
                            应用
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              <div className="di-typography-readout" aria-label="当前容器样式参数">
                <span className="di-typography-readout-line">{containerSummary}</span>
                <span className="di-typography-readout-token">
                  {`${curContainerPreset?.backgroundVar || curBackgroundColor} / ${curContainerPreset?.colorVar || curBorderColor}`}
                </span>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
