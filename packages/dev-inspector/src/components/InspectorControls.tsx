import { useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent } from 'react';
import { Component as ComponentIcon } from 'lucide-react';
import { normalizeColor } from '../color-model';
import type { DevInspectorTokenConfig } from '../config';
import {
  calcDropPos,
  formatColorDisplay,
  formatLengthControlValue,
  getCompactAxisInputWidth,
  getNumericCssValue,
  getSpaceStepMatch,
  getSpaceSummary,
  handleArrowKeyStep,
  isColorDark,
  isTransparentColor,
  joinFourSides,
  normalizeSpacingInput,
  parseFourSides,
  resolveColorValue,
} from '../style-values';
import type { FourSides, SpaceVariant } from '../style-values';

export type MatchBadgeTone = 'matched' | 'pending' | 'token' | 'raw';

export function MatchBadge({
  label,
  tooltip,
  tone,
}: {
  label: string;
  tooltip: string;
  tone: MatchBadgeTone;
}) {
  return (
    <span
      className={`di-match-badge di-match-badge--${tone}`}
      title={tooltip}
      data-tooltip={tooltip}
      tabIndex={0}
    >
      {label}
    </span>
  );
}

export function ColorSelectButton({
  value,
  label,
  sub,
  isHardcoded,
  title,
  className = '',
  swatchClassName = '',
  swatchStyle,
  onClick,
}: {
  value: string;
  label: string;
  sub?: string;
  isHardcoded?: boolean;
  title: string;
  className?: string;
  swatchClassName?: string;
  swatchStyle?: CSSProperties;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  const isEmpty = isTransparentColor(resolveColorValue(value));
  const displayLabel = isEmpty ? '透明' : isHardcoded ? '自定义色' : label;
  const detail = isEmpty ? '' : sub || (displayLabel !== label ? label : '');
  const buttonTitle = detail ? `${title}: ${displayLabel} ${detail}` : `${title}: ${displayLabel}`;
  return (
    <button
      className={`di-color-select ${className}`.trim()}
      type="button"
      title={buttonTitle}
      onClick={onClick}
    >
      <span
        className={`di-color-select-swatch${swatchClassName ? ` ${swatchClassName}` : ''}${isColorDark(value) ? ' di-color-select-swatch--dark' : ''}${isEmpty ? ' di-color-swatch--empty' : ''}`}
        style={{ background: isEmpty ? undefined : value, ...swatchStyle }}
      />
      <span className="di-color-select-copy">
        <span className={isHardcoded || isEmpty ? 'di-token-name--plain' : 'di-token-name'}>{displayLabel}</span>
      </span>
    </button>
  );
}

export function CustomSelectButton({
  title = '自定义',
  className = '',
  onClick,
}: {
  title?: string;
  className?: string;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      className={`di-custom-select ${className}`.trim()}
      type="button"
      title={title}
      onClick={onClick}
    >
      <span className="di-custom-select-label">自定义</span>
    </button>
  );
}

export function SourcePickerButton({
  title,
  className = '',
  onClick,
}: {
  title: string;
  className?: string;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}) {
  return (
    <button
      className={`di-source-action ${className}`.trim()}
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
    >
      <ComponentIcon size={15} strokeWidth={2.1} aria-hidden="true" />
    </button>
  );
}

export function AxisNumberInput({
  label,
  value,
  ariaLabel,
  inputClassName,
  wideLabel = false,
  onChangeValue,
  onStep,
  onFocusValue,
  onBlur,
  onEnter,
}: {
  label: string;
  value: string;
  ariaLabel: string;
  inputClassName: string;
  wideLabel?: boolean;
  onChangeValue: (value: string) => void;
  onStep: (delta: number) => void;
  onFocusValue?: () => void;
  onBlur?: () => void;
  onEnter?: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className={`di-number-stepper di-number-stepper--with-axis${wideLabel ? ' di-number-stepper--wide-axis' : ''}`}>
      <span className={`di-field-axis${wideLabel ? ' di-field-axis--wide' : ''}`} aria-hidden="true">{label}</span>
      <input
        className={`${inputClassName} di-number-stepper-input`}
        value={value}
        aria-label={ariaLabel}
        onChange={event => onChangeValue(event.currentTarget.value)}
        onFocus={event => {
          onFocusValue?.();
          event.currentTarget.select();
        }}
        onClick={event => event.currentTarget.select()}
        onMouseUp={event => event.preventDefault()}
        onBlur={onBlur}
        onKeyDown={event => handleArrowKeyStep(event, onStep, () => onEnter?.(event))}
      />
      <div className="di-number-stepper-buttons">
        <button type="button" onClick={() => onStep(1)} aria-label={`${ariaLabel}增加 1px`}>⌃</button>
        <button type="button" onClick={() => onStep(-1)} aria-label={`${ariaLabel}减少 1px`}>⌄</button>
      </div>
    </div>
  );
}

export function SpaceCard({ title, variant, value, onChange, spaceSteps, custom, onCustomChange }: {
  title: string;
  variant: SpaceVariant;
  value: string;
  onChange: (v: string) => void;
  spaceSteps: DevInspectorTokenConfig['spaceSteps'];
  custom: boolean;
  onCustomChange: (v: boolean) => void;
}) {
  const [showDrop, setShowDrop] = useState(false);
  const [popupPos, setPopupPos] = useState({ top: 0, left: 0 });
  const matchedStep = getSpaceStepMatch(variant, value, spaceSteps);
  const isCustom = custom || !matchedStep;
  const isEmptySpace = !isCustom && matchedStep?.val === '0px';
  const spaceTokenMeta = isCustom || matchedStep?.val === '0px' ? '' : formatLengthControlValue(matchedStep?.val ?? '');
  const spaceSummary = getSpaceSummary(variant, value);
  const sides = parseFourSides(value);
  const emptySpaceStep = spaceSteps.find(step => step.val === '0px') ?? { label: '无', size: '', val: '0px' };
  const spaceTokenSteps = spaceSteps.filter(step => step.val !== '0px');
  const spaceTokenUsage = variant === 'gap' ? '元素间距 token' : `${title} token`;

  function updateSide(side: keyof FourSides, v: string) {
    const nextValue = normalizeSpacingInput(v, spaceSteps);
    const next = { ...sides, [side]: nextValue };
    onCustomChange(true);
    onChange(joinFourSides(next));
  }

  function stepSide(side: keyof FourSides, delta: number) {
    const rawNext = Math.round(getNumericCssValue(sides[side]) + delta);
    const next = variant === 'margin' ? rawNext : Math.max(0, rawNext);
    updateSide(side, `${next}px`);
  }

  function updateGap(v: string) {
    onCustomChange(true);
    onChange(normalizeSpacingInput(v, spaceSteps));
  }

  function stepGap(delta: number) {
    const rawNext = Math.round(getNumericCssValue(value) + delta);
    updateGap(`${Math.max(0, rawNext)}px`);
  }

  return (
    <div className={`di-space-card di-space-card--${variant}`} data-di-hint={variant}>
      <div className="di-space-row-head">
        <span className="di-space-title">{title}</span>
        <div className={`di-space-control-line${isCustom ? ' di-space-control-line--custom' : ''}${isCustom && variant !== 'gap' ? ' di-space-control-line--sides' : ''}${isCustom && variant === 'gap' ? ' di-space-control-line--gap' : ''}`}>
          {!isCustom && (
            <button
              type="button"
              className={`di-space-token-trigger${isEmptySpace ? ' di-space-token-trigger--empty' : ''}`}
              onClick={event => {
                const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                setPopupPos(calcDropPos(rect, 260));
                setShowDrop(v => !v);
              }}
            >
              <span className="di-space-token-label">{matchedStep?.label}</span>
              {spaceTokenMeta && <span className="di-space-token-meta">{spaceTokenMeta}</span>}
              <svg width="8" height="5" viewBox="0 0 8 5" fill="none" style={{ marginLeft: 'auto', flexShrink: 0 }}><path d="M1 1l3 3 3-3" stroke="#9ca3af" strokeWidth="1.5" strokeLinecap="round" /></svg>
            </button>
          )}
          {spaceSummary && <span className="di-space-summary">{spaceSummary}</span>}
          {showDrop && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={() => setShowDrop(false)} />
              <div className="di-border-style-drop di-space-token-menu" style={{ position: 'fixed', top: popupPos.top, left: popupPos.left, zIndex: 99998 }}>
                {[emptySpaceStep, ...spaceTokenSteps].map(step => {
                  const isOn = !isCustom && matchedStep?.val === step.val;
                  return (
                    <button
                      key={step.val}
                      type="button"
                      className={`di-border-style-drop-item${isOn ? ' di-border-style-drop-item--on' : ''}`}
                      onClick={() => {
                        onCustomChange(false);
                        onChange(step.val);
                        setShowDrop(false);
                      }}
                    >
                      <span className={step.val === '0px' ? 'di-border-style-label di-token-name--empty' : 'di-border-style-label'}>{step.label}</span>
                      <span className="di-shadow-drop-meta">
                        <span className="di-border-style-name">{formatLengthControlValue(step.val)}</span>
                        <span className="di-shadow-drop-value">{step.val === '0px' ? '空值状态' : spaceTokenUsage}</span>
                      </span>
                    </button>
                  );
                })}
                {spaceTokenSteps.length === 0 && (
                  <div className="di-token-empty-state">
                    No variables available
                  </div>
                )}
                <button
                  type="button"
                  className={`di-border-style-drop-item${isCustom ? ' di-border-style-drop-item--on' : ''}`}
                  onClick={() => {
                    onCustomChange(true);
                    setShowDrop(false);
                  }}
                >
                  <span className="di-custom-option-label">自定义</span>
                  <span className="di-shadow-drop-meta">
                    <span className="di-border-style-name">手动调整参数</span>
                    <span className="di-shadow-drop-value">{variant === 'gap' ? '间距' : '上 / 右 / 下 / 左'}</span>
                  </span>
                </button>
              </div>
            </>
          )}

          {isCustom && variant !== 'gap' && (
            <div className="di-space-custom-grid di-space-custom-grid--sides">
              {([
                { key: 'top', label: '上', value: sides.top },
                { key: 'right', label: '右', value: sides.right },
                { key: 'bottom', label: '下', value: sides.bottom },
                { key: 'left', label: '左', value: sides.left },
              ] as const).map(item => (
                <div
                  className="di-space-custom-row"
                  key={item.key}
                  data-di-hint-part={item.key}
                  style={{ '--di-space-input-width': `${getCompactAxisInputWidth(item.label, formatLengthControlValue(item.value))}px` } as CSSProperties}
                >
                  <AxisNumberInput
                    label={item.label}
                    value={formatLengthControlValue(item.value)}
                    ariaLabel={`${title}${item.label}`}
                    inputClassName="di-space-custom-input"
                    onChangeValue={next => updateSide(item.key, next)}
                    onStep={delta => stepSide(item.key, delta)}
                  />
                </div>
              ))}
            </div>
          )}

          {isCustom && variant === 'gap' && (
            <div className="di-space-custom-grid di-space-custom-grid--gap">
              <div
                className="di-space-custom-row"
                style={{ '--di-space-input-width': `${getCompactAxisInputWidth('间距', formatLengthControlValue(value))}px` } as CSSProperties}
              >
                <AxisNumberInput
                  label="间距"
                  value={formatLengthControlValue(value)}
                  ariaLabel="元素间距"
                  inputClassName="di-space-custom-input"
                  wideLabel
                  onChangeValue={updateGap}
                  onStep={stepGap}
                />
              </div>
            </div>
          )}
          {isCustom && (
            <SourcePickerButton
              className="di-source-action--field"
              title={`选择${title} token`}
              onClick={event => {
                const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
                setPopupPos(calcDropPos(rect, 260));
                setShowDrop(v => !v);
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function ColorDropdown({ value, onChange, onClose, onAddToken, pos, colorPalette, tokenLabels = {}, selectedToken }: {
  value: string;
  onChange: (v: string, token: string) => void;
  onClose: () => void;
  onAddToken?: (val: string) => void;
  pos?: { top: number; left: number };
  colorPalette: DevInspectorTokenConfig['colorPalette'];
  tokenLabels?: Record<string, string>;
  selectedToken?: string;
}) {
  const resolvedValue = resolveColorValue(value);
  const opaqueValue = resolvedValue.replace(/^rgba\((\d+),\s*(\d+),\s*(\d+),[^)]+\)$/, 'rgb($1, $2, $3)');
  const opaqueHex = normalizeColor(opaqueValue);
  const initHex = /^#[0-9a-f]{6}$/i.test(opaqueHex) ? opaqueHex : '#6b7280';
  const initAlpha = (() => {
    const rgbaMatch = resolvedValue.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/i);
    if (!rgbaMatch) return 100;
    return Math.max(0, Math.min(100, Math.round(parseFloat(rgbaMatch[4]) * 100)));
  })();
  const [hexInput, setHexInput] = useState(initHex);
  const [alpha, setAlpha] = useState(initAlpha);
  const customColorInputRef = useRef<HTMLInputElement | null>(null);

  function buildColor(hex: string, a: number): string {
    const m = hex.match(/^#([0-9a-f]{6})$/i);
    if (!m || a >= 100) return hex;
    const r = parseInt(m[1].slice(0, 2), 16), g = parseInt(m[1].slice(2, 4), 16), b = parseInt(m[1].slice(4, 6), 16);
    return `rgba(${r},${g},${b},${(a / 100).toFixed(2)})`;
  }

  function applyColor(hex: string, a: number) {
    onChange(buildColor(hex, a), '');
  }

  const style = pos ? { position: 'fixed' as const, top: pos.top, left: pos.left, zIndex: 99998 } : {};
  return (
    <>
      <div style={{ position: 'fixed', inset: 0, zIndex: 99997 }} onClick={onClose} />
      <div className="di-palette-dropdown" style={style}>
        <div className="di-palette-scroll">
          <div className="di-palette-group">
            <div className="di-palette-group-label">无</div>
            <div className="di-palette-swatches">
              <button className="di-palette-none" title="无背景色 / transparent"
                onClick={() => { onChange('transparent', ''); onClose(); }} />
            </div>
          </div>

          {colorPalette.map((g, index) => (
            <div key={g.group} className={`di-palette-group${index === colorPalette.length - 1 ? ' di-palette-group--last' : ''}`}>
              <div className="di-palette-group-label">{g.group}</div>
              <div className="di-palette-swatches">
                {g.colors.map(c => (
                  <button key={c.token}
                    className={`di-palette-swatch${(value.trim() === `var(${c.token})` || selectedToken === c.token) ? ' di-palette-swatch--on' : ''}`}
                    title={`${tokenLabels[c.token] || c.label} · ${c.token} · ${formatColorDisplay(resolveColorValue(c.val))}`}
                    onClick={() => { onChange(c.val, c.token); onClose(); }}
                  >
                    <span className="di-palette-swatch-fill" style={{ background: c.val }} />
                  </button>
                ))}
                {onAddToken && (
                  <button className="di-palette-add-btn" title={`添加为${g.group}色 token`}
                    onClick={() => { onAddToken(buildColor(hexInput, alpha)); onClose(); }}>
                    +
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="di-custom-bottom">
          <button
            className="di-custom-color-trigger"
            style={{ background: buildColor(hexInput, alpha), flexShrink: 0 }}
            title="选择自定义颜色"
            onClick={() => customColorInputRef.current?.click()}
          />
          <input
            ref={customColorInputRef}
            className="di-custom-color-input"
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(hexInput) ? hexInput : '#6b7280'}
            aria-label="选择自定义颜色"
            onChange={event => {
              const h = event.currentTarget.value;
              setHexInput(h);
              applyColor(h, alpha);
            }}
          />
          <div className="di-field-wrap">
            <span className="di-field-prefix">#</span>
            <input className="di-field-input" value={hexInput.replace(/^#/, '')} placeholder="ffffff"
              onChange={e => { const h = '#' + e.target.value; setHexInput(h); applyColor(h, alpha); }}
              onBlur={e => { if (!/^[0-9a-f]{6}$/i.test(e.target.value)) setHexInput(initHex); }}
            />
          </div>
          <div className="di-field-wrap di-field-wrap--fixed">
            <input className="di-field-input di-field-input--num" type="number" min="0" max="100" value={alpha}
              onChange={e => { const a = Math.min(100, Math.max(0, +e.target.value || 0)); setAlpha(a); applyColor(hexInput, a); }}
            />
            <span className="di-field-suffix">%</span>
          </div>
        </div>
      </div>
    </>
  );
}

const TOKEN_TYPES = [
  { key: 'bg', label: '背景色', code: 'bg' },
  { key: 'text', label: '文字色', code: 'text' },
  { key: 'accent', label: '强调色', code: 'accent' },
  { key: 'border', label: '边框色', code: 'border' },
];

const TOKEN_COMPONENTS = [
  { key: 'global', label: '全局', code: 'global' },
  { key: 'sidebar', label: '侧边栏', code: 'sidebar' },
  { key: 'button', label: '按钮', code: 'button' },
  { key: 'card', label: '卡片', code: 'card' },
  { key: 'tag', label: '标签', code: 'tag' },
  { key: 'input', label: '输入框', code: 'input' },
];

const TOKEN_STATES = [
  { key: 'default', label: '默认态', code: 'default' },
  { key: 'hover', label: '悬浮态', code: 'hover' },
  { key: 'active', label: '激活态', code: 'active' },
  { key: 'disabled', label: '禁用态', code: 'disabled' },
  { key: 'success', label: '成功态', code: 'success' },
  { key: 'warning', label: '警告态', code: 'warning' },
];

function inferType(cssProp?: string): string {
  if (!cssProp) return 'bg';
  if (cssProp === 'color') return 'text';
  if (cssProp.includes('border')) return 'border';
  if (cssProp.includes('background')) return 'bg';
  return 'accent';
}

function inferComponent(classes: string[]): string {
  const joined = classes.join(' ').toLowerCase();
  if (/sidebar|nav-item|nav/.test(joined)) return 'sidebar';
  if (/button|btn|start/.test(joined)) return 'button';
  if (/card/.test(joined)) return 'card';
  if (/tag|badge|chip/.test(joined)) return 'tag';
  if (/input|field|form/.test(joined)) return 'input';
  return 'global';
}

function inferState(classes: string[]): string {
  const joined = classes.join(' ').toLowerCase();
  if (/is-active|active|is-current|current/.test(joined)) return 'active';
  if (/disabled/.test(joined)) return 'disabled';
  if (/hover/.test(joined)) return 'hover';
  if (/success/.test(joined)) return 'success';
  if (/warning/.test(joined)) return 'warning';
  return 'default';
}

export function AddTokenModal({ value, cssProp, elementClasses, onClose, onConfirm, colorPalette }: {
  value: string;
  cssProp?: string;
  elementClasses?: string[];
  onClose: () => void;
  onConfirm: (cssVar: string, val: string, usage: string) => void;
  colorPalette: DevInspectorTokenConfig['colorPalette'];
}) {
  const [mode, setMode] = useState<'new' | 'replace'>('new');
  const [type, setType] = useState(() => inferType(cssProp));
  const [component, setComponent] = useState(() => inferComponent(elementClasses ?? []));
  const [state, setState] = useState(() => inferState(elementClasses ?? []));
  const [replaceTarget, setReplaceTarget] = useState('');

  const allTokens = colorPalette.flatMap(g => g.colors);
  const typeObj = TOKEN_TYPES.find(t => t.key === type)!;
  const componentObj = TOKEN_COMPONENTS.find(c => c.key === component)!;
  const stateObj = TOKEN_STATES.find(s => s.key === state)!;

  const generatedVar = mode === 'new'
    ? `--color-${typeObj.code}-${componentObj.code}-${stateObj.code}`
    : replaceTarget;

  const BtnGroup = ({ items, active, onSelect }: { items: { key: string; label: string }[]; active: string; onSelect: (k: string) => void }) => (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {items.map(i => (
        <button key={i.key}
          className={`di-modal-opt-btn${active === i.key ? ' --on' : ''}`}
          onClick={() => onSelect(i.key)}>
          {i.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="di-modal-overlay" onClick={onClose}>
      <div className="di-modal" onClick={e => e.stopPropagation()}>
        <div className="di-modal-header">
          <span className="di-modal-swatch" style={{ background: value }} />
          <span className="di-modal-hex">{value}</span>
          <div style={{ flex: 1 }} />
          <span style={{ fontSize: 12, color: '#6b7280' }}>添加为 token</span>
        </div>

        <div className="di-modal-body">
          <div className="di-modal-tabs">
            {[{ k: 'new', l: '新建 token' }, { k: 'replace', l: '替换已有 token' }].map(m => (
              <button key={m.k} className={`di-modal-tab${mode === m.k ? ' --on' : ''}`}
                onClick={() => setMode(m.k as 'new' | 'replace')}>{m.l}</button>
            ))}
          </div>

          {mode === 'new' ? (
            <>
              <div className="di-modal-field">
                <div className="di-modal-field-label">颜色类型 <span className="di-modal-auto-tag">自动识别</span></div>
                <BtnGroup items={TOKEN_TYPES} active={type} onSelect={setType} />
              </div>
              <div className="di-modal-field">
                <div className="di-modal-field-label">组件 <span className="di-modal-auto-tag">自动识别</span></div>
                <BtnGroup items={TOKEN_COMPONENTS} active={component} onSelect={setComponent} />
              </div>
              <div className="di-modal-field">
                <div className="di-modal-field-label">用途 / 状态 <span className="di-modal-auto-tag">自动推断，可改</span></div>
                <BtnGroup items={TOKEN_STATES} active={state} onSelect={setState} />
              </div>
            </>
          ) : (
            <div className="di-modal-field">
              <div className="di-modal-field-label">选择要替换的 token</div>
              <select className="di-modal-select"
                value={replaceTarget} onChange={e => setReplaceTarget(e.target.value)}>
                <option value="">请选择…</option>
                {allTokens.map(c => (
                  <option key={c.token} value={c.token}>{c.token}（{c.val}）</option>
                ))}
              </select>
            </div>
          )}

          {generatedVar && (
            <div className="di-modal-result">
              <div className="di-modal-result-label">系统生成 token 名称</div>
              <div className="di-modal-result-var">{generatedVar}</div>
              {mode === 'new' && (
                <div className="di-modal-result-trail">
                  {typeObj.label} → <code>{typeObj.code}</code>
                  &ensp;{componentObj.label} → <code>{componentObj.code}</code>
                  &ensp;{stateObj.label} → <code>{stateObj.code}</code>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="di-modal-foot">
          <button className="di-modal-cancel" onClick={onClose}>取消</button>
          <button className="di-modal-ok" disabled={!generatedVar}
            onClick={() => { if (generatedVar) { onConfirm(generatedVar, value, type); onClose(); } }}>
            确认创建
          </button>
        </div>
      </div>
    </div>
  );
}
