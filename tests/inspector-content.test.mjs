import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const { getEditableText, setEditableText } = await loadTypeScript('../../packages/dev-inspector/src/content.ts');

const text = value => ({ nodeType: 3, nodeValue: value });
function element(tag, children = [], attributes = {}) {
  return {
    nodeType: 1, tagName: tag.toUpperCase(), childNodes: children,
    getAttribute: name => attributes[name] ?? null,
    hasAttribute: name => name in attributes,
    contains(node) { return children.some(child => child === node || child.contains?.(node)); },
    appendChild(node) { children.push(node); },
    ownerDocument: { createTextNode: text },
  };
}

test('button preview and reset retain icon nodes, wrappers and keyboard shortcuts', () => {
  const icon = element('svg', [element('title', [text('复制图标')])]);
  const label = text('复制当前页');
  const wrapper = element('span', [label]);
  const shortcut = element('kbd', [text('⌘C')]);
  const button = element('button', [icon, wrapper, shortcut]);
  assert.equal(getEditableText(button), '复制当前页');
  setEditableText(button, '复制页面内容');
  assert.equal(label.nodeValue, '复制页面内容');
  assert.deepEqual(button.childNodes, [icon, wrapper, shortcut]);
  assert.equal(shortcut.childNodes[0].nodeValue, '⌘C');
  setEditableText(button, '复制当前页');
  assert.equal(label.nodeValue, '复制当前页');
  assert.equal(button.childNodes[0], icon);
});

test('nested registered child components and hidden text are not editable parent content', () => {
  const badge = element('span', [text('3')], { 'data-component': 'Badge' });
  const hidden = element('span', [text('装饰')], { 'aria-hidden': 'true' });
  const button = element('button', [badge, hidden, text('未读消息')]);
  setEditableText(button, '收件箱');
  assert.equal(getEditableText(button), '收件箱');
  assert.equal(badge.childNodes[0].nodeValue, '3');
  assert.equal(hidden.childNodes[0].nodeValue, '装饰');
});

test('empty and split labels can be edited repeatedly and reset their original text structure', () => {
  const first = text('查看 ');
  const emphasized = text('详情');
  const strong = element('strong', [emphasized]);
  const button = element('button', [first, strong]);
  setEditableText(button, '');
  setEditableText(button, '打开详情');
  assert.equal(getEditableText(button), '打开详情');
  assert.equal(button.childNodes.length, 2, 'must reuse the original text node after an empty edit');
  setEditableText(button, '查看 详情');
  assert.equal(first.nodeValue, '查看 ');
  assert.equal(emphasized.nodeValue, '详情');
  assert.equal(button.childNodes[1], strong);
});

test('external React text updates become the next preview baseline', () => {
  const label = text('原始文案');
  const button = element('button', [label]);
  setEditableText(button, '预览文案');
  label.nodeValue = '源码更新文案';
  setEditableText(button, '第二次预览');
  setEditableText(button, '源码更新文案');
  assert.equal(label.nodeValue, '源码更新文案');
});
