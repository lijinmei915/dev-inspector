import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';
const { getMarginBands, getGapRegions, getScaledRadius } = await loadTypeScript('../../packages/dev-inspector/src/style-hint-geometry.ts');

test('margin areas stay outside the border box; negative margins are inward guides', () => {
  const result = getMarginBands({ left: 20, top: 30, width: 100, height: 50 }, { top: 10, right: -5, bottom: 8, left: 0 }, 2, 1.5);
  assert.deepEqual(result[0].rect, { left: 20, top: 15, width: 100, height: 15 });
  assert.equal(result[1].value, -5);
  assert.equal(result[1].negative, true);
  assert.deepEqual(result[1].rect, { left: 110, top: 30, width: 10, height: 50 });
  assert.equal(result[3].rect.width, 0);
});

test('grid gaps are measured only between adjacent boxes in matching rows and columns', () => {
  const children = [{left:0,top:0,width:40,height:20},{left:50,top:0,width:40,height:20},{left:0,top:35,width:40,height:20},{left:50,top:35,width:40,height:20}];
  const regions = getGapRegions(children, 10, 15);
  assert.equal(regions.length, 4);
  assert(regions.every(region => region.exact));
  assert.deepEqual(regions.map(region => region.actual), [10, 10, 15, 15]);
});

test('distributed space and unknown percentage gaps are not painted as exact CSS gaps', () => {
  const children = [{left:0,top:0,width:40,height:20},{left:100,top:0,width:40,height:20}];
  const distributed = getGapRegions(children, 10, 0);
  assert.equal(distributed[0].actual, 60);
  assert.equal(distributed[0].exact, false);
  assert.equal(getGapRegions(children, null, 0)[0].exact, false);
  assert.equal(getGapRegions(children, 30, 0, 2, 1)[0].exact, true);
});

test('overlapping or detached flex rows do not create imaginary gaps', () => {
  assert.equal(getGapRegions([{left:0,top:0,width:40,height:20},{left:10,top:5,width:20,height:10}], 10, 10).length, 0);
  const wrapped = getGapRegions([{left:0,top:0,width:40,height:20},{left:60,top:40,width:20,height:20}], 20, 20);
  assert.equal(wrapped.length, 0);
});

test('gap labels retain configured decimals while subpixel rounding stays in geometry', () => {
  const children = actual => [{left:0,top:0,width:40,height:20},{left:40+actual,top:0,width:40,height:20}];
  const rounded = getGapRegions(children(15.99), 16, 0)[0];
  assert.equal(rounded.value, 16);
  assert.equal(rounded.exact, true);
  assert(Math.abs(rounded.rect.width - 15.99) < 1e-9);
  assert.equal(getGapRegions(children(16.24), 16.25, 0)[0].value, 16.25);
  const extra = getGapRegions(children(16.2), 16, 0)[0];
  assert.equal(extra.exact, false);
  assert(Math.abs(extra.value - 16.2) < 1e-9);
  assert.equal(getGapRegions(children(16), null, 0)[0].exact, false);
});

test('elliptical and percentage corner radii follow axis scaling', () => {
  assert.deepEqual(getScaledRadius('10% 20%', 200, 100, 2, 3), {x:40,y:60});
  assert.deepEqual(getScaledRadius('8px', 200, 100, 2, 3), {x:16,y:24});
});
