import assert from 'node:assert/strict';
import test from 'node:test';
import { loadTypeScript } from './helpers/load-typescript.mjs';
const { getPaddingBands } = await loadTypeScript('../../packages/dev-inspector/src/padding-geometry.ts');
const sides = value => ({ top: value, right: value, bottom: value, left: value });

test('padding bands exclude the border and content, including fractional measurements', () => {
  const result = getPaddingBands({ rect: { left: 10, top: 20, width: 200, height: 100 }, layoutWidth: 200, layoutHeight: 100, border: sides(1), padding: { top: 10.5, right: 20, bottom: 5, left: 8 } });
  assert.deepEqual(result.inner, { left: 11, top: 21, width: 198, height: 98 });
  assert.deepEqual(result.bands.map(b => b.rect), [
    { left: 11, top: 21, width: 198, height: 10.5 },
    { left: 189, top: 31.5, width: 20, height: 82.5 },
    { left: 11, top: 114, width: 198, height: 5 },
    { left: 11, top: 31.5, width: 8, height: 82.5 },
  ]);
});

test('viewport scaling changes painted areas without changing CSS px labels', () => {
  const result = getPaddingBands({ rect: { left: -40, top: -20, width: 400, height: 150 }, layoutWidth: 200, layoutHeight: 100, border: sides(2), padding: sides(10) });
  assert.equal(result.bands[0].rect.height, 15);
  assert.equal(result.bands[1].rect.width, 20);
  assert.equal(result.bands[0].value, 10);
  assert.equal(result.inner.left, -36);
});

test('zero padding stays empty and invalid or collapsed geometry is not rendered', () => {
  const input = { rect: { left: 0, top: 0, width: 100, height: 50 }, layoutWidth: 100, layoutHeight: 50, border: sides(0), padding: sides(0) };
  assert(resultArea(getPaddingBands(input)) === 0);
  assert.equal(getPaddingBands({ ...input, layoutWidth: NaN }), null);
  assert.equal(getPaddingBands({ ...input, rect: { ...input.rect, height: 0 } }), null);
  const oversized = getPaddingBands({ ...input, padding: sides(100) });
  assert.equal(resultArea(oversized), 5000);
});

function resultArea(result) { return result.bands.reduce((sum, band) => sum + band.rect.width * band.rect.height, 0); }
