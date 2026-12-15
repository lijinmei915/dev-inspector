import type { Dispatch, ReactNode, SetStateAction } from 'react';
import type { DevInspectorTokenConfig, TypographyStyleOption } from '../config';
import {
  calcDropPos,
  formatFontSizeControlValue,
  formatLengthControlValue,
  getTypographyStyle,
  normalizeCssLengthInput,
  resizeTextareaToContent,
  supportsCssValue,
} from '../style-values';
import { ColorDropdown, ColorSelectButton, SourcePickerButton } from '../components/InspectorControls';

export type ColorDisplayInfo = {
  label: string;
  sub: string;
  isHardcoded: boolean;
};

export type TextSectionProps = {
  selected: Element;
  renderReset: ReactNode;
  colorPalette: DevInspectorTokenConfig['colorPalette'];
  tokenLabels: DevInspectorTokenConfig['tokenLabels'];
  fontSizeOptions: DevInspectorTokenConfig['fontSizeOptions'];
  fontWeightOptions: DevInspectorTokenConfig['fontWeightOptions'];
  typographyTokens: DevInspectorTokenConfig['typographyTokens'];
  typographyStyles: TypographyStyleOption[];
  fontSizeVal: string;
  pendingFontSize: string;
  fontWeightVal: string;
  pendingFontWeight: string;
  textColorVal: string;
  pendingTextColor: string;
  textContent: string | null;
  typographyCustomMode: boolean;
  showTypographyStyleDrop: boolean;
  showFontSizeDrop: boolean;
  showWeightDrop: boolean;
  expandedTextColor: boolean;
  fontSizeCustomDraft: string;
  dropPos: { top: number; left: number };
  getColorDisplayLabel: (val: string, context?: { target: Element; prop: string }) => ColorDisplayInfo;
  onDropPosChange: (pos: { top: number; left: number }) => void;
  onTypographyCustomModeChange: (value: boolean) => void;
  onShowTypographyStyleDropChange: Dispatch<SetStateAction<boolean>>;
  onShowFontSizeDropChange: Dispatch<SetStateAction<boolean>>;
  onShowWeightDropChange: Dispatch<SetStateAction<boolean>>;
  onExpandedTextColorChange: Dispatch<SetStateAction<boolean>>;
  onFontSizeCustomDraftChange: (value: string) => void;
  onPendingFontSizeChange: (value: string) => void;
  onPendingFontWeightChange: (value: string) => void;
  onPendingTextColorChange: (value: string) => void;
  onApplyTypographyStyle: (style: TypographyStyleOption) => void;
  onLiveApply: (prop: string, val: string) => void;
  onAddToken: (val: string, cssProp?: string) => void;
  onBeforeOpenFontSizeDrop: () => void;
  onEditTextContent: (value: string) => void;
};

