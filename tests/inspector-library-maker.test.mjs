import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScriptBundle } from './helpers/load-typescript.mjs';

const libraryHelpers = await loadTypeScriptBundle('../../packages/dev-inspector/src/library/library-helpers.ts');
const makerInfer = await loadTypeScriptBundle('../../packages/dev-inspector/src/plugins/component-maker-infer.ts');

function createMockElement({
  tagName = 'DIV',
  classes = [],
  attrs = {},
  children = [],
  childNodes = [],
  parentElement = null,
  computedStyle = {},
  textContent = '',
  insidePanel = false,
  queryMap = {},
} = {}) {
  const classSet = new Set(classes);
  const el = {
    tagName: tagName.toUpperCase(),
    parentElement,
    children,
    childNodes,
    textContent,
    classList: {
      [Symbol.iterator]: () => classSet.values(),
      contains: name => classSet.has(name),
    },
    getAttribute: name => attrs[name] ?? null,
    closest: selector => (insidePanel && selector.includes('.di-panel') ? el : null),
    querySelector: selector => {
      for (const [key, target] of Object.entries(queryMap)) {
        if (selector.includes(key)) return target;
      }
      return null;
    },
    __computedStyle: computedStyle,
  };
  children.forEach(child => { child.parentElement = el; });
  return el;
}

