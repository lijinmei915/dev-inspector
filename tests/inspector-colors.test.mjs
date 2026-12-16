import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import { loadTypeScript } from './helpers/load-typescript.mjs';

const { normalizeColor, buildColorRoles, resolveRoleLabel, resolveColorReference, selectorPriority } = await loadTypeScript('../../packages/dev-inspector/src/color-model.ts');

test('alpha is part of color identity across rgb, rgba, short and long hex', () => {
  assert.equal(normalizeColor('rgba(255, 255, 255, 0.72)'), 'rgba(255, 255, 255, 0.72)');
  assert.notEqual(normalizeColor('rgba(255, 255, 255, 0.72)'), normalizeColor('#fff'));
  assert.equal(normalizeColor('rgb(100% 100% 100% / 72%)'), 'rgba(255, 255, 255, 0.72)');
  assert.equal(normalizeColor('#FFFF'), '#ffffff');
  assert.equal(normalizeColor('#FFFFFF00'), 'transparent');
  assert.equal(normalizeColor('rgba(255, 0, 0, 0)'), 'transparent');
  assert.equal(normalizeColor('#0008'), 'rgba(0, 0, 0, 0.533333)');
  assert.equal(normalizeColor('var(--MySurface)'), 'var(--MySurface)');
  assert.equal(normalizeColor('url("/CaseSensitive/Image.png")'), 'url("/CaseSensitive/Image.png")');
});

const palette = [{ group:'背景', colors:[
  {token:'--surface', label:'容器', val:'#fff'},
  {token:'--control', label:'控件', val:'#fff'},
  {token:'--overlay', label:'半透明', val:'rgba(255, 255, 255, 0.72)'},
] }];

test('equal colors retain separate stable role identities and one shared Chinese label', () => {
  const roles = buildColorRoles([...palette, {group:'其他', colors:[palette[0].colors[0]]}], {'--surface':'容器背景'}, [{token:'--page',value:'#f8fafc'}]);
  assert.equal(roles.length, 4);
  assert.equal(roles.find(r => r.token === '--surface').label, '容器背景');
  assert.equal(roles.filter(r => r.value === '#fff').length, 2);
  assert.equal(buildColorRoles(palette, {}, [{token:'--surface',value:'#fafafa'}])[0].value, '#fafafa');
});

test('a same-value match is a candidate, not a binding', () => {
  const roles = buildColorRoles(palette, {});
  const unbound = resolveRoleLabel('#fff', roles, null);
  assert.equal(unbound.role, null);
  assert.equal(unbound.candidates.length, 2);
  assert.equal(resolveRoleLabel('#fff', roles, '--control').role.token, '--control');
  assert.equal(resolveRoleLabel('rgba(255,255,255,.72)', roles, '--surface').role, null);
  assert.equal(resolveRoleLabel('rgba(255,255,255,.72)', roles, '--overlay').role.token, '--overlay');
});

test('simple state overrides follow specificity and source order, while unknown cascades stay unknown', () => {
  const c = (value, selector) => ({value, important:false, priority:selectorPriority(selector)});
  assert.equal(resolveColorReference([c('var(--base)', '.badge'), c('var(--progress)', '.badge--progress')]).token, '--progress');
  assert.equal(resolveColorReference([c('var(--selected)', '.menu.is-active'), c('var(--base)', '.menu')]).token, '--selected');
  assert.equal(resolveColorReference([c('var(--base)', '#root .card'), c('var(--other)', '.card')]).token, '--base');
  assert.equal(resolveColorReference([{value:'var(--one)',important:false},{value:'#fff',important:false}]).known, false);
  assert.equal(resolveColorReference([c('var(--base)', '.card')], undefined, true).known, false);
  assert.equal(resolveColorReference([c('color-mix(in srgb, var(--base), white)', '.card')]).known, false);
  assert.equal(selectorPriority(':is(.card,#root)'), null);
});

test('inline overrides and important rules never turn equal literals into token references', () => {
  const base = {value:'var(--surface)',important:false,priority:[0,1,0]};
  assert.equal(resolveColorReference([base], {value:'#fff',important:false}).token, null);
  assert.equal(resolveColorReference([{...base,important:true}], {value:'#fff',important:false}).token, '--surface');
  assert.equal(resolveColorReference([{...base,important:true}], {value:'var(--control)',important:true}).token, '--control');
});

test('every static Inspector background variable has catalog metadata, without a host binding', () => {
  const dir = new URL('../packages/dev-inspector/src/styles/', import.meta.url);
  const theme = JSON.parse(fs.readFileSync(new URL('../packages/dev-inspector/src/tokens/inspector-theme.json', import.meta.url), 'utf8')).tokens;
  for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.css') && n !== 'theme.css')) {
    const css = fs.readFileSync(new URL(name, dir), 'utf8');
    for (const [, declaration] of css.matchAll(/\bbackground(?:-color|-image)?\s*:\s*([^;{}]+);/g)) {
      for (const [, token] of declaration.matchAll(/var\((--di-[\w-]+)/g)) {
        if (token === '--di-library-preview') continue;
        assert.equal(theme[token]?.category, 'background', token);
        assert.ok(theme[token]?.label, token);
        if (theme[token]?.arcloom) assert.equal(theme[token].arcloom.binding, 'reference-only');
      }
    }
  }
});

test('the demo declares all non-empty background states as roles without changing their values', () => {
  const css = fs.readFileSync(new URL('../packages/demo/src/demo.css', import.meta.url), 'utf8');
  const source = fs.readFileSync(new URL('../packages/demo/src/dev-inspector.config.tsx', import.meta.url), 'utf8');
  for (const [, value] of css.matchAll(/\bbackground\s*:\s*([^;]+);/g)) {
    if (value === 'transparent') continue;
    const token = value.match(/^var\((--[\w-]+)\)$/)?.[1];
    assert.ok(token, value);
    assert.ok(source.includes(`token: '${token}'`), token);
  }
  assert.match(css, /--color-surface-translucent: rgba\(255, 255, 255, 0.72\)/);
});
