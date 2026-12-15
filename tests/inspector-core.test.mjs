import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const { mergeDraftChanges, mergeScopedDraftChanges } = await loadTypeScript('../../packages/dev-inspector/src/drafts.ts');
const { buildAiTaskPrompt, buildAiDraftBasketPrompt, formatStoredSpaceRecordValue } = await loadTypeScript('../../packages/dev-inspector/src/ai-task.ts');

test('spacing records preserve full values and units, including legacy unitless records', () => {
  for (const value of ['18px', '16px', '-12px', '16.25px', '1.25rem', '.5em', '10%']) {
    assert.equal(formatStoredSpaceRecordValue(`gap ${value}`), value);
    assert.equal(formatStoredSpaceRecordValue(`上${value} / 左${value}`), `上${value} / 左${value}`);
  }
  assert.equal(formatStoredSpaceRecordValue('gap 18'), '18px');
  assert.equal(formatStoredSpaceRecordValue('上24 / 左-12.5'), '上24px / 左-12.5px');
  assert.equal(formatStoredSpaceRecordValue('gap 16px 24px'), '16px 24px');
  assert.equal(formatStoredSpaceRecordValue('无'), '无');
  assert.equal(formatStoredSpaceRecordValue('var(--space-16)'), 'var(--space-16)');
});

test('basket and individual task use the same corrected spacing record formatter', () => {
  const changes = [{prop:'gap', label:'元素间距', from:'gap 18px', val:'gap 16px'}];
  const formatters = { getChangeLabel: () => '元素间距', formatStoredChangeRecordValue: (_prop, value) => formatStoredSpaceRecordValue(value) };
  const prompt = buildAiTaskPrompt({pageLabel:'测试页',targetLabel:'容器',selector:'#zone',scopeLabel:'当前元素',changes}, formatters);
  const basket = buildAiDraftBasketPrompt([{id:'gap',targetLabel:'容器',selector:'#zone',scopeLabel:'当前元素',changes,updatedAt:1}], {pageLabel:'测试页'}, formatters);
  assert.match(prompt, /元素间距：18px → 16px/);
  assert.match(basket, /元素间距：18px → 16px/);
});
const { getUniqueElementSelector } = await loadTypeScript('../../packages/dev-inspector/src/selection.ts');
const { getComponentCapability } = await loadTypeScript('../../packages/dev-inspector/src/capabilities.ts');
const { getRegisteredComponentName, getInspectorComponentMeta, getComponentDisplayName } = await loadTypeScript('../../packages/dev-inspector/src/component-identity.ts');

const target = (n, scope = 'current') => ({
  key: `${scope}:.task-card:nth-of-type(${n})`,
  selector: `.task-card:nth-of-type(${n})`,
  targetLabel: 'Card / card-task',
  scopeLabel: scope === 'current' ? '当前元素' : '相同元素',
});
const titleChange = (from, val) => ({ prop: 'component-slot:title', from, val });
const formatters = {
  getChangeLabel: prop => ({ 'component-slot:title': '组件内容 · 标题', color: '文字色' })[prop] ?? prop,
  formatStoredChangeRecordValue: (_prop, value) => value,
};

test('project design guidance is carried by both task paths without allowing source-library edits', () => {
  const designGuidance = {
    source: 'Arcloom list Build Kit', revision: 'sha256:fixture',
    sources: ['/source/recipes/data-table.tsx'],
    constraints: ['只改 /pilot/customer-list.tsx 调用配置', '源头只读，不改组件或 Token'],
    acceptance: ['重载并检查 density 与品牌色'],
  };
  const changes = [{prop:'annotation:table',from:'',val:'表格紧凑一点'}];
  const single = buildAiTaskPrompt({pageLabel:'客户',targetLabel:'表格',selector:'#customer-table',scopeLabel:'当前元素',changes,designGuidance}, formatters);
  const basket = buildAiDraftBasketPrompt([{id:'table',targetLabel:'表格',selector:'#customer-table',scopeLabel:'当前元素',changes,updatedAt:1}], {pageLabel:'客户',designGuidance}, formatters);
  for (const prompt of [single, basket]) {
    for (const text of ['sha256:fixture','/source/recipes/data-table.tsx','源头只读','/pilot/customer-list.tsx','表格紧凑一点','重载并检查']) assert.ok(prompt.includes(text), text);
    assert.doesNotMatch(prompt, /再判断落为组件样式、token、局部覆盖/);
  }
  const ordinary = buildAiTaskPrompt({pageLabel:'普通页',targetLabel:'表格',selector:'#table',scopeLabel:'当前元素',changes}, formatters);
  assert.doesNotMatch(ordinary, /项目设计依据|sha256:fixture|Arcloom/);
  assert.match(ordinary, /再判断落为组件样式、token、局部覆盖/);
});

