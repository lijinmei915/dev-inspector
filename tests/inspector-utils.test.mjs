import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScriptBundle } from './helpers/load-typescript.mjs';

const styleValues = await loadTypeScriptBundle('../../packages/dev-inspector/src/style-values.ts');
const componentMutations = await loadTypeScriptBundle('../../packages/dev-inspector/src/component-mutations.ts');
const domTarget = await loadTypeScriptBundle('../../packages/dev-inspector/src/dom-target.ts');

function createMockElement({
  tagName = 'DIV',
  classes = [],
  attrs = {},
  children = [],
  childNodes = [],
  parentElement = null,
  computedStyle = {},
  textContent = '',
} = {}) {
  const classSet = new Set(classes);
  const styleMap = new Map();
  const el = {
    tagName: tagName.toUpperCase(),
    parentElement,
    children,
    childNodes,
    textContent,
    classList: {
      [Symbol.iterator]: () => classSet.values(),
      add: name => classSet.add(name),
      remove: name => classSet.delete(name),
      contains: name => classSet.has(name),
    },
    style: {
      setProperty: (prop, value) => styleMap.set(prop, value),
      getPropertyValue: prop => styleMap.get(prop) ?? '',
      removeProperty: prop => styleMap.delete(prop),
    },
    getAttribute: name => attrs[name] ?? null,
    closest: () => null,
    matches: selector => selector.split(',').some(part => part.trim().toLowerCase() === tagName.toLowerCase()),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 120, height: 32 }),
    __computedStyle: computedStyle,
  };
  children.forEach(child => { child.parentElement = el; });
  return el;
}

