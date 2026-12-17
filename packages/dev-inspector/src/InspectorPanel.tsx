import { useState, useEffect, useRef, useCallback, useImperativeHandle } from 'react';
import type { CSSProperties, Dispatch, SetStateAction, Ref } from 'react';
import { ArrowUp, Check, ChevronRight, CircleHelp, Library as LibraryIcon, Lock, RotateCcw, X } from 'lucide-react';
import { useDevInspectorConfig } from './DevInspectorProvider';
import { getSelectionName, getSelectionPath } from './selection-interaction';
import { getEditableText as getButtonText, setEditableText } from './content';
import { PreviewHistory } from './preview-history';
import { StyleHint } from './StyleHint';
import { normalizeColor, buildColorRoles, resolveRoleLabel } from './color-model';
import { createColorEvidence, scanProjectColorTokens } from './color-evidence';
import { getComponentCapability } from './capabilities';
import { getClasses, getInspectorComponentMeta, getComponentDisplayName, inferCardVariant, inferBadgeStatus } from './component-identity';
import type { ButtonVariantKey, CardVariantKey, BadgeStatusKey } from './component-identity';
import type { ComponentTextSlotDefinition } from './capabilities';
import { mergeDraftChanges, mergeScopedDraftChanges, isInstanceContentChange } from './drafts';
import type { DraftTargetInfo, LocalDraftChange, LocalDraftEntry } from './drafts';
import type { DevInspectorTokenConfig, ContainerStyleOption, TypographyStyleOption } from './config';
import type { ComponentMakerSpecDraft } from './plugins/component-maker';
import { LibraryShell } from './library/LibraryShell';
import { ComponentCreateDrawer } from './components/ComponentCreateDrawer';
import { ComponentSection } from './sections/ComponentSection';
import { LayoutSection } from './sections/LayoutSection';
import { TextSection } from './sections/TextSection';
import { AppearanceSection } from './sections/AppearanceSection';
import { ShadowSection } from './sections/ShadowSection';
import { SpaceSection } from './sections/SpaceSection';
import { AnnotationAndDraftsSection } from './sections/AnnotationAndDraftsSection';
import { useStyleIntents } from './hooks/useStyleIntents';
import { usePanelDrag } from './hooks/usePanelDrag';
import {
  copyTextToClipboard,
  debugAiPrompt,
  formatStoredChangeRecordValue,
  useDraftSubmission,
} from './hooks/useDraftSubmission';
import {
  canControlElementGap,
  getComponentElementSpacingSummary,
  getComponentElementStyleSummary,
  getSameComponentEls,
  getScopeTargets,
  getSelectorForScope,
  getTargetDisplayLabel,
  getTextContent,
  isInsidePanel,
  isPageShellTargetElement,
  isSimpleTextGroupTargetElement,
  isStructuralContainerTargetElement,
  isTextOnlyTargetElement,
} from './dom-target';
import type { ComponentElementInfo } from './dom-target';
import {
  ALIGN_ITEMS_OPTIONS,
  JUSTIFY_OPTIONS,
  SECTION_RESET_PROPS,
  buildShadowValue,
  calcPanelPos,
  clampHeightToOneLine,
  formatColorDisplay,
  formatLengthControlValue,
  formatPositionRecord,
  formatSizeDisplay,
  formatTranslate,
  getAuthoredStyleValue,
  getComputedColor,
  getComputedRadius,
  getContainerStyles,
  getNumericCssValue,
  getOneLineHugHeight,
  getPositionBase,
  getShadowChangeDisplay,
  getSpaceRecordSummary,
  getTypographyStyles,
  inferSizeMode,
  isEmptySpaceValue,
  isFlexGridDisplay,
  isNegativeSpacingValue,
  isTransparentColor,
  isZeroLengthValue,
  normalizeCssSize,
  normalizeShadowLengthInput,
  parseShadowParts,
  parseTranslate,
  resolveColorValue,
  sizeValueForMode,
} from './style-values';
import type {
  AlignProp,
  InspectorSectionKey,
  ScopeMode,
  ShadowParts,
  SizeAxis,
  SizeMode,
  SpaceVariant,
} from './style-values';
import {
  CARD_VARIANT_OPTIONS,
  clearBadgeSizeOnTargets,
  clearButtonSizeOnTargets,
  clearIconColorOnTargets,
  clearIconSizeOnTargets,
  getBadgeStatusClass,
  getButtonVariantClass,
  getCardVariantClass,
  getComponentSizeControlOptions,
  getComponentSlotElement,
  getComponentSlotValues,
  inferBadgeSize,
  inferButtonSize,
  inferIconColor,
  inferIconSize,
  normalizeButtonVariant,
  setBadgeSizeOnTargets,
  setBadgeStatusOnTargets,
  setButtonSizeOnTargets,
  setButtonVariantOnTargets,
  setCardVariantOnTargets,
  setIconColorOnTargets,
  setIconSizeOnTargets,
} from './component-mutations';
import type { ButtonSizeKey, IconColorKey } from './component-mutations';
import { AddTokenModal } from './components/InspectorControls';

function renderSubmitLabel(submitMsg: string) {
  if (submitMsg === '已复制') {
    return (
      <span className="di-btn-save-content">
        <Check size={14} strokeWidth={2.4} aria-hidden="true" />
        <span>已复制</span>
      </span>
    );
  }
  return submitMsg || '发送给AI';
}

const COLOR_PROPS = [
  { label: '背景色', prop: 'background-color' },
];

// 跨面板共享的复制样式缓存
let _copiedStyles: { prop: string; val: string }[] = [];

// Explicit references choose a role; equal colors are only candidates.
function getDisplayLabel(
  val: string,
  _tokenMap: Record<string, string>,
  colorPalette: DevInspectorTokenConfig['colorPalette'],
  tokenLabels: DevInspectorTokenConfig['tokenLabels'],
  context?: { target: Element; prop: string },
): { label: string; sub: string; isHardcoded: boolean } {
  if (isTransparentColor(val)) return { label: '无', sub: '', isHardcoded: true };
  const resolvedVal = resolveColorValue(val);
  const roles = buildColorRoles(colorPalette, tokenLabels, scanProjectColorTokens(document));
  const binding = context ? createColorEvidence(document, isInsidePanel).binding(context.target, context.prop).token : null;
  const { role, candidates } = resolveRoleLabel(val, roles, binding, resolveColorValue);
  const displayVal = formatColorDisplay(resolvedVal);
  return role
    ? { label: role.label, sub: `${role.token} · ${displayVal}`, isHardcoded: false }
    : { label: displayVal, sub: `${displayVal} · 未绑定${candidates.length ? `；同值候选：${candidates.map(c => c.label).join('、')}` : ''}`, isHardcoded: true };
}

function formatColorChangeRecord(
  value: string,
  map: Record<string, string>,
  palette: DevInspectorTokenConfig['colorPalette'],
  labels: DevInspectorTokenConfig['tokenLabels'],
  target: Element,
  prop: string,
) {
  const info = getDisplayLabel(value, map, palette, labels, { target, prop: prop === 'border-color' ? 'border-top-color' : prop });
  return info.isHardcoded ? formatColorDisplay(resolveColorValue(value)) : `${info.label}（${info.sub}）`;
}

export type InspectorDraftController = {
  remove: (key: string, prop?: string) => void;
  format: (drafts: LocalDraftEntry[]) => string;
};

export type SharedInspectorDrafts = {
  value: Record<string, LocalDraftEntry>;
  set: Dispatch<SetStateAction<Record<string, LocalDraftEntry>>>;
  target: (el: Element, scope: ScopeMode) => DraftTargetInfo;
  onReview: () => void;
};