test('editing multiple instances retains independent baselines and scopes', () => {
  const first = target(1);
  const second = target(2);
  const all = target(1, 'component');
  let drafts = mergeDraftChanges({}, first, [titleChange('第一张', '第一次修改')], 1);
  const before = drafts;
  drafts = mergeDraftChanges(drafts, second, [titleChange('第二张', '第二张修改')], 2);
  drafts = mergeDraftChanges(drafts, first, [titleChange('第一次修改', '最终修改')], 3);
  drafts = mergeDraftChanges(drafts, all, [{ prop: 'color', from: 'black', val: 'red' }], 4);
  assert.equal(Object.keys(drafts).length, 3);
  assert.deepEqual(drafts[first.key].changes, [titleChange('第一张', '最终修改')]);
  assert.deepEqual(drafts[second.key].changes, [titleChange('第二张', '第二张修改')]);
  assert.equal(drafts[all.key].scopeLabel, '相同元素');
  assert.equal(before[first.key].changes[0].val, '第一次修改', 'prior state must stay immutable');
});

test('unchanged draft synchronization preserves state identity and timestamp', () => {
  const info = target(1);
  const changes = [titleChange('原文', '新文')];
  const drafts = mergeDraftChanges({}, info, changes, 10);
  assert.equal(mergeDraftChanges(drafts, info, changes, 20), drafts);
  assert.equal(drafts[info.key].updatedAt, 10);
});

test('AI tasks retain the instance selector, exact before/after values and source constraint', () => {
  const prompt = buildAiTaskPrompt({
    pageLabel: '订单页',
    ...target(2),
    changes: [titleChange('任务标题 2', '第二张回归标题')],
    note: '保留其它卡片',
  }, formatters);
  assert.equal(prompt, [
    '页面：订单页', '待处理对象：1', '1. 元素：Card / card-task',
    '范围：当前元素', '选择器：.task-card:nth-of-type(2)', '类型：style', '改动：',
    '1. 组件内容 · 标题：任务标题 2 → 第二张回归标题', '补充：', '保留其它卡片',
    '给AI：按选择器先定位源码，再判断落为组件样式、token、局部覆盖或实现约束；不要手改 dist。',
  ].join('\n'));
});

test('basket output is chronological without mutating its caller and keeps each scope', () => {
  const drafts = [
    { ...target(2, 'component'), changes: [{ prop: 'color', from: 'black', val: 'red' }], updatedAt: 2 },
    { ...target(1), changes: [titleChange('旧标题', '新标题')], updatedAt: 1 },
  ];
  const prompt = buildAiDraftBasketPrompt(drafts, { pageLabel: '测试页' }, formatters);
  assert.equal(drafts[0].updatedAt, 2);
  assert.match(prompt, /待处理对象：2/);
  assert.match(prompt, /1\. 元素：Card \/ card-task\n范围：当前元素\n选择器：\.task-card:nth-of-type\(1\)/);
  assert.match(prompt, /2\. 元素：Card \/ card-task\n范围：相同元素/);
});

test('annotations keep their content and library tasks keep deletion guidance', () => {
  const drafts = [{ ...target(1), updatedAt: 1, changes: [
    { prop: 'annotation:intent', from: 'AI识别', val: '仅改变布局\n保留数据' },
    { prop: 'library-token:delete:--old', from: '#fff', val: '删除' },
    { prop: 'component-spec', from: '未登记', val: '保留插槽' },
  ] }];
  const prompt = buildAiDraftBasketPrompt(drafts, { pageLabel: '测试页' }, formatters);
  assert.match(prompt, /类型：annotation \/ library-token-delete \/ component-spec/);
  assert.match(prompt, /1\. 标注：仅改变布局\n保留数据/);
  assert.match(prompt, /删除前先检查使用关系；不要手改 dist/);
});

test('component specifications keep their dedicated implementation hint', () => {
  const drafts = [{ ...target(1), updatedAt: 1, changes: [
    { prop: 'component-variant-group:Card', from: '未创建', val: '紧凑 / 浮起' },
  ] }];
  assert.match(buildAiDraftBasketPrompt(drafts, { pageLabel: '测试页' }, formatters), /先定位组件定义、可编辑内容、变体维度和 token 映射/);
});

