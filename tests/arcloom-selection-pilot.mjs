// Run against the real local pilot: node tests/arcloom-selection-pilot.mjs
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  const writes = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (request.method() !== 'GET' && new URL(request.url()).pathname.startsWith('/__dev/')) writes.push(request.url());
  });
  await page.goto('http://127.0.0.1:8773/', { waitUntil: 'domcontentloaded' });
  const toolbar = page.getByRole('region', { name: '悬浮设计工具条' });
  const prompt = toolbar.getByRole('textbox', { name: '描述设计修改' });
  const label = name => page.getByRole('button', { name: `已选中 ${name}，打开属性面板`, exact: true });
  const panel = page.locator('[data-di-panel-role="primary"]');
  const customer = page.getByRole('cell', { name: '示例客户 · 青禾商贸', exact: true });
  const create = page.getByRole('button', { name: '新增客户', exact: true });
  const next = page.getByRole('button', { name: '第 2 页', exact: true });
  const first = page.getByRole('button', { name: '第 1 页', exact: true });
  const search = page.getByPlaceholder('搜索示例客户', { exact: true });

  console.log('Verifying the primary button and page draft');
  await toolbar.getByRole('button', { name: '更多操作', exact: true }).click(); await toolbar.getByRole('button', { name: '整页修改…', exact: true }).click();
  await prompt.fill('整页保留配色');
  await create.click();
  await label('新增客户按钮').waitFor();
  assert.ok(await page.getByText('共 6 条', { exact: true }).isVisible());
  await prompt.fill('按钮保留图标');

  console.log('Verifying table and cell selection');
  await customer.click();
  await label('客户表格').waitFor();
  console.log('Verifying table attributes');
  await label('客户表格').click();
  assert.ok(await panel.getByText('元素样式', { exact: true }).isVisible());
  await panel.getByRole('button', { name: '关闭面板', exact: true }).click();
  console.log('Verifying double-click drill-in');
  await customer.dblclick();
  console.log('Verifying cell attributes and draft');
  await label('客户名称').click();
  const levels = panel.getByRole('navigation', { name: '选区层级' });
  assert.match(await levels.innerText(), /客户表格\s*第 1 行\s*客户名称/);
  assert.ok(await panel.getByText('元素样式', { exact: true }).isVisible());
  assert.equal(await panel.getByText('展示', { exact: true }).count(), 0);
  await toolbar.getByText('无法定位该对象的独立源码。仍可记录要求，交给外部 AI。', { exact: true }).waitFor();
  await prompt.fill('只记录当前客户名单元格');
  assert.ok(await toolbar.getByRole('button', { name: '生成候选', exact: true }).isDisabled());
  await page.waitForFunction(() => {
    const bar = document.querySelector('.di-design-toolbar')?.getBoundingClientRect();
    const selected = document.querySelector('td.di-selected')?.getBoundingClientRect();
    return bar && selected && (bar.right <= selected.left || bar.left >= selected.right || bar.bottom <= selected.top || bar.top >= selected.bottom);
  });
  const evidence = new URL('./evidence/selection-interaction/', import.meta.url);
  await mkdir(evidence, { recursive: true });
  await page.screenshot({ path: fileURLToPath(new URL('customer-cell.png', evidence)) });

  await panel.getByRole('button', { name: '返回父层：第 1 行', exact: true }).click();
  await label('第 1 行').waitFor();
  assert.ok(await panel.getByText('元素样式', { exact: true }).isVisible());
  await panel.getByRole('button', { name: '返回父层：客户表格', exact: true }).click();
  await label('客户表格').waitFor();
  await page.locator('.di-design-chip').getByRole('button', { name: '清除选区，返回整页' }).click();
  await page.locator('.di-design-chip').waitFor({ state: 'hidden' });
  assert.equal(await prompt.inputValue(), '整页保留配色');

  await toolbar.getByRole('button', { name: '切换到浏览' }).click();
  await next.click();
  await page.getByRole('cell', { name: '示例客户 · 星野零售' }).waitFor();
  assert.equal(await page.locator('.di-design-chip').count(), 0);
  await search.fill('青禾');
  await customer.waitFor();
  await search.fill('');
  await first.click();
  await toolbar.getByRole('button', { name: '返回点选编辑' }).click();
  await next.click();
  assert.ok(await customer.isVisible());
  await page.locator('.di-design-chip').getByRole('button', { name: '清除选区，返回整页' }).click();
  await create.click();
  await label('新增客户按钮').waitFor();
  assert.equal(await prompt.inputValue(), '按钮保留图标');
  await customer.click();
  await label('客户表格').waitFor();
  await customer.dblclick();
  await label('客户名称').waitFor();
  assert.equal(await prompt.inputValue(), '只记录当前客户名单元格');
  await prompt.press('Escape');
  assert.equal(await prompt.inputValue(), '整页保留配色');
  assert.equal(await page.locator('.di-design-chip').count(), 0);

  assert.deepEqual(errors, []);
  assert.deepEqual(writes, []);
  console.log('Arcloom pilot selection passed: button, table, cell, parents, clear, browsing search/paging, editing and draft retention.');
} finally {
  await browser.close();
}