// ─── InspectorPanel：可复用的面板组件 ────────────────────────────
export function InspectorPanel({
  targetEl,
  tokenMap,
  onTokenMapUpdate,
  onTargetChange,
  onClose,
  sharedDrafts,
  controllerRef,
  visible = true,
  selectionActive = true,
  libraryRequest = 0,
}: {
  sharedDrafts?: SharedInspectorDrafts;
  controllerRef?: Ref<InspectorDraftController>;
  visible?: boolean;
  selectionActive?: boolean;
  /** Increments when the toolbar asks for the design library (e.g. to change a component spec). */
  libraryRequest?: number;
  targetEl: Element;
  tokenMap: Record<string, string>;
  onTokenMapUpdate: (updates: Record<string, string>) => void;
  onTargetChange: (el: Element) => void;
  onClose: () => void;
}) {
  const { componentMappings, componentPreviews, endpoints, tokens, designGuidance, designTaskEndpoint } = useDevInspectorConfig();
  const {
    colorPalette,
    tokenLabels,
    inspectorTypography,
    radiusPresets,
    spaceSteps,
    borderWidthSteps,
    fontSizeOptions,
    fontWeightOptions,
    shadowTokens,
    typographyTokens,
  } = tokens;
  const typographyStyles = getTypographyStyles(tokens);
  const containerStyles = getContainerStyles(tokens);
  const shadowOptions = [
    { cssVar: '', value: 'none', label: '无', usage: '不使用阴影' },
    ...shadowTokens,
  ];
  const inspectorTypographyVars = {
    '--di-text-title-size': inspectorTypography.title.fontSize,
    '--di-text-title-weight': inspectorTypography.title.fontWeight,
    '--di-text-title-line-height': inspectorTypography.title.lineHeight,
    '--di-text-title-color': inspectorTypography.title.color,
    '--di-text-label-size': inspectorTypography.sectionLabel.fontSize,
    '--di-text-label-weight': inspectorTypography.sectionLabel.fontWeight,
    '--di-text-label-line-height': inspectorTypography.sectionLabel.lineHeight,
    '--di-text-label-color': inspectorTypography.sectionLabel.color,
    '--di-text-body-size': inspectorTypography.body.fontSize,
    '--di-text-body-weight': inspectorTypography.body.fontWeight,
    '--di-text-body-line-height': inspectorTypography.body.lineHeight,
    '--di-text-body-color': inspectorTypography.body.color,
    '--di-text-meta-size': inspectorTypography.meta.fontSize,
    '--di-text-meta-weight': inspectorTypography.meta.fontWeight,
    '--di-text-meta-line-height': inspectorTypography.meta.lineHeight,
    '--di-text-meta-color': inspectorTypography.meta.color,
    '--di-text-tiny-badge-size': inspectorTypography.tinyBadge.fontSize,
    '--di-text-tiny-badge-weight': inspectorTypography.tinyBadge.fontWeight,
    '--di-text-tiny-badge-line-height': inspectorTypography.tinyBadge.lineHeight,
    '--di-text-tiny-badge-color': inspectorTypography.tinyBadge.color,
  } as CSSProperties;
  const panelElRef = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<Element>(targetEl);
  const { panelPos, setPanelPos, onDragStart } = usePanelDrag(targetEl);
  const modalOpenRef = useRef(false);
  const [colors, setColors] = useState<Record<string, string>>({});
  const [radiusVal, setRadiusVal] = useState('');
  const [paddingVal, setPaddingVal] = useState('0px');
  const [marginVal, setMarginVal] = useState('0px');
  const [gapVal, setGapVal] = useState('0px');
  const [translateVal, setTranslateVal] = useState({ x: 0, y: 0 });
  const [positionBaseVal, setPositionBaseVal] = useState({ x: 0, y: 0 });
  const [widthVal, setWidthVal] = useState('');
  const [heightVal, setHeightVal] = useState('');
  const [widthMode, setWidthMode] = useState<SizeMode>('fixed');
  const [heightMode, setHeightMode] = useState<SizeMode>('hug');
  const [justifyVal, setJustifyVal] = useState('normal');
  const [alignItemsVal, setAlignItemsVal] = useState('normal');
  const [customRadius, setCustomRadius] = useState('');
  const [scope, setScope] = useState<ScopeMode>('current');
  const [pendingContext, setPendingContext] = useState<{ element: Element; scope: ScopeMode }>({ element: targetEl, scope: 'current' });
  const [note, setNote] = useState('');
  const [textContent, setTextContent] = useState<string | null>(null);
  const [pendingColors, setPendingColors] = useState<Record<string, string>>({});
  const [pendingRadius, setPendingRadius] = useState('');
  const [shadowVal, setShadowVal] = useState('none');
  const [shadowAuthoredVal, setShadowAuthoredVal] = useState('');
  const [pendingShadow, setPendingShadow] = useState('');
  const [borderColorVal, setBorderColorVal] = useState('');
  const [borderWidthVal, setBorderWidthVal] = useState('0px');
  const [borderStyleVal, setBorderStyleVal] = useState('none');
  const [pendingBorderColor, setPendingBorderColor] = useState('');
  const [pendingBorderWidth, setPendingBorderWidth] = useState('');
  const [pendingBorderStyle, setPendingBorderStyle] = useState('');
  const [expandedBorderColor, setExpandedBorderColor] = useState(false);
  const [showContainerStyleDrop, setShowContainerStyleDrop] = useState(false);
  const [showBorderWidthDrop, setShowBorderWidthDrop] = useState(false);
  const [showRadiusDrop, setShowRadiusDrop] = useState(false);
  const [containerCustomMode, setContainerCustomMode] = useState(false);
  const [showShadowDrop, setShowShadowDrop] = useState(false);
  const [showShadowColorDrop, setShowShadowColorDrop] = useState(false);
  const [shadowCustomMode, setShadowCustomMode] = useState(false);
  const [showStyleDrop, setShowStyleDrop] = useState(false);
  const [showWeightDrop, setShowWeightDrop] = useState(false);
  const [showFontSizeDrop, setShowFontSizeDrop] = useState(false);
  const [showTypographyStyleDrop, setShowTypographyStyleDrop] = useState(false);
  const [typographyCustomMode, setTypographyCustomMode] = useState(false);
  const [showScopeHelp, setShowScopeHelp] = useState(false);
  const [dropPos, setDropPos] = useState({ top: 0, left: 0 });
  const [fontSizeVal, setFontSizeVal] = useState('');
  const [fontWeightVal, setFontWeightVal] = useState('');
  const [textColorVal, setTextColorVal] = useState('');
  const [fontSizeCustomDraft, setFontSizeCustomDraft] = useState('');
  const [expandedTextColor, setExpandedTextColor] = useState(false);
  const [pendingFontSize, setPendingFontSize] = useState('');
  const [pendingFontWeight, setPendingFontWeight] = useState('');
  const [pendingTextColor, setPendingTextColor] = useState('');
  const [pendingPadding, setPendingPadding] = useState('');
  const [pendingMargin, setPendingMargin] = useState('');
  const [pendingGap, setPendingGap] = useState('');
  const [spaceCustomModes, setSpaceCustomModes] = useState<Record<SpaceVariant, boolean>>({
    padding: false,
    margin: false,
    gap: false,
  });
  const [pendingTranslate, setPendingTranslate] = useState<{ x: number; y: number } | null>(null);
  const [pendingWidth, setPendingWidth] = useState('');
  const [pendingHeight, setPendingHeight] = useState('');
  const [pendingWidthMode, setPendingWidthMode] = useState<SizeMode | null>(null);
  const [pendingHeightMode, setPendingHeightMode] = useState<SizeMode | null>(null);
  const [pendingJustifyContent, setPendingJustifyContent] = useState('');
  const [pendingAlignItems, setPendingAlignItems] = useState('');
  const [sizeDraft, setSizeDraft] = useState<Partial<Record<SizeAxis, string>>>({});
  const [copyMsg, setCopyMsg] = useState('');
  const [componentTextVal, setComponentTextVal] = useState('');
  const [componentTextDraft, setComponentTextDraft] = useState('');
  const [componentTextSlotVals, setComponentTextSlotVals] = useState<Record<string, string>>({});
  const [componentTextSlotDrafts, setComponentTextSlotDrafts] = useState<Record<string, string>>({});
  const [componentChildSlotVals, setComponentChildSlotVals] = useState<Record<string, string>>({});
  const [pendingComponentTextSlots, setPendingComponentTextSlots] = useState<Record<string, string>>({});
  const [pendingComponentText, setPendingComponentText] = useState<string | null>(null);
  const [componentSelectorVal, setComponentSelectorVal] = useState('');
  const [componentVariantVal, setComponentVariantVal] = useState<ButtonVariantKey>('secondary');
  const [componentVariantClassVal, setComponentVariantClassVal] = useState('');
  const [pendingComponentVariant, setPendingComponentVariant] = useState<ButtonVariantKey | ''>('');
  const [componentSizeVal, setComponentSizeVal] = useState<ButtonSizeKey>('m');
  const [pendingComponentSize, setPendingComponentSize] = useState<ButtonSizeKey | ''>('');
  const [iconColorVal, setIconColorVal] = useState<IconColorKey>('default');
  const [pendingIconColor, setPendingIconColor] = useState<IconColorKey | ''>('');
  const [badgeStatusVal, setBadgeStatusVal] = useState<BadgeStatusKey>('default');
  const [badgeStatusClassVal, setBadgeStatusClassVal] = useState('');
  const [pendingBadgeStatus, setPendingBadgeStatus] = useState<BadgeStatusKey | ''>('');
  const [cardVariantVal, setCardVariantVal] = useState<CardVariantKey>('default');
  const [cardVariantClassVal, setCardVariantClassVal] = useState('');
  const [pendingCardVariant, setPendingCardVariant] = useState<CardVariantKey | ''>('');
  const [componentInfoOpen, setComponentInfoOpen] = useState(false);
  const [componentLayoutOpen, setComponentLayoutOpen] = useState(true);
  const [annotationOpen, setAnnotationOpen] = useState(false);
  const [annotationText, setAnnotationText] = useState('');
  const [componentCreateOpen, setComponentCreateOpen] = useState(false);
  const [ownDrafts, setOwnDrafts] = useState<Record<string, LocalDraftEntry>>({});
  const localDrafts = sharedDrafts?.value ?? ownDrafts;
  const setLocalDrafts = sharedDrafts?.set ?? setOwnDrafts;
  const [hasCopied, setHasCopied] = useState(() => _copiedStyles.length > 0);
  const [expandedColor, setExpandedColor] = useState<string | null>(null);
  const [pendingNewToken, setPendingNewToken] = useState<{ cssVar: string; value: string; usage: string } | null>(null);
  const [addTokenModal, setAddTokenModal] = useState<{ value: string; cssProp?: string } | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  useEffect(() => { if (libraryRequest) { setLibraryWorkbenchOpen(true); setLibraryOpen(false); setComponentCreateOpen(false); } }, [libraryRequest]);
  const [libraryWorkbenchOpen, setLibraryWorkbenchOpen] = useState(false);
  const selectedRef = useRef<Element>(targetEl);
  const previewHistoryRef = useRef(new PreviewHistory());
  const localDraftsRef = useRef<Record<string, LocalDraftEntry>>({});
  const draftTargetInfoRef = useRef(new WeakMap<Element, Partial<Record<ScopeMode, DraftTargetInfo>>>());
  const gapTargetRef = useRef<HTMLElement | null>(null);

  useEffect(() => { modalOpenRef.current = addTokenModal !== null; }, [addTokenModal]);
  useEffect(() => { localDraftsRef.current = localDrafts; }, [localDrafts]);
  useEffect(() => { setComponentInfoOpen(false); }, [selected]);
  useEffect(() => { setComponentLayoutOpen(true); }, [selected]);

  function getDraftTargetInfo(el: Element, targetScope: ScopeMode = scope): DraftTargetInfo {
    if (sharedDrafts) return sharedDrafts.target(el, targetScope);
    const cached = draftTargetInfoRef.current.get(el) ?? {};
    if (cached[targetScope]) return cached[targetScope]!;
    const componentMeta = getInspectorComponentMeta(el);
    const selector = getSelectorForScope(el, targetScope);
    const info = {
      key: `${targetScope}:${selector}`,
      selector,
      targetLabel: getTargetDisplayLabel(el, componentMeta),
      scopeLabel: targetScope === 'current' ? '当前元素' : '相同元素',
    };
    draftTargetInfoRef.current.set(el, { ...cached, [targetScope]: info });
    return info;
  }

  function removeLocalDraftEntry(key: string) {
    setLocalDrafts(prev => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function getAnnotationTargetInfo(el: Element): DraftTargetInfo {
    return getDraftTargetInfo(el, 'current');
  }

  function getAnnotationChange(changes: LocalDraftChange[] = []): LocalDraftChange | undefined {
    return changes.find(change => change.prop === 'annotation:intent');
  }

  function updateAnnotationDraft(nextText: string) {
    const el = selectedRef.current;
    if (!el) return;
    const text = nextText.trim();
    const info = getAnnotationTargetInfo(el);
    setLocalDrafts(prev => {
      const existing = prev[info.key];
      const remainingChanges = existing?.changes.filter(change => change.prop !== 'annotation:intent') ?? [];
      if (!text) {
        if (!existing) return prev;
        const next = { ...prev };
        if (remainingChanges.length === 0) {
          delete next[info.key];
        } else {
          next[info.key] = { ...existing, changes: remainingChanges, updatedAt: Date.now() };
        }
        return next;
      }
      const change: LocalDraftChange = {
        prop: 'annotation:intent',
        from: 'AI识别',
        val: text,
      };
      const nextEntry: LocalDraftEntry = {
        ...info,
        changes: [...remainingChanges, change],
        updatedAt: Date.now(),
      };
      return { ...prev, [info.key]: nextEntry };
    });
  }

  // 选中逻辑
  const selectEl = useCallback((el: Element) => {
    selectedRef.current = el;
    getDraftTargetInfo(el, 'current');
    getDraftTargetInfo(el, 'component');
    const rect = el.getBoundingClientRect();
    setPanelPos(calcPanelPos(rect));
    if (el !== targetEl) onTargetChange(el);

    const elCs = getComputedStyle(el);
    const selectedComponentMeta = getInspectorComponentMeta(el);
    const selectedCapability = getComponentCapability(selectedComponentMeta);
    const annotationDraft = localDraftsRef.current[getAnnotationTargetInfo(el).key];
    setAnnotationText(getAnnotationChange(annotationDraft?.changes)?.val ?? '');
    const isButtonComponent = selectedCapability?.type === 'Button';
    const isIconComponent = selectedCapability?.type === 'Icon';
    const isBadgeComponent = selectedCapability?.type === 'Badge';
    const isCardComponent = selectedCapability?.type === 'Card';
    const hasEditableText = !!selectedCapability?.editableText;
    const c: Record<string, string> = {};
    for (const { prop } of COLOR_PROPS) {
      const val = getComputedColor(el, prop);
      if (!val || val === 'rgba(0, 0, 0, 0)' || val === 'transparent') continue;
      if (prop === 'border-color' && elCs.borderWidth.trim() === '0px') continue;
      c[prop] = val;
    }
    setColors(c);
    setPendingColors({});

    setFontSizeVal(elCs.fontSize.trim());
    setFontWeightVal(elCs.fontWeight.trim());
    setTextColorVal(normalizeColor(elCs.color.trim()));
    setFontSizeCustomDraft(elCs.fontSize.trim());
    setPendingFontSize(''); setPendingFontWeight(''); setPendingTextColor('');
    setTypographyCustomMode(false);
    setExpandedTextColor(false);

    const bw = elCs.borderTopWidth.trim();
    const bs = elCs.borderTopStyle.trim();
    const bc = normalizeColor(elCs.borderTopColor.trim());
    setBorderWidthVal(bw);
    setBorderStyleVal(bs);
    setBorderColorVal(bw !== '0px' ? bc : '');
    setPendingBorderColor(''); setPendingBorderWidth(''); setPendingBorderStyle('');
    setExpandedBorderColor(false);
    setShowContainerStyleDrop(false);
    setShowBorderWidthDrop(false);
    setShowRadiusDrop(false);
    setContainerCustomMode(false);

    const r = getComputedRadius(el);
    setRadiusVal(r);
    setPendingRadius('');

    const shadowComputed = elCs.boxShadow.trim() || 'none';
    setShadowVal(shadowComputed === 'rgba(0, 0, 0, 0) 0px 0px 0px 0px' ? 'none' : shadowComputed);
    setShadowAuthoredVal(getAuthoredStyleValue(el, 'box-shadow'));
    setPendingShadow('');
    setShadowCustomMode(false);
    setShowShadowDrop(false);
    setShowShadowColorDrop(false);

    const cs = getComputedStyle(el);
    const normPad = (v: string) => {
      const parts = v.trim().split(' ');
      return parts.every(p => p === parts[0]) ? parts[0] : v.trim();
    };
    setPaddingVal(normPad(`${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`));
    setMarginVal(normPad(`${cs.marginTop} ${cs.marginRight} ${cs.marginBottom} ${cs.marginLeft}`));
    if (canControlElementGap(el)) {
      const g = cs.gap.trim();
      setGapVal(g === 'normal' ? '0px' : g);
      gapTargetRef.current = el as HTMLElement;
    } else {
      setGapVal('0px');
      gapTargetRef.current = null;
    }
    setPendingPadding(''); setPendingMargin(''); setPendingGap('');
    setSpaceCustomModes({ padding: false, margin: false, gap: false });

    const nextTranslate = parseTranslate(cs.translate);
    setTranslateVal(nextTranslate);
    setPositionBaseVal(getPositionBase(el, nextTranslate));
    setWidthVal(cs.width.trim());
    setHeightVal(cs.height.trim());
    setWidthMode(inferSizeMode(el, 'width', cs.width.trim()));
    setHeightMode(inferSizeMode(el, 'height', cs.height.trim()));
    setJustifyVal(cs.justifyContent.trim() || 'normal');
    setAlignItemsVal(cs.alignItems.trim() || 'normal');
    setPendingTranslate(null); setPendingWidth(''); setPendingHeight('');
    setPendingWidthMode(null); setPendingHeightMode(null);
    setPendingJustifyContent('');
    setPendingAlignItems('');
    setSizeDraft({});

    setNote('');
    setTextContent(getTextContent(el));
    if (selectedComponentMeta) {
      setComponentSelectorVal(getSelectorForScope(el, 'component'));
    } else {
      setComponentSelectorVal('');
    }
    if (hasEditableText) {
      const componentText = getButtonText(el);
      setComponentTextVal(componentText);
      setComponentTextDraft(componentText);
    } else {
      setComponentTextVal('');
      setComponentTextDraft('');
    }
    const editableSlotValues = getComponentSlotValues(el, selectedCapability?.textSlots);
    const childSlotValues = getComponentSlotValues(el, selectedCapability?.childSlots);
    setComponentTextSlotVals(editableSlotValues);
    setComponentTextSlotDrafts(editableSlotValues);
    setComponentChildSlotVals(childSlotValues);
    if (isButtonComponent) {
      setComponentVariantVal(normalizeButtonVariant(selectedComponentMeta?.variant ?? ''));
      setComponentVariantClassVal(getButtonVariantClass(el));
      setComponentSizeVal(inferButtonSize(el));
    } else if (isIconComponent) {
      setComponentVariantVal('secondary');
      setComponentVariantClassVal('');
      setComponentSizeVal(inferIconSize(el));
      setIconColorVal(inferIconColor(el));
    } else if (isBadgeComponent) {
      const status = inferBadgeStatus(getClasses(el));
      setComponentVariantVal('secondary');
      setComponentVariantClassVal('');
      setComponentSizeVal(inferBadgeSize(el));
      setBadgeStatusVal(status);
      setBadgeStatusClassVal(getBadgeStatusClass(el));
    } else if (isCardComponent) {
      setComponentVariantVal('secondary');
      setComponentVariantClassVal('');
      setComponentSizeVal('m');
      setIconColorVal('default');
      setBadgeStatusVal('default');
      setBadgeStatusClassVal('');
      setCardVariantVal(inferCardVariant(getClasses(el)));
      setCardVariantClassVal(getCardVariantClass(el));
    } else {
      setComponentVariantVal('secondary');
      setComponentVariantClassVal('');
      setComponentSizeVal('m');
      setIconColorVal('default');
      setBadgeStatusVal('default');
      setBadgeStatusClassVal('');
      setCardVariantVal('default');
      setCardVariantClassVal('');
    }
    setPendingComponentText(null);
    setPendingComponentTextSlots({});
    setPendingComponentVariant('');
    setPendingComponentSize('');
    setPendingIconColor('');
    setPendingBadgeStatus('');
    setPendingCardVariant('');
    setComponentCreateOpen(false);
    setPendingNewToken(null);
    setExpandedColor(null);
    setShowScopeHelp(false);
    setSelected(el);
    setPendingContext({ element: el, scope });
  }, [onTargetChange, targetEl, scope, setPanelPos]);

  useEffect(() => { selectEl(targetEl); }, [targetEl, scope]); // eslint-disable-line

  useEffect(() => {
    document.querySelectorAll('.di-selected').forEach(e => e.classList.remove('di-selected'));
    if (!selectionActive) return;
    if (scope !== 'current') {
      getScopeTargets(selected, scope).forEach(e => e.classList.add('di-selected'));
    } else {
      selected.classList.add('di-selected');
    }
    return () => {
      document.querySelectorAll('.di-selected').forEach(e => e.classList.remove('di-selected'));
    };
  }, [selected, scope, selectionActive]);

  // ─── 应用改动到 DOM ───────────────────────────────────────────
  function describePreviewValue(target: Element, prop: string): string {
    const meta = getInspectorComponentMeta(target);
    const capability = getComponentCapability(meta);
    if (prop === 'component-variant') {
      if (capability?.variantKind === 'card') {
        const variant = inferCardVariant(getClasses(target));
        return CARD_VARIANT_OPTIONS.find(option => option.key === variant)?.label ?? variant;
      }
      return normalizeButtonVariant(meta?.variant ?? '');
    }
    if (prop === 'component-status') return inferBadgeStatus(getClasses(target));
    if (prop === 'component-color') return inferIconColor(target);
    if (prop === 'component-size') {
      return (capability?.sizeKind === 'icon' ? inferIconSize(target) : capability?.sizeKind === 'badge' ? inferBadgeSize(target) : inferButtonSize(target)).toUpperCase();
    }
    const value = getComputedStyle(target).getPropertyValue(prop).trim();
    if (prop === 'box-shadow') return getShadowChangeDisplay(value, getAuthoredStyleValue(target, prop), shadowTokens);
    if (prop === 'gap' && value === 'normal') return '0px';
    if (prop === 'translate') {
      const translate = parseTranslate(value);
      const base = getPositionBase(target, translate);
      return formatPositionRecord({ x: base.x + translate.x, y: base.y + translate.y });
    }
    return /color$/.test(prop) ? formatColorChangeRecord(value, tokenMap, colorPalette, tokenLabels, target, prop) : value;
  }

  function previewChange(prop: string, targets: Element[], mutate: () => void, styles: string[] = [], classes = false) {
    const info = getDraftTargetInfo(selectedRef.current);
    previewHistoryRef.current.apply(info.key, prop, targets, mutate, {
      styles, classes, describe: target => describePreviewValue(target, prop),
    });
  }

  function applyToDOM(changes: { prop: string; val: string }[]) {
    const el = selectedRef.current;
    if (!el) return;
    const targets = getScopeTargets(el, scope);
    changes.forEach(({ prop, val }) => {
      const heightProp = prop === 'height' || prop === 'min-height' || prop === 'max-height';
      previewChange(heightProp ? 'height' : prop, targets, () => {
        targets.forEach(t => (t as HTMLElement).style.setProperty(prop, val));
      }, heightProp ? ['height', 'min-height', 'max-height'] : [prop]);
    });
  }

  function handleAddToken(val: string, cssProp?: string) {
    setAddTokenModal({ value: val, cssProp });
  }

  function handleTokenConfirm(cssVar: string, val: string, usage: string) {
    setPendingNewToken({ cssVar, value: val, usage });
    onTokenMapUpdate({ [val]: cssVar });
    (tokenLabels as Record<string, string>)[cssVar] = cssVar.replace('--color-', '').replace(/-/g, '·');
  }

  function liveApply(prop: string, val: string) {
    if (prop === 'gap' && gapTargetRef.current) {
      if (isNegativeSpacingValue(val)) return;
      const targets = getScopeTargets(gapTargetRef.current, scope);
      previewChange('gap', targets, () => targets.forEach(target => (target as HTMLElement).style.setProperty('gap', val)), ['gap']);
    } else {
      applyToDOM([{ prop, val }]);
    }
  }

  function liveApplyMany(changes: { prop: string; val: string }[]) {
    applyToDOM(changes);
  }

  function applyTypographyStyle(style: TypographyStyleOption) {
    setPendingFontSize(style.value);
    setPendingFontWeight(style.fontWeight);
    setPendingTextColor(style.color);
    setTypographyCustomMode(false);
    liveApplyMany([
      { prop: 'font-size', val: style.value },
      { prop: 'font-weight', val: style.fontWeight },
      { prop: 'color', val: style.color },
    ]);
  }

  function applyContainerStyle(style: ContainerStyleOption) {
    const background = style.backgroundVar && getComputedStyle(selected).getPropertyValue(style.backgroundVar).trim() ? `var(${style.backgroundVar})` : style.backgroundColor;
    const border = style.colorVar && getComputedStyle(selected).getPropertyValue(style.colorVar).trim() ? `var(${style.colorVar})` : style.borderColor;
    setPendingColors(prev => ({ ...prev, 'background-color': background }));
    setPendingBorderColor(border);
    setPendingBorderWidth(style.borderWidth);
    setPendingBorderStyle(style.borderStyle);
    setPendingRadius(style.borderRadius);
    setCustomRadius('');
    setContainerCustomMode(false);
    liveApplyMany([
      { prop: 'background-color', val: background },
      { prop: 'border-color', val: border },
      { prop: 'border-width', val: style.borderWidth },
      { prop: 'border-style', val: style.borderStyle },
      { prop: 'border-radius', val: style.borderRadius },
    ]);
  }

  function getPendingEntries() {
    const el = selectedRef.current;
    if (!el) return null;
    const fixedMinHeight = pendingHeight && pendingHeightMode === 'fixed'
      ? `${getOneLineHugHeight(el) || Number.parseFloat(pendingHeight) || 0}px`
      : '';

    const pending: [string, string][] = [
      ...Object.entries(pendingColors),
      ...(pendingTextColor ? [['color', pendingTextColor] as [string, string]] : []),
      ...(pendingRadius ? [['border-radius', pendingRadius] as [string, string]] : []),
      ...(pendingShadow ? [['box-shadow', pendingShadow] as [string, string]] : []),
      ...(pendingBorderColor ? [['border-color', pendingBorderColor] as [string, string]] : []),
      ...(pendingBorderWidth ? [['border-width', pendingBorderWidth] as [string, string]] : []),
      ...(pendingBorderStyle ? [['border-style', pendingBorderStyle] as [string, string]] : []),
      ...(pendingFontSize ? [['font-size', pendingFontSize] as [string, string]] : []),
      ...(pendingFontWeight ? [['font-weight', pendingFontWeight] as [string, string]] : []),
      ...(pendingPadding ? [['padding', pendingPadding] as [string, string]] : []),
      ...(pendingMargin ? [['margin', pendingMargin] as [string, string]] : []),
      ...(pendingGap && gapTargetRef.current ? [['gap', pendingGap] as [string, string]] : []),
      ...(pendingTranslate ? [['translate', formatTranslate(pendingTranslate)] as [string, string]] : []),
      ...(pendingWidth ? [['width', pendingWidth] as [string, string]] : []),
      ...(pendingHeight ? [['height', pendingHeight] as [string, string]] : []),
      ...(fixedMinHeight ? [['min-height', fixedMinHeight] as [string, string]] : []),
      ...(pendingHeight && pendingHeightMode === 'fixed' ? [['max-height', pendingHeight] as [string, string]] : []),
      ...(pendingJustifyContent ? [['justify-content', pendingJustifyContent] as [string, string]] : []),
      ...(pendingAlignItems ? [['align-items', pendingAlignItems] as [string, string]] : []),
    ];

    const gapEntry = pending.find(([p]) => p === 'gap');
    const nonGapPending = pending.filter(([p]) => p !== 'gap');
    const selector = getSelectorForScope(el, scope);
    const entries: { selector: string; changes: { prop: string; val: string; from?: string }[]; note?: string }[] = [];

    if (gapEntry && gapTargetRef.current && gapTargetRef.current !== el) {
      entries.push({
        selector: getSelectorForScope(gapTargetRef.current, 'current'),
        changes: [{ prop: 'gap', from: gapVal, val: gapEntry[1] }],
      });
    }

    entries.push({
      selector,
      changes: (gapEntry && gapTargetRef.current !== el ? nonGapPending : pending)
        .map(([prop, val]) => ({ prop, from: getOriginalValueForProp(prop), val })),
      note: note || undefined,
    });

    return { el, selector, pending, entries };
  }

  function getDisplayPosition(translate: { x: number; y: number }) {
    return {
      x: positionBaseVal.x + translate.x,
      y: positionBaseVal.y + translate.y,
    };
  }

  function getTranslateFromDisplayPosition(pos: { x: number; y: number }) {
    return {
      x: pos.x - positionBaseVal.x,
      y: pos.y - positionBaseVal.y,
    };
  }

  function setTranslateAxis(axis: 'x' | 'y', value: string) {
    const base = getDisplayPosition(pendingTranslate ?? translateVal);
    const nextValue = getNumericCssValue(normalizeCssSize(value));
    const next = getTranslateFromDisplayPosition({ ...base, [axis]: nextValue });
    setPendingTranslate(next);
    liveApply('translate', formatTranslate(next));
  }

  function getAlignmentLabel(prop: AlignProp, value: string): string {
    const options = prop === 'justify-content' ? JUSTIFY_OPTIONS : ALIGN_ITEMS_OPTIONS;
    return options.find(option => option.value === value)?.label ?? value;
  }

  function setAlignment(prop: AlignProp, value: string) {
    if (prop === 'justify-content') setPendingJustifyContent(value);
    else setPendingAlignItems(value);
    liveApply(prop, value);
  }

  function stepTranslateAxis(axis: 'x' | 'y', delta: number) {
    const base = getDisplayPosition(pendingTranslate ?? translateVal);
    setTranslateAxis(axis, `${base[axis] + delta}px`);
  }

  function stepSize(prop: SizeAxis, value: string, delta: number) {
    const fallback = getNumericCssValue(prop === 'width' ? pendingWidth || widthVal : pendingHeight || heightVal);
    const next = `${Math.round(getNumericCssValue(value, fallback) + delta)}px`;
    setSizeDraft(prev => ({ ...prev, [prop]: formatLengthControlValue(next) }));
    setSize(prop, next, 'fixed');
  }

  function setCustomShadowPart(part: keyof ShadowParts, value: string) {
    const current = parseShadowParts(pendingShadow || shadowVal);
    const nextParts = {
      ...current,
      [part]: part === 'color' ? value : normalizeShadowLengthInput(value),
    };
    const next = buildShadowValue(nextParts);
    setShadowCustomMode(true);
    setPendingShadow(next);
    liveApply('box-shadow', next);
  }

  function stepCustomShadowPart(part: Exclude<keyof ShadowParts, 'color'>, delta: number) {
    const current = parseShadowParts(pendingShadow || shadowVal);
    const next = `${Math.round(getNumericCssValue(current[part]) + delta)}px`;
    setCustomShadowPart(part, next);
  }

  function setSize(prop: SizeAxis, val: string, mode: SizeMode = 'fixed') {
    const current = prop === 'width' ? widthVal : heightVal;
    const next = normalizeCssSize(val);
    const selectedEl = selectedRef.current;
    const cssValue = prop === 'height' && mode === 'fixed'
      ? clampHeightToOneLine(next, selectedEl)
      : mode === 'fixed' ? next : sizeValueForMode(mode, current);
    if (prop === 'width') {
      setPendingWidth(cssValue);
      setPendingWidthMode(mode);
    } else {
      setPendingHeight(cssValue);
      setPendingHeightMode(mode);
    }
    if (prop === 'height' && mode === 'fixed') {
      const minHeight = `${getOneLineHugHeight(selectedEl) || Number.parseFloat(cssValue) || 0}px`;
      liveApplyMany([
        { prop: 'height', val: cssValue },
        { prop: 'min-height', val: minHeight },
        { prop: 'max-height', val: cssValue },
      ]);
      return;
    }
    if (prop === 'height') {
      const el = selectedRef.current as HTMLElement | null;
      if (el) {
        const targets = getScopeTargets(el, scope);
        previewChange('height', targets, () => {
          targets.forEach(t => (t as HTMLElement).style.removeProperty('min-height'));
          targets.forEach(t => (t as HTMLElement).style.removeProperty('max-height'));
        }, ['height', 'min-height', 'max-height']);
      }
    }
    liveApply(prop, cssValue);
  }

  function getComponentTargets(): Element[] {
    const el = selectedRef.current;
    return el ? getScopeTargets(el, scope) : [];
  }

  function getComponentContentTargets(): Element[] {
    const el = selectedRef.current;
    return el ? [el] : [];
  }

  function updateComponentText(value: string) {
    setComponentTextDraft(value);
    setPendingComponentText(value);
    getComponentContentTargets().forEach(target => { setEditableText(target, value); });
  }

  function updateComponentTextSlot(slot: ComponentTextSlotDefinition, value: string) {
    setComponentTextSlotDrafts(prev => ({ ...prev, [slot.key]: value }));
    setPendingComponentTextSlots(prev => ({ ...prev, [slot.key]: value }));
    getComponentContentTargets().forEach(target => {
      const slotEl = getComponentSlotElement(target, slot);
      if (slotEl) setEditableText(slotEl, value);
    });
  }

  function updateComponentVariant(variant: ButtonVariantKey) {
    const targets = getComponentTargets();
    setPendingComponentVariant(variant);
    previewChange('component-variant', targets, () => {
      setButtonVariantOnTargets(targets, variant, variant === componentVariantVal ? componentVariantClassVal : undefined);
    }, [], true);
  }

  function updateComponentSize(size: ButtonSizeKey) {
    const capability = getComponentCapability(getInspectorComponentMeta(selectedRef.current));
    const targets = getComponentTargets();
    setPendingComponentSize(size);
    previewChange('component-size', targets, () => {
      if (size === componentSizeVal) {
        if (capability?.sizeKind === 'icon') clearIconSizeOnTargets(targets);
        else if (capability?.sizeKind === 'badge') clearBadgeSizeOnTargets(targets);
        else clearButtonSizeOnTargets(targets);
      } else if (capability?.sizeKind === 'icon') setIconSizeOnTargets(targets, size);
      else if (capability?.sizeKind === 'badge') setBadgeSizeOnTargets(targets, size);
      else setButtonSizeOnTargets(targets, size);
    }, capability?.sizeKind === 'icon' ? ['width', 'height'] : ['min-height', 'padding', 'font-size']);
  }

  function updateIconColor(color: IconColorKey) {
    const targets = getComponentTargets();
    setPendingIconColor(color);
    previewChange('component-color', targets, () => {
      if (color === iconColorVal) clearIconColorOnTargets(targets);
      else setIconColorOnTargets(targets, color);
    }, ['color']);
  }

  function updateBadgeStatus(status: BadgeStatusKey) {
    const targets = getComponentTargets();
    setPendingBadgeStatus(status);
    previewChange('component-status', targets, () => {
      setBadgeStatusOnTargets(targets, status, status === badgeStatusVal ? badgeStatusClassVal : undefined);
    }, [], true);
  }

  function updateBadgeStatusOnElement(element: Element, status: BadgeStatusKey) {
    const currentStatus = inferBadgeStatus(getClasses(element));
    const info = getDraftTargetInfo(element, 'current');
    if (status !== currentStatus) {
      previewHistoryRef.current.apply(info.key, 'component-status', [element], () => {
        setBadgeStatusOnTargets([element], status);
      }, { classes: true });
      setLocalDrafts(prev => mergeDraftChanges(prev, info, [{
        prop: 'component-status', from: currentStatus, val: status,
        fromKey: currentStatus, valueKey: status, label: '标签状态',
      }], Date.now()));
    }
    setScope('current');
    selectEl(element);
  }

  function updateCardVariant(variant: CardVariantKey) {
    const targets = getComponentTargets();
    setPendingCardVariant(variant);
    previewChange('component-variant', targets, () => {
      setCardVariantOnTargets(targets, variant, variant === cardVariantVal ? cardVariantClassVal : undefined);
    }, [], true);
  }

  function getOriginalValueForProp(prop: string) {
    if (prop === 'font-size') return fontSizeVal;
    if (prop === 'font-weight') return fontWeightVal;
    if (prop === 'color') return formatColorChangeRecord(textColorVal, tokenMap, colorPalette, tokenLabels, selected, 'color');
    if (prop === 'background-color') return formatColorChangeRecord(colors[prop] ?? '', tokenMap, colorPalette, tokenLabels, selected, prop);
    if (prop === 'border-color') return formatColorChangeRecord(borderColorVal, tokenMap, colorPalette, tokenLabels, selected, 'border-color');
    if (prop === 'border-width') return borderWidthVal;
    if (prop === 'border-style') return borderStyleVal;
    if (prop === 'border-radius') return radiusVal;
    if (prop === 'box-shadow') return getShadowChangeDisplay(shadowVal, shadowAuthoredVal, shadowTokens);
    if (prop === 'padding') return paddingVal;
    if (prop === 'margin') return marginVal;
    if (prop === 'gap') return gapVal;
    if (prop === 'translate') return formatTranslate(translateVal);
    if (prop === 'width') return widthVal;
    if (prop === 'height') return heightVal;
    if (prop === 'min-height') return `${getOneLineHugHeight(selectedRef.current) || Number.parseFloat(heightVal) || 0}px`;
    if (prop === 'max-height') return heightVal;
    if (prop === 'justify-content') return getAlignmentLabel('justify-content', justifyVal);
    if (prop === 'align-items') return getAlignmentLabel('align-items', alignItemsVal);
    return '';
  }

  function formatChangeRecordValue(prop: string, value: string): string {
    if (prop === 'padding' || prop === 'margin') {
      return getSpaceRecordSummary(prop, value) || '无';
    }
    if (prop === 'gap') {
      return getSpaceRecordSummary('gap', value) || '无';
    }
    if (prop === 'width' || prop === 'height' || prop === 'min-height' || prop === 'max-height') {
      return formatSizeDisplay(value);
    }
    if (prop === 'justify-content') return getAlignmentLabel('justify-content', value);
    if (prop === 'align-items') return getAlignmentLabel('align-items', value);
    return value;
  }

  function normalizeChangeRecordValue(prop: string, value: string): string {
    const formatted = formatChangeRecordValue(prop, value).trim();
    if (!formatted || formatted === '无' || formatted === 'none') return 'empty';
    if (isZeroLengthValue(formatted)) return '0';
    return formatted.replace(/\s+/g, ' ');
  }

  function getPendingChangeRecords(includeUnchanged = false) {
    const records: LocalDraftChange[] = [];
    const add = (prop: string, from: string, val: string) => {
      const el = selectedRef.current;
      const targetScope = isInstanceContentChange(prop) ? 'current' : scope;
      const originals = previewHistoryRef.current.originalValues(getDraftTargetInfo(el, targetScope).key, prop);
      const distinct = [...new Set(originals.map(value => normalizeChangeRecordValue(prop, value)))];
      const mixed = distinct.length > 1;
      const baseline = originals[0] ?? from;
      if (!includeUnchanged && !mixed && normalizeChangeRecordValue(prop, baseline) === normalizeChangeRecordValue(prop, val)) return;
      records.push({
        prop,
        from: mixed ? `混合（${[...new Set(originals.map(value => formatChangeRecordValue(prop, value)))].join(' / ')}）` : formatChangeRecordValue(prop, baseline),
        val: formatChangeRecordValue(prop, val),
        label: getChangeLabel(prop),
        fromKey: mixed ? `mixed:${JSON.stringify(distinct)}` : normalizeChangeRecordValue(prop, baseline),
        valueKey: normalizeChangeRecordValue(prop, val),
      });
    };
    if (pendingFontSize) add('font-size', fontSizeVal, pendingFontSize);
    if (pendingFontWeight) add('font-weight', fontWeightVal, pendingFontWeight);
    if (pendingTextColor) add('color', formatColorChangeRecord(textColorVal, tokenMap, colorPalette, tokenLabels, selected, 'color'), formatColorChangeRecord(pendingTextColor, tokenMap, colorPalette, tokenLabels, selected, 'color'));
    for (const [prop, val] of Object.entries(pendingColors)) {
      add(prop, formatColorChangeRecord(colors[prop] ?? '', tokenMap, colorPalette, tokenLabels, selected, prop), formatColorChangeRecord(val, tokenMap, colorPalette, tokenLabels, selected, prop));
    }
    if (pendingBorderColor) add('border-color', formatColorChangeRecord(borderColorVal, tokenMap, colorPalette, tokenLabels, selected, 'border-color'), formatColorChangeRecord(pendingBorderColor, tokenMap, colorPalette, tokenLabels, selected, 'border-color'));
    if (pendingBorderWidth) add('border-width', borderWidthVal, pendingBorderWidth);
    if (pendingBorderStyle) add('border-style', borderStyleVal, pendingBorderStyle);
    if (pendingRadius) add('border-radius', radiusVal, pendingRadius);
    if (pendingShadow) add('box-shadow', getShadowChangeDisplay(shadowVal, shadowAuthoredVal, shadowTokens), getShadowChangeDisplay(pendingShadow, pendingShadow, shadowTokens));
    if (pendingPadding) add('padding', paddingVal, pendingPadding);
    if (pendingMargin) add('margin', marginVal, pendingMargin);
    if (pendingGap) add('gap', gapVal, pendingGap);
    if (pendingTranslate) add('translate', formatPositionRecord(getDisplayPosition(translateVal)), formatPositionRecord(getDisplayPosition(pendingTranslate)));
    if (pendingWidth) add('width', widthVal, pendingWidth);
    if (pendingHeight) add('height', heightVal, pendingHeight);
    if (pendingJustifyContent) add('justify-content', justifyVal, pendingJustifyContent);
    if (pendingAlignItems) add('align-items', alignItemsVal, pendingAlignItems);
    if (pendingComponentText !== null) {
      add('component-text', componentTextVal || '空', pendingComponentText || '空');
    }
    for (const [slotKey, nextValue] of Object.entries(pendingComponentTextSlots)) {
      const fromValue = componentTextSlotVals[slotKey] ?? '空';
      add(`component-slot:${slotKey}`, fromValue || '空', nextValue || '空');
    }
    if (pendingComponentVariant) add('component-variant', componentVariantVal, pendingComponentVariant);
    if (pendingComponentSize) add('component-size', componentSizeVal.toUpperCase(), pendingComponentSize.toUpperCase());
    if (pendingIconColor) add('component-color', iconColorVal, pendingIconColor);
    if (pendingBadgeStatus) add('component-status', badgeStatusVal, pendingBadgeStatus);
    if (pendingCardVariant) {
      const fromLabel = CARD_VARIANT_OPTIONS.find(option => option.key === cardVariantVal)?.label ?? cardVariantVal;
      const toLabel = CARD_VARIANT_OPTIONS.find(option => option.key === pendingCardVariant)?.label ?? pendingCardVariant;
      add('component-variant', fromLabel, toLabel);
    }
    if (pendingNewToken) add('token', '新增', `${pendingNewToken.cssVar}: ${pendingNewToken.value}`);
    return records;
  }

  useEffect(() => {
    const el = selectedRef.current;
    if (!el || el !== selected || el !== targetEl) return;
    if (pendingContext.element !== el || pendingContext.scope !== scope) return;
    const changes = getPendingChangeRecords(true);
    const current = getDraftTargetInfo(el, 'current');
    const scoped = getDraftTargetInfo(el, scope);
    const next = changes.length ? mergeScopedDraftChanges(localDrafts, current, scoped, changes, Date.now()) : localDrafts;
    previewHistoryRef.current.prune(next);
    if (next !== localDrafts) setLocalDrafts(next);
  });

  function getChangeLabel(prop: string) {
    if (prop.startsWith('annotation:')) return '标注 · AI识别';
    if (prop.startsWith('library-token:') || prop.startsWith('library-component:')) {
      const [resource = '', action = '', name = '未命名'] = prop.split(':');
      const resourceLabel = resource === 'library-token' ? 'Token' : '组件规格';
      const actionLabel = action === 'create' ? '新增' : action === 'update' ? '编辑' : action === 'delete' ? '删除' : '变更';
      return `${resourceLabel} · ${actionLabel} · ${name}`;
    }
    if (prop.startsWith('component-variant-group:')) {
      const [, name = '未命名组件'] = prop.split(':');
      return `创建变体组 · ${name}`;
    }
    if (prop.startsWith('component-new-variant:')) {
      const [, dimension = '自定义', name = '未命名'] = prop.split(':');
      return `创建变体 · ${dimension} · ${name}`;
    }
    const map: Record<string, string> = {
      'font-size': '字号',
      'font-weight': '字重',
      'color': '文字色',
      'background-color': '背景色',
      'border-color': '边框色',
      'border-width': '边框粗细',
      'border-style': '边框样式',
      'border-radius': '圆角',
      'box-shadow': '阴影',
      'padding': '内边距',
      'margin': '外边距',
      'gap': '元素间距',
      'translate': '位置',
      'width': '宽度',
      'height': '高度',
      'min-height': '最小高度',
      'max-height': '最大高度',
      'justify-content': '水平对齐',
      'align-items': '垂直对齐',
      'component-text': '组件文案',
      'component-variant': componentCapability?.variantKind === 'card' ? '组件展示' : '组件变体',
      'component-size': '组件尺寸',
      'component-color': '组件颜色',
      'component-status': '标签状态',
      'component-spec': '组件规格',
    };
    if (prop.startsWith('component-slot:')) {
      const slotKey = prop.replace('component-slot:', '');
      const slotLabel = componentCapability?.textSlots?.find(slot => slot.key === slotKey)?.label ?? slotKey;
      return `组件内容 · ${slotLabel}`;
    }
    return map[prop] || prop;
  }

  const {
    submitMsg,
    setSubmitMsg,
    buildAiTaskPrompt,
    buildAiDraftBasketPrompt,
    saveDesignTask,
    copyDraftEntriesToAi,
    buildComponentSpecDraftEntry,
    recordLibraryCrudChange,
  } = useDraftSubmission({
    designGuidance,
    designTaskEndpoint,
    note,
    hasSharedDrafts: Boolean(sharedDrafts),
    onSharedReview: sharedDrafts?.onReview,
    selectedRef,
    localDraftsRef,
    setLocalDrafts,
    getDraftTargetInfo: el => getDraftTargetInfo(el),
    getChangeLabel,
  });

  const { styleIntentSummary, handleDeleteStyleIntent } = useStyleIntents(endpoints, setSubmitMsg);

  function openComponentCreateDrawer() {
    setLibraryOpen(false);
    setComponentCreateOpen(true);
  }

  function handleCommitComponentSpec(draft: ComponentMakerSpecDraft) {
    const nextEntry = buildComponentSpecDraftEntry(draft);
    const nextDrafts = { ...localDraftsRef.current, [nextEntry.key]: nextEntry };
    setLocalDrafts(nextDrafts);
    setComponentCreateOpen(false);
    copyDraftEntriesToAi(Object.values(nextDrafts));
  }

  function handleSubmitToAi() {
    if (sharedDrafts) { sharedDrafts.onReview(); return; }
    const draftEntries = Object.values(localDraftsRef.current);
    if (draftEntries.length > 0) {
      copyDraftEntriesToAi(draftEntries);
      return;
    }

    const payload = getPendingEntries();
    if (!payload) return;
    const { el, pending, selector } = payload;
    const componentMeta = getInspectorComponentMeta(el);
    const changes = getPendingChangeRecords();
    if (pending.length === 0 && !note && !componentMeta) {
      setSubmitMsg('先改点样式或写备注');
      setTimeout(() => setSubmitMsg(''), 1800);
      return;
    }

    const hasOnlyInstanceContentPending = componentMeta
      && (pendingComponentText !== null || Object.keys(pendingComponentTextSlots).length > 0)
      && !pendingComponentVariant
      && !pendingComponentSize
      && !pendingIconColor
      && !pendingBadgeStatus
      && !pendingCardVariant
      && pending.length === 0;
    const scopeLabel = hasOnlyInstanceContentPending
      ? '当前元素'
      : scope === 'current' ? '当前元素' : '相同元素';
    const stableSelector = componentMeta && hasComponentAttrPending && componentSelectorVal
      ? componentSelectorVal
      : selector;

    const prompt = buildAiTaskPrompt({
      pageLabel: `${document.title || '当前页面'}（${window.location.href}）`,
      targetLabel: getTargetDisplayLabel(el, componentMeta),
      selector: stableSelector,
      scopeLabel,
      changes,
      note,
    });
    debugAiPrompt(prompt, 'single');
    if (designTaskEndpoint) {
      void saveDesignTask(prompt, [{ selector: stableSelector, targetLabel: getTargetDisplayLabel(el, componentMeta), scopeLabel }]);
      return;
    }
    copyTextToClipboard(prompt)
      .then((copied) => {
        setSubmitMsg(copied ? '已复制' : '复制失败');
        setTimeout(() => setSubmitMsg(''), copied ? 2200 : 1800);
      })
      .catch(() => {
        setSubmitMsg('复制失败');
        setTimeout(() => setSubmitMsg(''), 1800);
      });
  }

  function clearPendingForProp(prop: string) {
    if (prop === 'font-size') setPendingFontSize('');
    else if (prop === 'font-weight') setPendingFontWeight('');
    else if (prop === 'color') setPendingTextColor('');
    else if (prop === 'background-color') {
      setPendingColors(prev => {
        const next = { ...prev };
        delete next[prop];
        return next;
      });
    } else if (prop === 'border-color') setPendingBorderColor('');
    else if (prop === 'border-width') setPendingBorderWidth('');
    else if (prop === 'border-style') setPendingBorderStyle('');
    else if (prop === 'border-radius') setPendingRadius('');
    else if (prop === 'box-shadow') {
      setPendingShadow('');
      setShadowCustomMode(false);
    } else if (prop === 'padding') setPendingPadding('');
    else if (prop === 'margin') setPendingMargin('');
    else if (prop === 'gap') setPendingGap('');
    else if (prop === 'translate') setPendingTranslate(null);
    else if (prop === 'justify-content') setPendingJustifyContent('');
    else if (prop === 'align-items') setPendingAlignItems('');
    else if (prop === 'width') {
      setPendingWidth('');
      setPendingWidthMode(null);
      setSizeDraft(prev => {
        const next = { ...prev };
        delete next.width;
        return next;
      });
    } else if (prop === 'height' || prop === 'min-height' || prop === 'max-height') {
      setPendingHeight('');
      setPendingHeightMode(null);
      setSizeDraft(prev => {
        const next = { ...prev };
        delete next.height;
        return next;
      });
    } else if (prop === 'component-text') {
      setPendingComponentText(null);
      setComponentTextDraft(componentTextVal);
      getComponentContentTargets().forEach(target => { setEditableText(target, componentTextVal); });
    } else if (prop.startsWith('component-slot:')) {
      const slotKey = prop.replace('component-slot:', '');
      setPendingComponentTextSlots(prev => {
        const next = { ...prev };
        delete next[slotKey];
        return next;
      });
      setComponentTextSlotDrafts(prev => ({ ...prev, [slotKey]: componentTextSlotVals[slotKey] ?? '' }));
      const slot = componentCapability?.textSlots?.find(item => item.key === slotKey);
      if (slot) {
        getComponentContentTargets().forEach(target => {
          const slotEl = getComponentSlotElement(target, slot);
          if (slotEl) setEditableText(slotEl, componentTextSlotVals[slot.key] ?? '');
        });
      }
    } else if (prop === 'component-variant') {
      setPendingComponentVariant('');
      setPendingCardVariant('');
    } else if (prop === 'component-size') {
      setPendingComponentSize('');
    } else if (prop === 'component-color') {
      setPendingIconColor('');
    } else if (prop === 'component-status') {
      setPendingBadgeStatus('');
    }
  }

  function getDraftSelectorTargets(selector: string): Element[] {
    try {
      return Array.from(document.querySelectorAll(selector)).filter(target => !isInsidePanel(target));
    } catch {
      return [];
    }
  }

  function resetDraftChangeOnPage(draft: LocalDraftEntry, change: LocalDraftChange) {
    const targetScope = isInstanceContentChange(change.prop) || change.prop.startsWith('annotation:') ? 'current' : scope;
    const isCurrentDraft = selectedRef.current ? getDraftTargetInfo(selectedRef.current, targetScope).key === draft.key : false;
    if (isCurrentDraft) clearPendingForProp(change.prop);
    if (change.prop.startsWith('annotation:')) {
      if (isCurrentDraft) setAnnotationText('');
      return;
    }
    if (change.prop.startsWith('library-')) return;
    if (change.prop === 'component-spec' || change.prop.startsWith('component-new-variant:')) return;
    if (previewHistoryRef.current.restore(draft.key, change.prop)) return;

    const targets = getDraftSelectorTargets(draft.selector);
    if (change.prop === 'component-text') {
      targets.forEach(target => { setEditableText(target, change.from === '空' ? '' : change.from); });
      return;
    }
    if (change.prop.startsWith('component-slot:')) {
      const slotKey = change.prop.slice('component-slot:'.length);
      targets.forEach(target => {
        const capability = getComponentCapability(getInspectorComponentMeta(target));
        const slot = capability?.textSlots?.find(item => item.key === slotKey);
        const slotEl = slot ? getComponentSlotElement(target, slot) : null;
        if (slotEl) setEditableText(slotEl, change.from === '空' ? '' : change.from);
      });
      return;
    }
    if (change.prop.startsWith('component-')) {
      if (isCurrentDraft) {
        const currentTargets = getComponentTargets();
        if (change.prop === 'component-variant') {
          setButtonVariantOnTargets(currentTargets, componentVariantVal, componentVariantClassVal);
          setCardVariantOnTargets(currentTargets, cardVariantVal, cardVariantClassVal);
        } else if (change.prop === 'component-size') {
          clearButtonSizeOnTargets(currentTargets);
          clearIconSizeOnTargets(currentTargets);
          clearBadgeSizeOnTargets(currentTargets);
        } else if (change.prop === 'component-color') {
          clearIconColorOnTargets(currentTargets);
        } else if (change.prop === 'component-status') {
          setBadgeStatusOnTargets(currentTargets, badgeStatusVal, badgeStatusClassVal);
        }
      }
      return;
    }

    targets.forEach(target => {
      const hEl = target as HTMLElement;
      hEl.style.removeProperty(change.prop);
      if (change.prop === 'height') {
        hEl.style.removeProperty('min-height');
        hEl.style.removeProperty('max-height');
      }
    });
    if (change.prop === 'gap' && isCurrentDraft && gapTargetRef.current) {
      gapTargetRef.current.style.removeProperty('gap');
    }
  }

  function handleDeleteLocalDraft(key: string) {
    const draft = localDraftsRef.current[key];
    if (draft) draft.changes.forEach(change => resetDraftChangeOnPage(draft, change));
    removeLocalDraftEntry(key);
    selectEl(selectedRef.current);
  }

  function handleResetLocalDraftChange(key: string, prop: string) {
    const draft = localDraftsRef.current[key];
    const change = draft?.changes.find(item => item.prop === prop);
    if (!draft || !change) return;
    resetDraftChangeOnPage(draft, change);
    setLocalDrafts(prev => {
      const current = prev[key];
      if (!current) return prev;
      const remaining = current.changes.filter(item => item.prop !== prop);
      const next = { ...prev };
      if (remaining.length === 0) {
        delete next[key];
      } else {
        next[key] = { ...current, changes: remaining, updatedAt: Date.now() };
      }
      return next;
    });
    selectEl(selectedRef.current);
  }

  function isPropPending(prop: string): boolean {
    if (prop === 'font-size') return !!pendingFontSize;
    if (prop === 'font-weight') return !!pendingFontWeight;
    if (prop === 'color') return !!pendingTextColor;
    if (prop === 'box-shadow') return !!pendingShadow;
    if (prop === 'padding') return !!pendingPadding;
    if (prop === 'margin') return !!pendingMargin;
    if (prop === 'gap') return !!pendingGap;
    if (prop === 'translate') return !!pendingTranslate;
    if (prop === 'width') return !!pendingWidth;
    if (prop === 'height' || prop === 'min-height' || prop === 'max-height') return !!pendingHeight;
    if (prop === 'justify-content') return !!pendingJustifyContent;
    if (prop === 'align-items') return !!pendingAlignItems;
    return false;
  }

  function refreshSectionComputedValues(section: InspectorSectionKey) {
    const el = selectedRef.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    if (section === 'text') {
      setFontSizeVal(cs.fontSize.trim());
      setFontWeightVal(cs.fontWeight.trim());
      setTextColorVal(normalizeColor(cs.color.trim()));
      setFontSizeCustomDraft(cs.fontSize.trim());
      return;
    }
    if (section === 'layout') {
      const nextTranslate = parseTranslate(cs.translate);
      setTranslateVal(nextTranslate);
      setPositionBaseVal(getPositionBase(el, nextTranslate));
      setWidthVal(cs.width.trim());
      setHeightVal(cs.height.trim());
      setWidthMode(inferSizeMode(el, 'width', cs.width.trim()));
      setHeightMode(inferSizeMode(el, 'height', cs.height.trim()));
      setJustifyVal(cs.justifyContent.trim() || 'normal');
      setAlignItemsVal(cs.alignItems.trim() || 'normal');
      return;
    }
    if (section === 'shadow') {
      const shadowComputed = cs.boxShadow.trim() || 'none';
      setShadowVal(shadowComputed === 'rgba(0, 0, 0, 0) 0px 0px 0px 0px' ? 'none' : shadowComputed);
      setShadowAuthoredVal(getAuthoredStyleValue(el, 'box-shadow'));
      return;
    }
    const normSpace = (v: string) => {
      const parts = v.trim().split(' ');
      return parts.every(p => p === parts[0]) ? parts[0] : v.trim();
    };
    setPaddingVal(normSpace(`${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`));
    setMarginVal(normSpace(`${cs.marginTop} ${cs.marginRight} ${cs.marginBottom} ${cs.marginLeft}`));
    const g = cs.gap.trim();
    setGapVal(g === 'normal' ? '0px' : g);
  }

  function handleResetSection(section: InspectorSectionKey) {
    const el = selectedRef.current;
    if (!el) return;
    const props = SECTION_RESET_PROPS[section];
    const currentKey = getDraftTargetInfo(el).key;
    const draft = localDraftsRef.current[currentKey];
    const draftChanges = draft?.changes.filter(change => props.includes(change.prop)) ?? [];
    draftChanges.forEach(change => resetDraftChangeOnPage(draft!, change));
    if (draftChanges.length > 0) {
      setLocalDrafts(prev => {
        const current = prev[currentKey];
        if (!current) return prev;
        const remaining = current.changes.filter(change => !props.includes(change.prop));
        const next = { ...prev };
        if (remaining.length === 0) {
          delete next[currentKey];
        } else {
          next[currentKey] = { ...current, changes: remaining, updatedAt: Date.now() };
        }
        return next;
      });
    }

    const targets = getScopeTargets(el, scope);
    props.forEach(prop => {
      if (isPropPending(prop)) {
        targets.forEach(target => {
          const hEl = target as HTMLElement;
          hEl.style.removeProperty(prop);
          if (prop === 'height') {
            hEl.style.removeProperty('min-height');
            hEl.style.removeProperty('max-height');
          }
        });
        if (prop === 'gap' && gapTargetRef.current) {
          gapTargetRef.current.style.removeProperty('gap');
        }
      }
      clearPendingForProp(prop);
    });

    if (section === 'text') {
      setTypographyCustomMode(false);
      setShowTypographyStyleDrop(false);
      setShowFontSizeDrop(false);
      setShowWeightDrop(false);
      setExpandedTextColor(false);
    } else if (section === 'layout') {
      setSizeDraft({});
    } else if (section === 'shadow') {
      setShadowCustomMode(false);
      setShowShadowDrop(false);
      setShowShadowColorDrop(false);
    } else {
      setSpaceCustomModes({ padding: false, margin: false, gap: false });
    }
    refreshSectionComputedValues(section);
  }

  function handleReset() {
    const el = selectedRef.current;
    if (!el) return;
    const keys = new Set([getDraftTargetInfo(el, 'current').key, getDraftTargetInfo(el, scope).key]);
    keys.forEach(key => {
      const draft = localDraftsRef.current[key];
      if (draft) draft.changes.forEach(change => resetDraftChangeOnPage(draft, change));
    });
    setLocalDrafts(prev => Object.fromEntries(Object.entries(prev).filter(([key]) => !keys.has(key))));
    selectEl(el);
    setAnnotationText('');
  }

  const componentMeta = getInspectorComponentMeta(selected);
  // 组件规范来自设计库同一份数据：面板显示的可改项就是生成与检查允许的范围。
  const selectionSpec = componentPreviews.find(preview => {
    if (!preview.selector || (!preview.props && !preview.slots)) return false;
    try { return Boolean(selected.closest(preview.selector)); } catch { return false; }
  });
  const componentCapability = getComponentCapability(componentMeta);
  const componentEditableSlots = componentCapability?.textSlots ?? [];
  const componentChildSlots = componentCapability?.childSlots ?? [];
  const visibleChildSlots = componentChildSlots
    .map(slot => ({ slot, value: componentChildSlotVals[slot.key] ?? '', element: getComponentSlotElement(selected, slot) }))
    .filter(item => item.element);
  const hasComponentAttrPending = pendingComponentText !== null
    || Object.keys(pendingComponentTextSlots).length > 0
    || !!pendingComponentVariant
    || !!pendingComponentSize
    || !!pendingIconColor
    || !!pendingBadgeStatus
    || !!pendingCardVariant;
  const componentDisplayName = getSelectionName(selected);
  const selectionPath = getSelectionPath(selected).slice(-5);
  const selectionParent = selectionPath[selectionPath.length - 2];
  const technicalName = componentMeta ? `${componentMeta.type} / ${getComponentDisplayName(componentMeta)}` : selected.tagName.toLowerCase();
  const isTextOnlyTarget = isTextOnlyTargetElement(selected);
  const isPageShellTarget = isPageShellTargetElement(selected);
  const isStructuralContainerTarget = !isPageShellTarget && isStructuralContainerTargetElement(selected);
  const isSimpleTextGroupTarget = isSimpleTextGroupTargetElement(selected);
  const hideTextStyleSection = isPageShellTarget || isStructuralContainerTarget || isSimpleTextGroupTarget;
  const canAlignChildren = isFlexGridDisplay(getComputedStyle(selected).display);
  const activeButtonVariant = pendingComponentVariant || componentVariantVal;
  const activeButtonSize = pendingComponentSize || componentSizeVal;
  const activeIconColor = pendingIconColor || iconColorVal;
  const activeBadgeStatus = pendingBadgeStatus || badgeStatusVal;
  const activeCardVariant = pendingCardVariant || cardVariantVal;
  const componentSizeOptions = getComponentSizeControlOptions(componentCapability);
  const componentElementInfos: ComponentElementInfo[] = componentMeta ? (() => {
    const items: ComponentElementInfo[] = [];
    const seen = new Set<Element>();
    const pushItem = (label: string, element: Element | null) => {
      if (!element || seen.has(element)) return;
      seen.add(element);
      items.push({
        key: `${label}:${getSelectorForScope(element, 'current')}`,
        label,
        text: (element.textContent ?? '').trim() || '空',
        style: getComponentElementStyleSummary(element),
        spacing: getComponentElementSpacingSummary(element),
      });
    };
    pushItem('整体', selected);
    componentEditableSlots.forEach(slot => pushItem(slot.label, getComponentSlotElement(selected, slot)));
    componentChildSlots.forEach(slot => pushItem(slot.label, getComponentSlotElement(selected, slot)));
    return items;
  })() : [];
  const showElementStyleSections = !componentCapability;
  const localDraftEntries = Object.values(localDrafts).sort((a, b) => b.updatedAt - a.updatedAt);
  const localDraftChangeCount = localDraftEntries.reduce((sum, entry) => sum + entry.changes.length, 0);
  const currentPendingChangeCount = getPendingChangeRecords().length;
  const currentDraftEntry = localDrafts[getDraftTargetInfo(selected).key];
  const hasSectionChanges = (section: InspectorSectionKey) => {
    const props = SECTION_RESET_PROPS[section];
    return props.some(isPropPending)
      || !!currentDraftEntry?.changes.some(change => props.includes(change.prop));
  };
  const renderSectionReset = (section: InspectorSectionKey, label: string) => (
    hasSectionChanges(section) ? (
      <button
        type="button"
        className="di-section-icon-action di-section-icon-action--reset"
        onClick={() => handleResetSection(section)}
        title={`重置${label}`}
        aria-label={`重置${label}`}
      >
        <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
    ) : null
  );
  const canCreateComponent = Boolean(selected) && !componentMeta;
  const panelTitle = componentCapability ? '组件属性' : '元素样式';
  const activePaddingValue = pendingPadding || paddingVal;
  const activeMarginValue = pendingMargin || marginVal;
  const activeGapValue = pendingGap || gapVal;
  const showElementGapControl = canControlElementGap(selected);
  const shouldUseCustomSpaceControls = (variant: SpaceVariant, value: string) => (
    spaceCustomModes[variant] || isEmptySpaceValue(variant, value)
  );

  useImperativeHandle(controllerRef, () => ({
    remove: (key, prop) => prop ? handleResetLocalDraftChange(key, prop) : handleDeleteLocalDraft(key),
    format: buildAiDraftBasketPrompt,
  }));

  if (!visible) return null;

  return (
    <>
      {addTokenModal && (
        <AddTokenModal
          value={addTokenModal.value}
          cssProp={addTokenModal.cssProp}
          elementClasses={getClasses(selected)}
          colorPalette={colorPalette}
          onClose={() => setAddTokenModal(null)}
          onConfirm={handleTokenConfirm}
        />
      )}

      <StyleHint target={selected}>
        <div
          ref={panelElRef}
          className={`di-panel${componentCreateOpen || libraryOpen ? ' di-panel--drawer-open' : ''}${libraryWorkbenchOpen ? ' di-panel--workbench-open' : ''}`}
          data-di-panel-role="primary"
          style={{ top: panelPos.top, left: panelPos.left, ...inspectorTypographyVars }}
        >
          {/* 顶部 */}
          <div className="di-head" onMouseDown={onDragStart}>
            <div className="di-head-left">
              <span className="di-title">{panelTitle}</span>
              <button
                type="button"
                className={`di-library-trigger${libraryOpen ? ' di-library-trigger--on' : ''}`}
                onClick={() => {
                  setLibraryOpen(v => !v);
                  setComponentCreateOpen(false);
                }}
                title="打开设计库"
                aria-label="打开设计库"
                aria-expanded={libraryOpen}
              >
                <LibraryIcon size={14} strokeWidth={2.2} aria-hidden="true" />
                设计库
              </button>
              <button
                type="button"
                className="di-head-icon-btn"
                title={selectionParent ? `返回父层：${getSelectionName(selectionParent)}（Alt+↑）` : '返回父层（Alt+↑）'}
                aria-label={selectionParent ? `返回父层：${getSelectionName(selectionParent)}` : '返回父层'}
                disabled={!selectionParent}
                onClick={() => { if (selectionParent) selectEl(selectionParent); }}
              >
                <ArrowUp size={15} strokeWidth={2} aria-hidden="true" />
              </button>
            </div>
            <div className="di-head-right">
              <button className="di-head-icon-btn" onClick={onClose} title="关闭面板" aria-label="关闭面板">
                <X size={15} strokeWidth={2.2} aria-hidden="true" />
              </button>
            </div>
          </div>

          <nav className="di-selection-path" aria-label="选区层级">
            {selectionPath.map((element, index) => {
              const name = getSelectionName(element);
              return (
                <span key={index}>
                  {index > 0 && <ChevronRight size={12} aria-hidden="true" />}
                  {element === selected
                    ? <strong aria-current="location" title={name}>{name}</strong>
                    : <button type="button" className="di-head-icon-btn" title={name} onClick={() => selectEl(element)}>{name}</button>}
                </span>
              );
            })}
          </nav>
          {!componentMeta && (
            <details className="di-selection-info">
              <summary>元素信息</summary><code>{technicalName}</code>
            </details>
          )}
          {selectionSpec && (
            <section className="di-selection-spec" aria-label="组件规范">
              <h3>组件规范 · {selectionSpec.label}</h3>
              <ul>
                {(selectionSpec.props || []).map(prop => (
                  <li key={`prop-${prop.name}`}><span>{prop.label || prop.name}</span><small>{prop.values.join(' / ')}</small></li>
                ))}
                {(selectionSpec.slots || []).map(slot => (
                  <li key={`slot-${slot.id}`} data-fixed={slot.tokens.length === 1 || undefined}
                    title={slot.tokens.length === 1 ? `规范固定为 ${slot.tokens.join('')}${slot.reason ? `：${slot.reason}` : ''}` : '可在规范列出的取值之间切换'}>
                    <span>{slot.tokens.length === 1 && <Lock size={12} aria-hidden="true" />}{slot.label}</span>
                    <small>{slot.tokens.length === 1 ? `固定 ${slot.tokens[0]}` : slot.tokens.join(' / ')}</small>
                  </li>
                ))}
              </ul>
              {!(selectionSpec.props || []).length && !(selectionSpec.slots || []).length && <p className="di-task-muted">这个组件还没在设计库补齐规范，页面上不能改它的属性。</p>}
            </section>
          )}

          <LibraryShell
            specRequest={libraryRequest}
            specComponentType={selectionSpec?.type}
            libraryOpen={libraryOpen}
            libraryWorkbenchOpen={libraryWorkbenchOpen}
            onLibraryOpenChange={setLibraryOpen}
            onLibraryWorkbenchOpenChange={setLibraryWorkbenchOpen}
            onCloseComponentCreate={() => setComponentCreateOpen(false)}
            tokens={tokens}
            tokenMap={tokenMap}
            componentMappings={componentMappings}
            componentPreviews={componentPreviews}
            fallbackTokenValue={pendingTextColor || textColorVal || Object.values(pendingColors)[0] || '#111827'}
            localDraftEntries={localDraftEntries}
            localDraftChangeCount={localDraftChangeCount}
            hasSharedDrafts={Boolean(sharedDrafts)}
            submitMsg={submitMsg}
            onSetSubmitMsg={setSubmitMsg}
            onRecordCrudChange={recordLibraryCrudChange}
            onSelectElement={selectEl}
            onSubmitToAi={handleSubmitToAi}
            onResetLocalDraftChange={handleResetLocalDraftChange}
            onDeleteLocalDraft={handleDeleteLocalDraft}
            getChangeLabel={getChangeLabel}
            formatStoredChangeRecordValue={formatStoredChangeRecordValue}
            copyTextToClipboard={copyTextToClipboard}
            onDebugAiPrompt={debugAiPrompt}
            renderSubmitLabel={renderSubmitLabel}
          />

          {componentCreateOpen && (
            <ComponentCreateDrawer
              selected={selected}
              localDrafts={localDrafts}
              submitLabel={sharedDrafts ? '整理修改' : '发送给AI'}
              onCommitSpec={handleCommitComponentSpec}
              onClose={() => setComponentCreateOpen(false)}
            />
          )}

          <div className="di-body">
            {/* 作用范围 */}
            <div className="di-section">
              <div className="di-section-title-row">
                <div className="di-section-title">作用范围</div>
                <button
                  type="button"
                  className={`di-help-icon${showScopeHelp ? ' di-help-icon--on' : ''}`}
                  aria-label="查看作用范围说明"
                  aria-expanded={showScopeHelp}
                  onClick={() => setShowScopeHelp(v => !v)}
                >
                  <CircleHelp size={14} strokeWidth={1.8} />
                </button>
              </div>
              {showScopeHelp && (
                <div className="di-help-popover">
                  相同元素 = 与当前选中对象属于同一组件或同一基础元素的一组对象；会忽略 selected、disabled、floating 等状态或变体差异。
                </div>
              )}
              <div className="di-scope-row">
                <button className={`di-scope-btn${scope === 'current' ? ' di-scope-btn--on' : ''}`} onClick={() => setScope('current')}>当前元素</button>
                <button className={`di-scope-btn${scope === 'component' ? ' di-scope-btn--on' : ''}`} onClick={() => setScope('component')}>
                  相同元素 {selected && <span className="di-scope-count">{getSameComponentEls(selected).length}</span>}
                </button>
              </div>
            </div>

            {componentMeta && (
              <ComponentSection
                selected={selected}
                componentDisplayName={componentDisplayName}
                technicalName={technicalName}
                componentCapability={componentCapability}
                componentInfoOpen={componentInfoOpen}
                onToggleComponentInfo={() => setComponentInfoOpen(open => !open)}
                componentElementInfos={componentElementInfos}
                componentEditableSlots={componentEditableSlots}
                componentTextSlotDrafts={componentTextSlotDrafts}
                onUpdateComponentTextSlot={updateComponentTextSlot}
                visibleChildSlots={visibleChildSlots}
                onUpdateBadgeStatusOnElement={updateBadgeStatusOnElement}
                onSelectElement={selectEl}
                componentTextDraft={componentTextDraft}
                onUpdateComponentText={updateComponentText}
                activeButtonVariant={activeButtonVariant}
                onUpdateComponentVariant={updateComponentVariant}
                activeCardVariant={activeCardVariant}
                onUpdateCardVariant={updateCardVariant}
                activeIconColor={activeIconColor}
                onUpdateIconColor={updateIconColor}
                activeBadgeStatus={activeBadgeStatus}
                onUpdateBadgeStatus={updateBadgeStatus}
                activeButtonSize={activeButtonSize}
                componentSizeOptions={componentSizeOptions}
                onUpdateComponentSize={updateComponentSize}
              />
            )}

            {componentCapability && (
              <LayoutSection
                collapsible
                open={componentLayoutOpen}
                onToggleOpen={() => setComponentLayoutOpen(open => !open)}
                positionAriaLabel="移动组件"
                renderReset={renderSectionReset('layout', '布局')}
                displayPosition={getDisplayPosition(pendingTranslate ?? translateVal)}
                onChangeTranslateAxis={setTranslateAxis}
                onStepTranslateAxis={stepTranslateAxis}
                widthVal={widthVal}
                heightVal={heightVal}
                pendingWidth={pendingWidth}
                pendingHeight={pendingHeight}
                widthMode={widthMode}
                heightMode={heightMode}
                pendingWidthMode={pendingWidthMode}
                pendingHeightMode={pendingHeightMode}
                sizeDraft={sizeDraft}
                onSizeDraftChange={setSizeDraft}
                onSetSize={setSize}
                onStepSize={stepSize}
              />
            )}

            {showElementStyleSections && (
              <>
                {!hideTextStyleSection && (
                  <TextSection
                    selected={selected}
                    renderReset={renderSectionReset('text', '文字')}
                    colorPalette={colorPalette}
                    tokenLabels={tokenLabels}
                    fontSizeOptions={fontSizeOptions}
                    fontWeightOptions={fontWeightOptions}
                    typographyTokens={typographyTokens}
                    typographyStyles={typographyStyles}
                    fontSizeVal={fontSizeVal}
                    pendingFontSize={pendingFontSize}
                    fontWeightVal={fontWeightVal}
                    pendingFontWeight={pendingFontWeight}
                    textColorVal={textColorVal}
                    pendingTextColor={pendingTextColor}
                    textContent={textContent}
                    typographyCustomMode={typographyCustomMode}
                    showTypographyStyleDrop={showTypographyStyleDrop}
                    showFontSizeDrop={showFontSizeDrop}
                    showWeightDrop={showWeightDrop}
                    expandedTextColor={expandedTextColor}
                    fontSizeCustomDraft={fontSizeCustomDraft}
                    dropPos={dropPos}
                    getColorDisplayLabel={(val, context) => getDisplayLabel(val, tokenMap, colorPalette, tokenLabels, context)}
                    onDropPosChange={setDropPos}
                    onTypographyCustomModeChange={setTypographyCustomMode}
                    onShowTypographyStyleDropChange={setShowTypographyStyleDrop}
                    onShowFontSizeDropChange={setShowFontSizeDrop}
                    onShowWeightDropChange={setShowWeightDrop}
                    onExpandedTextColorChange={setExpandedTextColor}
                    onFontSizeCustomDraftChange={setFontSizeCustomDraft}
                    onPendingFontSizeChange={setPendingFontSize}
                    onPendingFontWeightChange={setPendingFontWeight}
                    onPendingTextColorChange={setPendingTextColor}
                    onApplyTypographyStyle={applyTypographyStyle}
                    onLiveApply={liveApply}
                    onAddToken={handleAddToken}
                    onBeforeOpenFontSizeDrop={() => {
                      setShowStyleDrop(false);
                      setExpandedBorderColor(false);
                      setShowShadowDrop(false);
                      setCustomRadius('');
                      setSizeDraft({});
                    }}
                    onEditTextContent={value => {
                      const el = selectedRef.current;
                      if (!el) return;
                      getScopeTargets(el, scope).forEach(t => { setEditableText(t, value); });
                    }}
                  />
                )}

                {!isTextOnlyTarget && (
                  <AppearanceSection
                    selected={selected}
                    colorPalette={colorPalette}
                    tokenLabels={tokenLabels}
                    radiusPresets={radiusPresets}
                    borderWidthSteps={borderWidthSteps}
                    containerStyles={containerStyles}
                    colors={colors}
                    pendingColors={pendingColors}
                    borderWidthVal={borderWidthVal}
                    pendingBorderWidth={pendingBorderWidth}
                    borderStyleVal={borderStyleVal}
                    pendingBorderStyle={pendingBorderStyle}
                    borderColorVal={borderColorVal}
                    pendingBorderColor={pendingBorderColor}
                    radiusVal={radiusVal}
                    pendingRadius={pendingRadius}
                    customRadius={customRadius}
                    containerCustomMode={containerCustomMode}
                    showContainerStyleDrop={showContainerStyleDrop}
                    expandedColor={expandedColor}
                    expandedBorderColor={expandedBorderColor}
                    showBorderWidthDrop={showBorderWidthDrop}
                    showStyleDrop={showStyleDrop}
                    showRadiusDrop={showRadiusDrop}
                    dropPos={dropPos}
                    getColorDisplayLabel={(val, context) => getDisplayLabel(val, tokenMap, colorPalette, tokenLabels, context)}
                    onDropPosChange={setDropPos}
                    onContainerCustomModeChange={setContainerCustomMode}
                    onShowContainerStyleDropChange={setShowContainerStyleDrop}
                    onExpandedColorChange={setExpandedColor}
                    onExpandedBorderColorChange={setExpandedBorderColor}
                    onShowBorderWidthDropChange={setShowBorderWidthDrop}
                    onShowStyleDropChange={setShowStyleDrop}
                    onShowRadiusDropChange={setShowRadiusDrop}
                    onPendingColorsChange={setPendingColors}
                    onPendingBorderColorChange={setPendingBorderColor}
                    onPendingBorderWidthChange={setPendingBorderWidth}
                    onPendingBorderStyleChange={setPendingBorderStyle}
                    onPendingRadiusChange={setPendingRadius}
                    onCustomRadiusChange={setCustomRadius}
                    onApplyContainerStyle={applyContainerStyle}
                    onLiveApply={liveApply}
                    onAddToken={handleAddToken}
                  />
                )}

                {showElementStyleSections && (
                  <LayoutSection
                    positionAriaLabel="移动元素"
                    renderReset={renderSectionReset('layout', '布局')}
                    displayPosition={getDisplayPosition(pendingTranslate ?? translateVal)}
                    onChangeTranslateAxis={setTranslateAxis}
                    onStepTranslateAxis={stepTranslateAxis}
                    widthVal={widthVal}
                    heightVal={heightVal}
                    pendingWidth={pendingWidth}
                    pendingHeight={pendingHeight}
                    widthMode={widthMode}
                    heightMode={heightMode}
                    pendingWidthMode={pendingWidthMode}
                    pendingHeightMode={pendingHeightMode}
                    sizeDraft={sizeDraft}
                    onSizeDraftChange={setSizeDraft}
                    onSetSize={setSize}
                    onStepSize={stepSize}
                    canAlignChildren={canAlignChildren}
                    justifyVal={justifyVal}
                    alignItemsVal={alignItemsVal}
                    pendingJustifyContent={pendingJustifyContent}
                    pendingAlignItems={pendingAlignItems}
                    onSetAlignment={setAlignment}
                  />
                )}

                <ShadowSection
                  renderReset={renderSectionReset('shadow', '阴影')}
                  hasShadowChanges={hasSectionChanges('shadow')}
                  colorPalette={colorPalette}
                  shadowTokens={shadowTokens}
                  shadowOptions={shadowOptions}
                  shadowVal={shadowVal}
                  shadowAuthoredVal={shadowAuthoredVal}
                  pendingShadow={pendingShadow}
                  shadowCustomMode={shadowCustomMode}
                  showShadowDrop={showShadowDrop}
                  showShadowColorDrop={showShadowColorDrop}
                  dropPos={dropPos}
                  getColorDisplayLabel={val => getDisplayLabel(val, tokenMap, colorPalette, tokenLabels)}
                  onDropPosChange={setDropPos}
                  onPendingShadowChange={setPendingShadow}
                  onShadowCustomModeChange={setShadowCustomMode}
                  onShowShadowDropChange={setShowShadowDrop}
                  onShowShadowColorDropChange={setShowShadowColorDrop}
                  onLiveApply={liveApply}
                  onSetCustomShadowPart={setCustomShadowPart}
                  onStepCustomShadowPart={stepCustomShadowPart}
                />

                <SpaceSection
                  renderReset={renderSectionReset('space', '间距')}
                  spaceSteps={spaceSteps}
                  activePaddingValue={activePaddingValue}
                  activeMarginValue={activeMarginValue}
                  activeGapValue={activeGapValue}
                  showElementGapControl={showElementGapControl}
                  shouldUseCustomSpaceControls={shouldUseCustomSpaceControls}
                  onCustomChange={(variant, v) => setSpaceCustomModes(prev => ({ ...prev, [variant]: v }))}
                  onChangeSpace={(variant, v) => {
                    if (variant === 'padding') setPendingPadding(v);
                    else if (variant === 'margin') setPendingMargin(v);
                    else setPendingGap(v);
                    liveApply(variant, v);
                  }}
                />
              </>
            )}

            {!sharedDrafts && (
              <AnnotationAndDraftsSection
                annotationOpen={annotationOpen}
                onToggleAnnotation={() => setAnnotationOpen(open => !open)}
                annotationText={annotationText}
                onAnnotationTextChange={nextText => {
                  setAnnotationText(nextText);
                  updateAnnotationDraft(nextText);
                }}
                localDraftEntries={localDraftEntries}
                localDraftChangeCount={localDraftChangeCount}
                styleIntentSummary={styleIntentSummary}
                onDeleteLocalDraft={handleDeleteLocalDraft}
                onResetLocalDraftChange={handleResetLocalDraftChange}
                onDeleteStyleIntent={handleDeleteStyleIntent}
                getChangeLabel={getChangeLabel}
                formatStoredChangeRecordValue={formatStoredChangeRecordValue}
              />
            )}
          </div>

          {/* 底部操作 */}
          {(() => {
            const hasPending = localDraftChangeCount > 0 || currentPendingChangeCount > 0 || !!note;
            return (
              <div className={`di-foot${canCreateComponent ? ' di-foot--with-maker' : ' di-foot--without-maker'}`}>
                <div className="di-foot-secondary-actions">
                  <button className="di-btn-cancel" onClick={handleReset}>重置</button>
                  {!componentMeta && (
                    <button
                      className="di-btn-cancel"
                      onClick={() => {
                        const el = selectedRef.current;
                        if (!el) return;
                        const effectiveColors = { ...colors, ...pendingColors };
                        const pending: [string, string][] = [
                          ...Object.entries(effectiveColors).filter(([, v]) => v && v !== 'transparent'),
                          [(pendingTextColor || textColorVal) ? 'color' : '', pendingTextColor || textColorVal],
                          [(pendingRadius || radiusVal) ? 'border-radius' : '', pendingRadius || radiusVal],
                          [(pendingShadow || (shadowVal !== 'none' ? shadowVal : '')) ? 'box-shadow' : '', pendingShadow || (shadowVal !== 'none' ? shadowVal : '')],
                          [(pendingBorderColor || borderColorVal) ? 'border-color' : '', pendingBorderColor || borderColorVal],
                          [(pendingBorderWidth || (borderWidthVal !== '0px' ? borderWidthVal : '')) ? 'border-width' : '', pendingBorderWidth || borderWidthVal],
                          [(pendingBorderStyle || (borderStyleVal !== 'none' ? borderStyleVal : '')) ? 'border-style' : '', pendingBorderStyle || borderStyleVal],
                          [(pendingFontSize || fontSizeVal) ? 'font-size' : '', pendingFontSize || fontSizeVal],
                          [(pendingFontWeight || fontWeightVal) ? 'font-weight' : '', pendingFontWeight || fontWeightVal],
                          [(pendingPadding || (paddingVal !== '0px' ? paddingVal : '')) ? 'padding' : '', pendingPadding || paddingVal],
                          [(pendingMargin || (marginVal !== '0px' ? marginVal : '')) ? 'margin' : '', pendingMargin || marginVal],
                          [(pendingGap || (gapVal !== '0px' ? gapVal : '')) ? 'gap' : '', pendingGap || gapVal],
                          [(pendingWidth || widthVal) ? 'width' : '', pendingWidth || widthVal],
                          [(pendingHeight || heightVal) ? 'height' : '', pendingHeight || heightVal],
                          [pendingJustifyContent ? 'justify-content' : '', pendingJustifyContent],
                          [pendingAlignItems ? 'align-items' : '', pendingAlignItems],
                        ].filter(([k, v]) => k && v) as [string, string][];
                        const selector = getSelectorForScope(el, scope);
                        const css = pending.length > 0
                          ? `${selector} {\n${pending.map(([p, v]) => `  ${p}: ${v};`).join('\n')}\n}`
                          : `/* ${selector} — 暂无改动 */`;
                        const ta = document.createElement('textarea');
                        ta.value = css;
                        ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
                        document.body.appendChild(ta);
                        ta.select();
                        document.execCommand('copy');
                        document.body.removeChild(ta);
                        _copiedStyles = pending.map(([p, v]) => ({ prop: p, val: v }));
                        setHasCopied(true);
                        setCopyMsg('已复制 ✓');
                        setTimeout(() => setCopyMsg(''), 1500);
                      }}
                    >
                      {copyMsg || '复制样式'}
                    </button>
                  )}
                  {canCreateComponent && (
                    <button
                      className="di-btn-cancel di-btn-maker"
                      onClick={openComponentCreateDrawer}
                      title="把当前普通元素沉淀为新组件规范"
                    >
                      创建组件
                    </button>
                  )}
                </div>
                {!sharedDrafts && (
                  <button
                    className="di-btn-save"
                    onClick={handleSubmitToAi}
                    disabled={!hasPending}
                    title="复制一段可直接发给 AI 的任务文本"
                  >
                    {sharedDrafts ? '整理修改' : renderSubmitLabel(submitMsg)}
                  </button>
                )}
              </div>
            );
          })()}
          {hasCopied && !componentMeta && (
            <div className="di-paste-bar">
              <button
                className="di-btn-paste"
                onClick={() => {
                  _copiedStyles.forEach(({ prop, val }) => {
                    if (prop === 'background-color' || prop === 'background') setPendingColors(prev => ({ ...prev, [prop]: val }));
                    else if (prop === 'color') setPendingTextColor(val);
                    else if (prop === 'border-radius') setPendingRadius(val);
                    else if (prop === 'box-shadow') setPendingShadow(val);
                    else if (prop === 'border-color') setPendingBorderColor(val);
                    else if (prop === 'border-width') setPendingBorderWidth(val);
                    else if (prop === 'border-style') setPendingBorderStyle(val);
                    else if (prop === 'font-size') setPendingFontSize(val);
                    else if (prop === 'font-weight') setPendingFontWeight(val);
                    else if (prop === 'padding') setPendingPadding(val);
                    else if (prop === 'margin') setPendingMargin(val);
                    else if (prop === 'gap') setPendingGap(val);
                    else if (prop === 'width') setPendingWidth(val);
                    else if (prop === 'height') setPendingHeight(val);
                    else if (prop === 'justify-content') setPendingJustifyContent(val);
                    else if (prop === 'align-items') setPendingAlignItems(val);
                  });
                  applyToDOM(_copiedStyles);
                }}
              >
                粘贴样式（{_copiedStyles.length} 个属性）
              </button>
            </div>
          )}
        </div>
      </StyleHint>
    </>
  );
}