// Selector algorithm tests use an explicit DOM query boundary. Browser behavior
// (actual matching, selection hydration and reset) is covered by the UI cases.
test('ambiguous current-element classes require an instance-specific selector', () => {
  const doc = { querySelectorAll: selector => selector === '.task-card' ? [a, b] : selector === '.task-card:nth-of-type(2)' ? [b] : [] };
  const parent = { children: [] };
  const a = { tagName: 'ARTICLE', classList: ['task-card'], parentElement: parent, ownerDocument: doc, getAttribute: () => null };
  const b = { tagName: 'ARTICLE', classList: ['task-card', 'di-selected'], parentElement: parent, ownerDocument: doc, getAttribute: () => null };
  parent.children = [a, b];
  assert.equal(getUniqueElementSelector(b, '.task-card'), '.task-card:nth-of-type(2)');
});

test('nested repeated groups require a unique ancestor, not just a sibling index', () => {
  const doc = { querySelectorAll: selector => selector === '.group > .task-card' ? [card] : [card, other] };
  const root = { tagName: 'DIV', classList: ['group'], parentElement: null, ownerDocument: doc, children: [], getAttribute: () => null };
  const card = { tagName: 'ARTICLE', classList: ['task-card'], parentElement: root, ownerDocument: doc, getAttribute: () => null };
  const other = {};
  root.children = [card];
  assert.equal(getUniqueElementSelector(card, '.task-card'), '.group > .task-card');
});

test('registered component attributes take priority over utility class selectors', () => {
  const el = { getAttribute: name => name === 'data-component' ? 'HostButton' : null };
  el.ownerDocument = { querySelectorAll: selector => selector === '[data-component="HostButton"]' ? [el] : [] };
  assert.equal(getUniqueElementSelector(el, '.group\\/button.flex'), '[data-component="HostButton"]');
});

test('instance selectors anchor to the host root even when a leaf happens to be unique', () => {
  const doc = { querySelectorAll: selector => ['[data-component="Button"]', '#app > section > [data-component="Button"]'].includes(selector) ? [button] : [] };
  const root = { id: 'app', tagName: 'DIV', parentElement: null, children: [] };
  const section = { tagName: 'SECTION', parentElement: root, children: [], getAttribute: () => null };
  const button = { tagName: 'BUTTON', parentElement: section, ownerDocument: doc, getAttribute: () => 'Button' };
  root.children = [section]; section.children = [button];
  assert.equal(getUniqueElementSelector(button, '.group'), '#app > section > [data-component="Button"]');
});

test('external component types do not inherit unverified built-in class editors', () => {
  const host = getComponentCapability({ type: 'Button', editingModel: 'external' });
  assert.equal(host.editableText, true);
  assert.equal(host.variantKind, undefined);
  assert.equal(host.sizeKind, undefined);
  const builtin = getComponentCapability({ type: 'Button', editingModel: 'builtin' });
  assert.equal(builtin.variantKind, 'button');
  assert.equal(builtin.sizeKind, 'button');
  assert.equal(getComponentCapability({ type: 'UnregisteredWidget' }), null);
});

test('registered names use explicit labels or semantic classes instead of Tailwind group syntax', () => {
  assert.equal(getRegisteredComponentName('Button', null, ['group/button', 'inline-flex', 'shrink-0']), 'button');
  assert.equal(getRegisteredComponentName('Card', null, ['task-card']), 'task-card');
  assert.equal(getRegisteredComponentName('Button', '保存操作', ['group/button']), '保存操作');
});

test('host data attributes are recognized without pretending to support built-in mutations', () => {
  const attributes = { 'data-component': 'Button', 'data-variant': 'surface' };
  const host = { tagName: 'BUTTON', classList: ['group/button', 'inline-flex', 'shrink-0'], getAttribute: name => attributes[name] ?? null };
  assert.deepEqual(getInspectorComponentMeta(host), {
    name: 'button', type: 'Button', layer: 'Component', editingModel: 'external', variant: 'surface', state: 'default',
  });
  const demo = { ...host, classList: ['primary-btn', 'di-selected'], getAttribute: name => name === 'data-component' ? 'Button' : null };
  const meta = getInspectorComponentMeta(demo);
  assert.equal(meta.editingModel, 'builtin');
  assert.equal(meta.variant, 'primary');
  assert.equal(getComponentCapability(meta).variantKind, 'button');
});