function withComputedStyle(fn) {
  const prev = globalThis.getComputedStyle;
  globalThis.getComputedStyle = el => ({
    height: '42px',
    width: '20px',
    color: 'rgb(51, 65, 85)',
    display: 'block',
    visibility: 'visible',
    getPropertyValue: prop => el.__computedStyle?.[prop] ?? '',
    ...(el.__computedStyle ?? {}),
  });
  try {
    return fn();
  } finally {
    if (prev === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = prev;
  }
}

// ─── style-values.ts ──────────────────────────────────────────

test('color helpers format rgb/rgba, transparency and luminance consistently', () => {
  assert.equal(styleValues.rgbToHex('rgb(15, 23, 42)'), '#0f172a');
  assert.equal(styleValues.rgbToHex('#ffffff'), '#ffffff');
  assert.equal(styleValues.isTransparentColor('transparent'), true);
  assert.equal(styleValues.isTransparentColor('rgba(0, 0, 0, 0)'), true);
  assert.equal(styleValues.isTransparentColor('#ffffff'), false);
  assert.equal(styleValues.formatColorDisplay('transparent'), '透明');
  assert.equal(styleValues.formatColorDisplay('rgba(15, 23, 42, 0.5)'), '#0f172a / 50%');
  assert.equal(styleValues.formatColorDisplay('rgba(15, 23, 42, 1)'), '#0f172a');
  assert.equal(styleValues.isColorDark('#0f172a'), true);
  assert.equal(styleValues.isColorDark('#f8fafc'), false);
  assert.equal(styleValues.isColorDark('transparent'), false);
});

test('typography and container style matchers normalize colors and whitespace', () => {
  const typographyTokens = [
    { key: 'title', label: '标题', fontSize: '20px', fontWeight: '600', color: '#0f172a' },
  ];
  const typographyStyles = [
    { key: 'title', label: '标题', value: '20px', fontWeight: '600', color: '#0f172a' },
  ];
  const matchedTypo = styleValues.getTypographyStyle(' 20px ', ' 600 ', 'rgb(15, 23, 42)', typographyStyles, typographyTokens);
  assert.equal(matchedTypo?.key, 'title');
  assert.equal(styleValues.getTypographyStyle('14px', '400', '#000', typographyStyles, typographyTokens), null);

  const containerStyles = [
    {
      key: 'card',
      label: '卡片',
      backgroundColor: '#ffffff',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderColor: '#e2e8f0',
      borderRadius: '12px',
    },
  ];
  const matchedContainer = styleValues.getContainerStyle('rgb(255, 255, 255)', ' 1px ', ' solid ', '#E2E8F0', ' 12px ', containerStyles);
  assert.equal(matchedContainer?.key, 'card');
});

test('shadow helpers parse, build and match shadow tokens cleanly', () => {
  assert.equal(styleValues.normalizeShadowLengthInput('12'), '12px');
  assert.equal(styleValues.normalizeShadowLengthInput(''), '0px');
  const parts = styleValues.parseShadowParts('0px 8px 24px 2px rgba(15, 23, 42, 0.12)');
  assert.deepEqual(parts, {
    x: '0px',
    y: '8px',
    blur: '24px',
    spread: '2px',
    color: 'rgba(15, 23, 42, 0.12)',
  });
  assert.equal(styleValues.buildShadowValue(parts), '0px 8px 24px 2px rgba(15, 23, 42, 0.12)');

  const shadowTokens = [
    { cssVar: '--shadow-card', label: '卡片阴影', value: '0px 8px 24px 0px rgba(15, 23, 42, 0.08)', usage: '卡片' },
  ];
  assert.deepEqual(styleValues.getShadowDisplay('0px 8px 24px 0px rgba(15, 23, 42, 0.08)', 'var(--shadow-card)', shadowTokens), {
    label: '卡片阴影',
    sub: '--shadow-card',
    isHardcoded: false,
  });
  assert.equal(styleValues.getShadowChangeDisplay('none', '', shadowTokens), '无');
  assert.equal(styleValues.getShadowChangeDisplay('0px 4px 12px 0px #000', '', shadowTokens), '自定义（0 4 12 0 #000）');
});

test('size, translate and four-side spacing helpers preserve units and step matches', () => {
  assert.deepEqual(styleValues.parseTranslate('12px -8px'), { x: 12, y: -8 });
  assert.deepEqual(styleValues.parseTranslate('none'), { x: 0, y: 0 });
  assert.equal(styleValues.formatTranslate({ x: 12.4, y: -7.6 }), '12px -8px');
  assert.equal(styleValues.formatPositionRecord({ x: 100.2, y: 40.8 }), 'X 100px / Y 41px');
  assert.equal(styleValues.normalizeCssSize('120'), '120px');
  assert.equal(styleValues.normalizeCssSize('120px48'), '48px');
  assert.equal(styleValues.formatSizeDisplay('12.34px'), '12.3px');
  assert.equal(styleValues.formatLengthControlValue('16.0px'), '16');

  const spaceSteps = [
    { label: '无', size: '0', val: '0px' },
    { label: 'SM', size: '8', val: '8px' },
    { label: 'MD', size: '16', val: '16px' },
  ];
  assert.equal(styleValues.normalizeSpacingInput('md', spaceSteps), '16px');
  assert.equal(styleValues.normalizeSpacingInput('24', spaceSteps), '24px');
  assert.deepEqual(styleValues.parseFourSides('8px 16px'), { top: '8px', right: '16px', bottom: '8px', left: '16px' });
  assert.equal(styleValues.joinFourSides({ top: '8px', right: '8px', bottom: '8px', left: '8px' }), '8px');
  assert.equal(styleValues.joinFourSides({ top: '8px', right: '16px', bottom: '8px', left: '16px' }), '8px 16px');
  assert.equal(styleValues.getSpaceStepMatch('padding', '16px', spaceSteps)?.label, 'MD');
  assert.equal(styleValues.getSpaceStepMatch('padding', '8px 16px', spaceSteps), null);
  assert.equal(styleValues.isEmptySpaceValue('padding', '0px 0px'), true);
  assert.equal(styleValues.getSpaceSummary('padding', '8px 0px 12px 0px'), '上8 / 下12');
  assert.equal(styleValues.getSpaceRecordSummary('gap', '16px'), 'gap 16px');
});

// ─── component-mutations.ts ───────────────────────────────────

test('button variant and size mutators update classes/styles and restore originals', () => {
  assert.equal(componentMutations.normalizeButtonVariant('primary'), 'primary');
  assert.equal(componentMutations.normalizeButtonVariant('unknown'), 'secondary');

  const btn = createMockElement({ tagName: 'BUTTON', classes: ['btn', 'primary-btn'] });
  assert.equal(componentMutations.getButtonVariantClass(btn), 'primary-btn');
  componentMutations.setButtonVariantOnTargets([btn], 'ghost');
  assert.equal(btn.classList.contains('primary-btn'), false);
  assert.equal(btn.classList.contains('ghost-button'), true);
  componentMutations.setButtonVariantOnTargets([btn], 'primary', 'primary-btn');
  assert.equal(btn.classList.contains('primary-btn'), true);
  assert.equal(btn.classList.contains('ghost-button'), false);

  componentMutations.setButtonSizeOnTargets([btn], 'l');
  assert.equal(btn.style.getPropertyValue('min-height'), '48px');
  assert.equal(btn.style.getPropertyValue('font-size'), '15px');
  componentMutations.clearButtonSizeOnTargets([btn]);
  assert.equal(btn.style.getPropertyValue('min-height'), '');

  withComputedStyle(() => {
    assert.equal(componentMutations.inferButtonSize(createMockElement({ computedStyle: { height: '34px' } })), 's');
    assert.equal(componentMutations.inferButtonSize(createMockElement({ computedStyle: { height: '42px' } })), 'm');
    assert.equal(componentMutations.inferButtonSize(createMockElement({ computedStyle: { height: '50px' } })), 'l');
  });
});

test('icon, badge and card mutators infer states and apply/clear styles cleanly', () => {
  withComputedStyle(() => {
    assert.equal(componentMutations.inferIconSize(createMockElement({ computedStyle: { width: '16px' } })), 's');
    assert.equal(componentMutations.inferIconColor(createMockElement({ computedStyle: { color: '#6d5dfc' } })), 'brand');
    assert.equal(componentMutations.inferBadgeSize(createMockElement({ computedStyle: { height: '28px' } })), 'l');
  });

  const icon = createMockElement({ tagName: 'SVG' });
  componentMutations.setIconSizeOnTargets([icon], 'l');
  componentMutations.setIconColorOnTargets([icon], 'danger');
  assert.equal(icon.style.getPropertyValue('width'), '24px');
  assert.match(icon.style.getPropertyValue('color'), /--color-danger/);
  componentMutations.clearIconSizeOnTargets([icon]);
  componentMutations.clearIconColorOnTargets([icon]);
  assert.equal(icon.style.getPropertyValue('width'), '');
  assert.equal(icon.style.getPropertyValue('color'), '');

  const badge = createMockElement({ tagName: 'SPAN', classes: ['status-badge', 'status-badge--progress'] });
  assert.equal(componentMutations.getBadgeStatusClass(badge), 'status-badge--progress');
  componentMutations.setBadgeStatusOnTargets([badge], 'success');
  assert.equal(badge.classList.contains('status-badge--done'), true);
  assert.equal(badge.classList.contains('status-badge--progress'), false);

  const card = createMockElement({ tagName: 'ARTICLE', classes: ['task-card'] });
  assert.equal(componentMutations.getCardDisplayLabel('floating'), '浮起');
  assert.equal(componentMutations.getCardBaseClass(card), 'task-card');
  componentMutations.setCardVariantOnTargets([card], 'compact');
  assert.equal(card.classList.contains('task-card--compact'), true);
  assert.equal(componentMutations.getCardVariantClass(card), 'task-card--compact');
  componentMutations.setCardVariantOnTargets([card], 'default', '');
  assert.equal(card.classList.contains('task-card--compact'), false);

  assert.equal(componentMutations.getComponentSizeControlOptions({ sizeKind: 'icon' })[0].title, 'S · 16px');
  assert.equal(componentMutations.getComponentSizeControlOptions({ sizeKind: 'badge' })[0].title, 'S · 20px');
  assert.equal(componentMutations.getComponentSizeControlOptions(null)[1].title, 'M · 42px');
});

// ─── dom-target.ts ────────────────────────────────────────────

test('dom-target classifies text-only, text-group and structural container elements', () => {
  withComputedStyle(() => {
    const heading = createMockElement({ tagName: 'H2', classes: ['section-title'] });
    const desc = createMockElement({ tagName: 'P', classes: ['section-desc'] });
    const textGroup = createMockElement({ tagName: 'DIV', classes: ['header-group'], children: [heading, desc] });
    const button = createMockElement({ tagName: 'BUTTON', classes: ['primary-btn'] });
    const structural = createMockElement({ tagName: 'SECTION', classes: ['hero-section'], children: [heading, button] });

    assert.equal(domTarget.isTextOnlyTargetElement(heading), true);
    assert.equal(domTarget.isSimpleTextGroupTargetElement(textGroup), true);
    assert.equal(domTarget.isStructuralContainerTargetElement(textGroup), false);
    assert.equal(domTarget.isStructuralContainerTargetElement(structural), true);
  });
});

test('dom-target resolves display names and contextual scope selectors', () => {
  const named = createMockElement({ tagName: 'DIV', attrs: { 'data-di-name': '客户筛选区' } });
  const semantic = createMockElement({ tagName: 'DIV', classes: ['di-selected', 'customer-toolbar'] });
  const fallbackTag = createMockElement({ tagName: 'H1' });

  assert.equal(domTarget.getElementDisplayName(named, null), '客户筛选区');
  assert.equal(domTarget.getElementDisplayName(semantic, null), 'customer-toolbar');
  assert.equal(domTarget.getElementDisplayName(fallbackTag, null), '页面标题');
  assert.equal(domTarget.getTargetDisplayLabel(fallbackTag, { type: 'Button', name: 'primary-btn', layer: 'Component', variant: 'primary', state: 'default' }), 'Button / button');

  assert.equal(domTarget.classSelector(['card', 'group/item']), '.card.group\\/item');

  const p1 = createMockElement({ tagName: 'P' });
  const p2 = createMockElement({ tagName: 'P' });
  const wrapper = createMockElement({ tagName: 'DIV', classes: ['summary-box'], children: [p1, p2] });
  assert.equal(domTarget.getStructuralStep(p2), 'p:nth-of-type(2)');
  assert.equal(domTarget.getSelectorForScope(p2, 'component'), '.summary-box > p:nth-of-type(2)');
  assert.equal(domTarget.getSelectorForScope(wrapper, 'component'), '.summary-box');

  const prevNode = globalThis.Node;
  globalThis.Node = { TEXT_NODE: 3 };
  try {
    const withText = createMockElement({ tagName: 'SPAN', textContent: '保存', childNodes: [{ nodeType: 3, textContent: '保存' }] });
    const withoutDirectText = createMockElement({ tagName: 'DIV', textContent: '嵌套文案', childNodes: [{ nodeType: 1, textContent: '嵌套文案' }] });
    assert.equal(domTarget.getTextContent(withText), '保存');
    assert.equal(domTarget.getTextContent(withoutDirectText), null);
  } finally {
    if (prevNode === undefined) delete globalThis.Node;
    else globalThis.Node = prevNode;
  }
});
