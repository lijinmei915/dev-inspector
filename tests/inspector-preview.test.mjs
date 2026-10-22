import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const { PreviewHistory } = await loadTypeScript('../../packages/dev-inspector/src/preview-history.ts');

function element(classes = []) {
  const values = new Map();
  const classNames = new Set(classes);
  return {
    classList: { [Symbol.iterator]: () => classNames.values(), add: name => classNames.add(name), remove: name => classNames.delete(name), contains: name => classNames.has(name) },
    style: {
      getPropertyValue: prop => values.get(prop)?.value ?? '',
      getPropertyPriority: prop => values.get(prop)?.priority ?? '',
      setProperty: (prop, value, priority = '') => values.set(prop, { value, priority }),
      removeProperty: prop => values.delete(prop),
    },
  };
}

test('reset restores inline values and priority while preserving unrelated properties', () => {
  const history = new PreviewHistory();
  const target = element();
  target.style.setProperty('padding', '12px', 'important');
  target.style.setProperty('color', 'red');
  history.apply('a', 'padding', [target], () => target.style.setProperty('padding', '24px'), { styles: ['padding'] });
  assert.equal(history.restore('a', 'padding'), true);
  assert.equal(target.style.getPropertyValue('padding'), '12px');
  assert.equal(target.style.getPropertyPriority('padding'), 'important');
  assert.equal(target.style.getPropertyValue('color'), 'red');
});

test('overlapping instance and group previews restore the latest remaining layer', () => {
  const history = new PreviewHistory();
  const a = element(); const b = element();
  a.style.setProperty('color', 'black');
  b.style.setProperty('color', 'gray');
  history.apply('current:a', 'color', [a], () => a.style.setProperty('color', 'blue'), { styles: ['color'] });
  history.apply('group', 'color', [a, b], () => [a, b].forEach(el => el.style.setProperty('color', 'red')), { styles: ['color'] });
  history.restore('current:a', 'color');
  assert.equal(a.style.getPropertyValue('color'), 'red');
  assert.equal(b.style.getPropertyValue('color'), 'red');
  history.restore('group', 'color');
  assert.equal(a.style.getPropertyValue('color'), 'black');
  assert.equal(b.style.getPropertyValue('color'), 'gray');
});

test('cross-object class resets preserve each instance baseline and inspector markers', () => {
  const history = new PreviewHistory();
  const a = element(['card', 'di-selected']);
  const b = element(['card', 'card--compact']);
  history.apply('a', 'component-variant', [a], () => a.classList.add('card--compact'), { classes: true });
  history.apply('all', 'component-variant', [a, b], () => [a, b].forEach(el => {
    el.classList.remove('card--compact'); el.classList.add('card--floating');
  }), { classes: true });
  history.restore('a', 'component-variant');
  assert.equal(a.classList.contains('card--floating'), true);
  history.restore('all', 'component-variant');
  assert.deepEqual([...a.classList], ['card', 'di-selected']);
  assert.equal(b.classList.contains('card--compact'), true);
  assert.equal(b.classList.contains('card--floating'), false);
});

test('pruning reverted drafts restores previews without disturbing active properties', () => {
  const history = new PreviewHistory();
  const target = element();
  history.apply('a', 'width', [target], () => target.style.setProperty('width', '200px'), { styles: ['width'] });
  history.apply('a', 'height', [target], () => target.style.setProperty('height', '100px'), { styles: ['height'] });
  history.prune({ a: { changes: [{ prop: 'height' }] } });
  assert.equal(target.style.getPropertyValue('width'), '');
  assert.equal(target.style.getPropertyValue('height'), '100px');
  history.prune({});
  assert.equal(target.style.getPropertyValue('height'), '');
});

test('overlapping scopes describe the source baseline rather than another unsaved preview', () => {
  const history = new PreviewHistory();
  const target = element(['card']);
  const describe = el => el.classList.contains('card--compact') ? '紧凑' : '默认';
  history.apply('current', 'component-variant', [target], () => target.classList.add('card--compact'), { classes: true, describe });
  history.apply('all', 'component-variant', [target], () => {
    target.classList.remove('card--compact'); target.classList.add('card--floating');
  }, { classes: true, describe });
  assert.deepEqual(history.originalValues('all', 'component-variant'), ['默认']);
  history.restore('current', 'component-variant');
  assert.deepEqual(history.originalValues('all', 'component-variant'), ['默认']);
});