const CHEVRON_ICON = (
  <svg width="8" height="5" viewBox="0 0 8 5" fill="none" aria-hidden="true">
    <path d="M1 1l3 3 3-3" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

export function TextSection({
  selected,
  renderReset,
  colorPalette,
  tokenLabels,
  fontSizeOptions,
  fontWeightOptions,
  typographyTokens,
  typographyStyles,
  fontSizeVal,
  pendingFontSize,
  fontWeightVal,
  pendingFontWeight,
  textColorVal,
  pendingTextColor,
  textContent,
  typographyCustomMode,
  showTypographyStyleDrop,
  showFontSizeDrop,
  showWeightDrop,
  expandedTextColor,
  fontSizeCustomDraft,
  dropPos,
  getColorDisplayLabel,
  onDropPosChange,
  onTypographyCustomModeChange,
  onShowTypographyStyleDropChange,
  onShowFontSizeDropChange,
  onShowWeightDropChange,
  onExpandedTextColorChange,
  onFontSizeCustomDraftChange,
  onPendingFontSizeChange,
  onPendingFontWeightChange,
  onPendingTextColorChange,
  onApplyTypographyStyle,
  onLiveApply,
  onAddToken,
  onBeforeOpenFontSizeDrop,
  onEditTextContent,
}: TextSectionProps) {
  const curSize = pendingFontSize || fontSizeVal || '—';
  const curWeight = pendingFontWeight || fontWeightVal;
  const curColor = pendingTextColor || textColorVal;
  const curStyle = getTypographyStyle(curSize, curWeight, curColor, typographyStyles, typographyTokens);
  const showTypographyCustomControls = typographyCustomMode || !curStyle;
  const sizeOptions = fontSizeOptions ?? [];
  const curSizeOpt = sizeOptions.find(opt => opt.value === curSize);
  const curWeightOpt = fontWeightOptions.find(o => o.value === curWeight)
    ?? { label: curWeight && curWeight !== 'none' ? '自定义' : '无', value: curWeight || 'none' };
  const { label: tcLabel, sub: tcSub, isHardcoded: tcHard } = getColorDisplayLabel(curColor, { target: selected, prop: 'color' });

  return (
    <div className="di-section di-text-section" data-di-hint="text">
      <div className="di-section-title-row di-section-title-row--action">
        <div className="di-section-title">文字</div>
        {renderReset}
      </div>
      <div className="di-text-card">
        {/* 文字样式：组件化预设 + 单项覆盖 */}
        <div className="di-text-field-row di-text-field-row--style">
          <span className="di-text-field-label">样式</span>
          <div className={`di-typography-toolbar${showTypographyCustomControls ? ' di-typography-toolbar--custom' : ''}`}>
            {!showTypographyCustomControls && (
              <div className="di-typography-control-wrap">
                <button
                  className="di-typography-control di-typography-control--style-compact"
                  type="button"
                  title="文字样式"
                  onClick={e => {
                    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                    onDropPosChange(calcDropPos(r));
                    onShowFontSizeDropChange(false);
                    onShowWeightDropChange(false);
                    onExpandedTextColorChange(false);
                    onShowTypographyStyleDropChange(v => !v);
                  }}
                >
                  <span className="di-token-name">{curStyle?.label}</span>
                  {CHEVRON_ICON}
                </button>
              </div>
            )}

            {showTypographyCustomControls ? (
              <>
                <div className="di-typography-control-wrap">
                  <button
                    className={`di-typography-control di-typography-control--size${curSizeOpt ? ' di-typography-control--size-token' : ''}`}
                    type="button"
                    title="字号"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowTypographyStyleDropChange(false);
                      onShowWeightDropChange(false);
                      onExpandedTextColorChange(false);
                      onBeforeOpenFontSizeDrop();
                      onFontSizeCustomDraftChange(curSize === '—' ? '' : formatLengthControlValue(curSize));
                      onShowFontSizeDropChange(v => !v);
                    }}
                  >
                    {curSizeOpt && <span className="di-border-style-label">{curSizeOpt.label}</span>}
                    <span className="di-typography-control-value">{formatFontSizeControlValue(curSize)}</span>
                    {CHEVRON_ICON}
                  </button>
                  {showFontSizeDrop && (
                    <>
                      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowFontSizeDropChange(false)} />
                      <div className="di-border-style-drop di-typography-size-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                        {sizeOptions.map(opt => (
                          <button
                            key={opt.value}
                            className={`di-border-style-drop-item${curSizeOpt?.value === opt.value ? ' di-border-style-drop-item--on' : ''}`}
                            onClick={() => {
                              onTypographyCustomModeChange(true);
                              onPendingFontSizeChange(opt.value);
                              onLiveApply('font-size', opt.value);
                              onShowFontSizeDropChange(false);
                            }}
                          >
                            <span className="di-border-style-label">{opt.label}</span>
                            <span className="di-border-style-name">{formatLengthControlValue(opt.value)}</span>
                          </button>
                        ))}
                        <div className="di-dropdown-custom">
                          <input
                            className="di-dropdown-custom-input"
                            value={fontSizeCustomDraft}
                            placeholder="13"
                            onChange={(e) => {
                              const draft = e.target.value;
                              const next = normalizeCssLengthInput(draft);
                              onFontSizeCustomDraftChange(draft);
                              if (!next || !supportsCssValue('font-size', next)) return;
                              onTypographyCustomModeChange(true);
                              onPendingFontSizeChange(next);
                              onLiveApply('font-size', next);
                            }}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const next = normalizeCssLengthInput(fontSizeCustomDraft);
                                if (!next || !supportsCssValue('font-size', next)) return;
                                onTypographyCustomModeChange(true);
                                onPendingFontSizeChange(next);
                                onLiveApply('font-size', next);
                                onShowFontSizeDropChange(false);
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="di-dropdown-custom-apply"
                            onClick={(e) => {
                              e.stopPropagation();
                              const next = normalizeCssLengthInput(fontSizeCustomDraft);
                              if (!next || !supportsCssValue('font-size', next)) return;
                              onTypographyCustomModeChange(true);
                              onPendingFontSizeChange(next);
                              onLiveApply('font-size', next);
                              onShowFontSizeDropChange(false);
                            }}
                          >
                            应用
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                <div className="di-typography-control-wrap">
                  <button
                    className="di-typography-control di-typography-control--weight"
                    type="button"
                    title="字重"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowTypographyStyleDropChange(false);
                      onShowFontSizeDropChange(false);
                      onExpandedTextColorChange(false);
                      onShowWeightDropChange(v => !v);
                    }}
                  >
                    <span className="di-border-style-label" style={curWeightOpt.value === 'none' ? { color: '#9ca3af' } : undefined}>{curWeightOpt.label}</span>
                    <span className="di-typography-control-value">{curWeight}</span>
                    {CHEVRON_ICON}
                  </button>
                  {showWeightDrop && (
                    <>
                      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowWeightDropChange(false)} />
                      <div className="di-border-style-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                        {fontWeightOptions.map(opt => (
                          <button
                            key={opt.value}
                            className={`di-border-style-drop-item${curWeight === opt.value ? ' di-border-style-drop-item--on' : ''}`}
                            onClick={() => {
                              onTypographyCustomModeChange(true);
                              onPendingFontWeightChange(opt.value);
                              onLiveApply('font-weight', opt.value);
                              onShowWeightDropChange(false);
                            }}
                          >
                            <span className="di-border-style-label" style={opt.value === 'none' ? { color: '#9ca3af' } : undefined}>{opt.label}</span>
                            <span className="di-border-style-name">{opt.value}</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>

                <div className="di-typography-control-wrap">
                  <ColorSelectButton
                    className="di-typography-control di-typography-control--color"
                    value={curColor}
                    label={tcLabel}
                    sub={tcSub}
                    isHardcoded={tcHard}
                    title="颜色"
                    onClick={e => {
                      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowTypographyStyleDropChange(false);
                      onShowFontSizeDropChange(false);
                      onShowWeightDropChange(false);
                      onExpandedTextColorChange(v => !v);
                    }}
                  />
                  {expandedTextColor && (
                    <ColorDropdown
                      value={curColor}
                      pos={dropPos}
                      colorPalette={colorPalette}
                      tokenLabels={tokenLabels}
                      onChange={(c, token) => {
                        const next = token ? `var(${token})` : c;
                        onTypographyCustomModeChange(true);
                        onPendingTextColorChange(next);
                        onLiveApply('color', next);
                      }}
                      onClose={() => onExpandedTextColorChange(false)}
                      onAddToken={v => onAddToken(v, 'color')}
                    />
                  )}
                </div>

                {typographyStyles.length > 0 && (
                  <SourcePickerButton
                    className="di-source-action--field"
                    title="选择文字样式 token"
                    onClick={event => {
                      const r = event.currentTarget.getBoundingClientRect();
                      onDropPosChange(calcDropPos(r));
                      onShowFontSizeDropChange(false);
                      onShowWeightDropChange(false);
                      onExpandedTextColorChange(false);
                      onShowTypographyStyleDropChange(v => !v);
                    }}
                  />
                )}
              </>
            ) : null}
          </div>

          {showTypographyStyleDrop && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => onShowTypographyStyleDropChange(false)} />
              <div className="di-border-style-drop di-typography-style-drop" style={{ position: 'fixed', top: dropPos.top, left: dropPos.left, zIndex: 99998 }}>
                {typographyStyles.map(style => (
                  <button
                    key={style.key}
                    className={`di-border-style-drop-item${!showTypographyCustomControls && curStyle?.key === style.key ? ' di-border-style-drop-item--on' : ''}`}
                    onClick={() => {
                      onApplyTypographyStyle(style);
                      onShowTypographyStyleDropChange(false);
                    }}
                  >
                    <span className="di-border-style-label">{style.label}</span>
                    <span className="di-typography-style-drop-meta">
                      <span className="di-border-style-name">{`${formatLengthControlValue(style.value)} / ${style.fontWeight}`}</span>
                      <span className="di-shadow-drop-value">{style.colorVar || style.color}</span>
                    </span>
                  </button>
                ))}
                {showTypographyCustomControls ? (
                  <div className="di-typography-custom-note">
                    <span className="di-border-style-label">自定义模式</span>
                    <span className="di-shadow-drop-value">当前已展开字号 / 字重 / 颜色单项调整</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="di-typography-custom-action"
                    onClick={() => {
                      onTypographyCustomModeChange(true);
                      onShowTypographyStyleDropChange(false);
                    }}
                  >
                    <span className="di-border-style-label">基于当前样式自定义</span>
                    <span className="di-shadow-drop-value">进入字号 / 字重 / 颜色单项调整</span>
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* 文字内容 */}
        {textContent !== null && (
          <div className="di-text-field-row">
            <span className="di-text-field-label">内容</span>
            <textarea
              className="di-note di-note--sm"
              defaultValue={textContent}
              ref={(el) => { if (el) resizeTextareaToContent(el); }}
              placeholder="修改文字内容..."
              onChange={e => {
                resizeTextareaToContent(e.currentTarget);
                onEditTextContent(e.currentTarget.value);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