function withMockDom(elements, fn) {
  const prevDoc = globalThis.document;
  const prevGetComputedStyle = globalThis.getComputedStyle;
  const prevNode = globalThis.Node;
  globalThis.Node = { TEXT_NODE: 3 };
  globalThis.document = {
    body: { tagName: 'BODY' },
    querySelectorAll: () => elements,
  };
  globalThis.getComputedStyle = el => ({
    getPropertyValue: prop => el.__computedStyle?.[prop] ?? '',
    ...(el.__computedStyle ?? {}),
  });
  try {
    return fn();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
    if (prevGetComputedStyle === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = prevGetComputedStyle;
    if (prevNode === undefined) delete globalThis.Node;
    else globalThis.Node = prevNode;
  }
}

// ─── library-helpers.ts ───────────────────────────────────────

test('library-helpers classifies component categories and labels consistently', () => {
  assert.equal(libraryHelpers.getLibraryComponentCategory('Button'), 'action');
  assert.equal(libraryHelpers.getLibraryComponentCategory('StatusBadge'), 'feedback');
  assert.equal(libraryHelpers.getLibraryComponentCategory('TaskCard'), 'display');
  assert.equal(libraryHelpers.getLibraryComponentCategory('FormInput'), 'form');
  assert.equal(libraryHelpers.getLibraryComponentCategory('Icon'), 'icon');
  assert.equal(libraryHelpers.getLibraryComponentCategory('LayoutPanel'), 'container');
  assert.equal(libraryHelpers.getLibraryComponentCategory('CustomWidget'), 'custom');

  assert.equal(libraryHelpers.getLibraryComponentCategoryLabel('action'), '操作');
  assert.equal(libraryHelpers.getLibraryComponentCategoryLabel('feedback'), '反馈');
  assert.equal(libraryHelpers.getLibraryComponentCategoryLabel('custom'), '自定义');
  assert.equal(libraryHelpers.getLibraryComponentVariantKey('component:Button', 'primary'), 'component:Button::primary');
});

test('library-helpers derives variant purpose, capabilities and tokenRefs with override priority', () => {
  const buttonComponent = {
    id: 'component:Button',
    category: 'action',
    categoryLabel: '操作',
    type: 'Button',
    label: '按钮',
    summary: '按钮操作',
    selector: '.button',
    status: '已接入',
  };

  const primaryBtn = { id: 'primary', label: '主按钮', propsLabel: 'variant=primary size=l', render: () => null };
  assert.equal(libraryHelpers.getLibraryComponentVariantPurpose(buttonComponent, primaryBtn), '主行动、关键提交、确认操作');
  const caps = libraryHelpers.getLibraryComponentVariantCapabilities(buttonComponent, primaryBtn);
  assert.ok(caps.includes('变体') && caps.includes('尺寸') && caps.includes('文案') && caps.includes('点击'));
  const refs = libraryHelpers.getLibraryComponentVariantTokenRefs(buttonComponent, primaryBtn);
  assert.deepEqual(refs, ['--radius-control', '--font-size-m', '--font-size-l', '--color-brand-primary']);

  const overridden = {
    id: 'custom',
    label: '自定义',
    usage: '仅用于危险确认',
    capabilities: ['二次确认'],
    tokenRefs: ['--color-danger'],
    render: () => null,
  };
  assert.equal(libraryHelpers.getLibraryComponentVariantPurpose(buttonComponent, overridden), '仅用于危险确认');
  assert.deepEqual(libraryHelpers.getLibraryComponentVariantCapabilities(buttonComponent, overridden), ['二次确认']);
  assert.deepEqual(libraryHelpers.getLibraryComponentVariantTokenRefs(buttonComponent, overridden), ['--color-danger']);
});

test('library-helpers counts token usage safely and skips panel or compound presets', () => {
  const hostMatch = createMockElement({ computedStyle: { 'border-radius': '12px' } });
  const hostMiss = createMockElement({ computedStyle: { 'border-radius': '4px' } });
  const panelMatch = createMockElement({ computedStyle: { 'border-radius': '12px' }, insidePanel: true });

  // Color/background rely on bindingTargets directly
  assert.equal(libraryHelpers.countLibraryTokenUsage({
    id: 'color:--brand',
    category: 'color',
    categoryLabel: '颜色',
    name: '--brand',
    value: '#6d5dfc',
    usage: '品牌色',
    status: '项目角色',
    preview: 'color',
    bindingTargets: [hostMatch, hostMiss],
  }), 2);
  assert.equal(libraryHelpers.countLibraryTokenUsage({
    id: 'bg:unbound',
    category: 'background',
    categoryLabel: '背景',
    name: '#fff',
    value: '#fff',
    usage: '背景',
    status: '未绑定',
    preview: 'color',
    bindingTargets: null,
  }), null);

  // Compound appearance preset and CSS var values return null
  assert.equal(libraryHelpers.countLibraryTokenUsage({
    id: 'appearance:card',
    category: 'appearance',
    categoryLabel: '外观',
    name: 'card',
    value: '#fff / 1px',
    rawValue: '#fff',
    usage: '卡片',
    status: '系统 token',
    preview: 'appearance',
  }), null);
  assert.equal(libraryHelpers.countLibraryTokenUsage({
    id: 'radius:var',
    category: 'radius',
    categoryLabel: '圆角',
    name: '--radius-card',
    value: 'var(--radius-card)',
    rawValue: 'var(--radius-card)',
    usage: '卡片圆角',
    status: '系统 token',
    preview: 'radius',
  }), null);

  // Concrete non-color token scans host DOM and excludes inspector panel nodes
  withMockDom([hostMatch, hostMiss, panelMatch], () => {
    const targets = libraryHelpers.getLibraryTokenUsageTargets({
      id: 'radius:12px',
      category: 'radius',
      categoryLabel: '圆角',
      name: 'MD',
      value: '12px',
      rawValue: '12px',
      usage: '中圆角',
      status: '系统 token',
      preview: 'radius',
    });
    assert.deepEqual(targets, [hostMatch]);
    assert.equal(libraryHelpers.countLibraryTokenUsage({
      id: 'radius:12px',
      category: 'radius',
      categoryLabel: '圆角',
      name: 'MD',
      value: '12px',
      rawValue: '12px',
      usage: '中圆角',
      status: '系统 token',
      preview: 'radius',
    }), 1);
  });

  assert.equal(libraryHelpers.getComponentCapabilitySummary('Card', {
    type: 'Card',
    variantKind: 'card',
    textSlots: [{ key: 'title', label: '标题', selector: '.title' }],
    childSlots: [{ key: 'badge', label: '状态', selector: '.badge' }],
  }), '展示 / 可编辑内容 / 子组件入口');
  assert.equal(libraryHelpers.getComponentCapabilitySummary('Custom', { type: 'Custom' }), 'Custom 识别');
});

// ─── component-maker-infer.ts ─────────────────────────────────

test('component-maker-infer normalizes names and infers container, purpose and classification', () => {
  assert.equal(makerInfer.normalizeComponentMakerCodePart('PrimaryButton_v2'), 'primary-button-v2');
  assert.equal(makerInfer.normalizeComponentMakerCodePart('  Hero / Title  '), 'hero-title');

  const cardEl = createMockElement({ tagName: 'ARTICLE', classes: ['task-card'] });
  const headingEl = createMockElement({
    tagName: 'H2',
    parentElement: cardEl,
    textContent: '季度总结',
    childNodes: [{ nodeType: 3, textContent: '季度总结' }],
  });
  const metricEl = createMockElement({
    tagName: 'SPAN',
    parentElement: cardEl,
    textContent: '98.5%',
    childNodes: [{ nodeType: 3, textContent: '98.5%' }],
  });

  withMockDom([cardEl, headingEl, metricEl], () => {
    assert.equal(makerInfer.getSuggestedComponentContainer(headingEl), 'card');
    assert.equal(makerInfer.getSuggestedComponentCreatePurposeType(headingEl, 'card'), '标题');
    assert.equal(makerInfer.getSuggestedComponentCreatePurposeType(metricEl, 'card'), '数值');
    assert.equal(makerInfer.getComponentTypeClassification('标题', 'text', 'card').path, '卡片 / 标题');
    assert.equal(makerInfer.getComponentNameByType('标题', headingEl, 'card'), 'card-title');
    assert.equal(makerInfer.getComponentNameByType('内容区块', cardEl, 'other'), 'container');
    assert.equal(makerInfer.getSuggestedComponentPurposeByType('标题', headingEl, 'card'), '用于卡片标题展示');
    assert.equal(makerInfer.isPurposeAllowedForContainer('标题', 'card'), true);
    assert.equal(makerInfer.isPurposeAllowedForContainer('菜单项', 'card'), false);
  });
});

test('component-maker-infer detects existing spec drafts and generates unique component names', () => {
  const localDrafts = {
    'current:.hero-title': {
      key: 'current:.hero-title',
      selector: '.hero-title',
      targetLabel: '页面标题',
      scopeLabel: '当前元素',
      updatedAt: 1,
      changes: [
        {
          prop: 'component-spec',
          from: '未记录',
          val: '组件名：card-title；归类：卡片 / 标题；使用场景：用于卡片标题展示',
        },
      ],
    },
    'current:.hero-title-2': {
      key: 'current:.hero-title-2',
      selector: '.hero-title-2',
      targetLabel: '副标题',
      scopeLabel: '当前元素',
      updatedAt: 2,
      changes: [
        {
          prop: 'component-spec',
          from: '未记录',
          val: '组件名：card-title-alt；归类：卡片 / 说明；使用场景：用于卡片辅助说明展示',
        },
      ],
    },
  };

  const specs = makerInfer.getRecordedComponentSpecs(localDrafts);
  assert.equal(specs.length, 2);
  assert.equal(specs[0].componentName, 'card-title');
  assert.equal(specs[0].classification, '卡片 / 标题');

  const matchByClass = makerInfer.getExistingComponentCreateMatch('卡片 / 标题', 'other-name', localDrafts, null);
  assert.equal(matchByClass?.componentName, 'card-title');

  const matchByName = makerInfer.getExistingComponentCreateMatch('页面 / 标题', 'CardTitle', localDrafts, null);
  assert.equal(matchByName?.componentName, 'card-title');

  assert.equal(makerInfer.getUniqueComponentName('card-title', localDrafts, null), 'card-title-custom');
  assert.equal(makerInfer.getUniqueComponentName('fresh-banner', localDrafts, null), 'fresh-banner');
});

test('component-maker-infer extracts editable vs readonly parts and builds spec defaults', () => {
  const titleNode = createMockElement({ tagName: 'H3', textContent: '发布计划' });
  const descNode = createMockElement({ tagName: 'P', textContent: '包含 3 个里程碑' });
  const badgeNode = createMockElement({ tagName: 'SPAN', textContent: '进行中' });
  const plainCard = createMockElement({
    tagName: 'DIV',
    classes: ['panel-card'],
    queryMap: {
      '.card-title': titleNode,
      '.card-desc': descNode,
      '.status-badge': badgeNode,
    },
  });

  withMockDom([plainCard, titleNode, descNode, badgeNode], () => {
    const parts = makerInfer.getComponentCreateEditableParts(plainCard, '内容区块');
    assert.deepEqual(parts.map(p => [p.id, p.editable, p.fieldName]), [
      ['title', true, 'title'],
      ['description', true, 'description'],
      ['statusBadge', false, 'statusBadge'],
    ]);
    assert.equal(makerInfer.getComponentEditablePartsSummary(parts), '标题；说明文');

    const defaults = makerInfer.getComponentMakerSpecDefaults(plainCard);
    assert.equal(defaults.sourceMode, '新建组件');
    assert.equal(defaults.action, '创建组件');
    assert.equal(defaults.classification, '卡片 / 内容区块');
    assert.equal(defaults.componentName, 'card-section');
    assert.equal(defaults.slots, '标题；说明文');
    assert.match(defaults.styleRules, /token 优先/);
  });
});