test('all existing unregistered component recognition branches remain executable', () => {
  for (const [tagName, classList, type, variant] of [
    ['SVG', ['lucide', 'lucide-search'], 'Icon', 'search'],
    ['BUTTON', ['primary-btn'], 'Button', 'primary'],
    ['ARTICLE', ['task-card', 'task-card--compact'], 'Card', 'compact'],
    ['FORM', ['demo-form'], 'Form', 'default'],
    ['INPUT', ['search-input'], 'Control', 'input'],
    ['SPAN', ['status-badge', 'status-badge--done'], 'Badge', 'success'],
  ]) {
    const el = { tagName, classList, getAttribute: () => null };
    const meta = getInspectorComponentMeta(el);
    assert.equal(meta.type, type, tagName);
    assert.equal(meta.variant, variant, tagName);
  }
  assert.equal(getInspectorComponentMeta({ tagName: 'DIV', classList: ['plain-layout'], getAttribute: () => null }), null);
});


test('component display names retain semantic object names without duplicating the type', () => {
  for (const [type, name, expected] of [
    ['Button', 'button', 'button'], ['Card', 'card', 'card'],
    ['Card', 'task-card', 'card-task'], ['Badge', 'status-badge', 'badge-status'],
    ['Button', 'ghost-button', 'button'], ['Button', 'primary-btn', 'button'],
  ]) assert.equal(getComponentDisplayName({type, name, layer:'Component', variant:'default', state:'default'}), expected);
});


test('mixed content and style edits keep their actual instance and group scopes', () => {
  const current = target(1);
  const group = { ...target(1, 'component'), selector: '.task-card' };
  const drafts = mergeScopedDraftChanges({}, current, group, [
    titleChange('原标题', '新标题'), { prop: 'component-variant', from: '默认', val: '紧凑' },
  ], 1);
  assert.deepEqual(drafts[current.key].changes, [titleChange('原标题', '新标题')]);
  assert.deepEqual(drafts[group.key].changes, [{ prop: 'component-variant', from: '默认', val: '紧凑' }]);
  const prompt = buildAiDraftBasketPrompt(Object.values(drafts), { pageLabel: '测试页' }, formatters);
  assert.match(prompt, /范围：当前元素\n选择器：\.task-card:nth-of-type\(1\)/);
  assert.match(prompt, /范围：相同元素\n选择器：\.task-card\n/);
});

test('returning a property to its baseline removes only that property and retains annotations', () => {
  const info = target(1);
  let drafts = mergeDraftChanges({}, info, [
    { prop: 'annotation:intent', from: 'AI识别', val: '保留说明' },
    titleChange('原文', '新文'), { prop: 'width', from: '100px', val: '200px' },
  ], 1);
  drafts = mergeDraftChanges(drafts, info, [titleChange('新文', '原文')], 2);
  assert.deepEqual(drafts[info.key].changes.map(change => change.prop), ['annotation:intent', 'width']);
  drafts = mergeDraftChanges(drafts, info, [{ prop: 'width', from: '200px', val: '100px' }], 3);
  assert.equal(drafts[info.key].changes[0].val, '保留说明');
  assert.equal(drafts[info.key].changes.length, 1);
});

test('equivalent CSS values clear the last draft without creating an empty object', () => {
  const info = target(1);
  let drafts = mergeDraftChanges({}, info, [{ prop: 'margin', from: '无', val: '上8px', fromKey: '0', valueKey: '8px' }], 1);
  drafts = mergeDraftChanges(drafts, info, [{ prop: 'margin', from: '上8px', val: '0px', fromKey: '8px', valueKey: '0' }], 2);
  assert.deepEqual(drafts, {});
  assert.equal(mergeDraftChanges(drafts, info, [titleChange('相同', '相同')], 3), drafts);
});

test('basket labels stay attached to their originating component after another object is selected', () => {
  const drafts = [{ ...target(1), updatedAt: 1, changes: [{prop:'component-variant', from:'默认', val:'紧凑', label:'组件展示'}] }];
  const prompt = buildAiDraftBasketPrompt(drafts, {pageLabel:'测试页'}, { ...formatters, getChangeLabel: () => '当前选中的其它组件' });
  assert.match(prompt, /组件展示：默认 → 紧凑/);
  assert.doesNotMatch(prompt, /当前选中的其它组件/);
});
