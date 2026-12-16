import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createServer } from 'vite';
import { chromium } from 'playwright';


async function selectMoreAction(bar, name) {
  await bar.getByRole('button', { name: '更多操作', exact: true }).click();
  await bar.getByRole('group', { name: '更多设计操作' }).getByRole('button', { name, exact: true }).click();
}

async function captureEvidence(page, name) {
  if (!process.env.EVIDENCE_DIR) return;
  const directory = path.resolve(process.env.EVIDENCE_DIR);
  fs.mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: path.join(directory, `${name}.png`), fullPage: true });
  fs.writeFileSync(path.join(directory, 'ui-fixture-evidence.json'), JSON.stringify({
    kind: 'actual Chromium UI / controlled local API fixture',
    realModel: false,
    source: 'tests/generation-batch-toolbar.test.mjs',
    note: 'Screenshots show actual Inspector rendering and interactions. API result values are fixtures; they do not prove model execution or backend checks.',
  }, null, 2));
}

// These tests exercise the actual Inspector and toolbar. The local API is a
// controlled fixture; its checks are not evidence of real model generation.
async function fixture(t) {
  const repo = path.resolve(import.meta.dirname, '..');
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'di-batch-toolbar-')));
  const source = name => JSON.stringify(path.join(repo, 'packages/dev-inspector/src', name));
  const state = { revision: 'r1', configured: true, batch: true, entries: [], posts: [], operations: [], reject: false, nextStatus: 'review', missing: new Set() };
  const nodes = [
    { id: 'heading', selector: '[data-di-source="heading"]', component: 'h1', label: '标题' },
    { id: 'button', selector: '[data-di-source="button"]', component: 'Button', label: '主操作' },
    { id: 'region', selector: '[data-di-source="region"]', component: 'section', label: '内容区' },
    { id: 'child', selector: '[data-di-source="child"]', component: 'p', label: '说明' },
  ];
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
  fs.writeFileSync(path.join(root, 'main.tsx'), `
    import {createRoot} from 'react-dom/client';
    import {DevInspectorProvider} from ${source('DevInspectorProvider')};
    import DevInspector from ${source('DevInspector')};
    import ${source('dev-inspector.css')};
    createRoot(document.getElementById('app')!).render(<DevInspectorProvider config={{generationEndpoint:'/__dev/generation'}}>
      <main id="host" style={{padding:64,fontFamily:'sans-serif'}}>
        <h1 id="heading" data-di-name="标题" data-di-source="heading" data-di-source-revision="r1">客户列表</h1>
        <button id="action" data-component="Button" data-di-name="主操作" data-di-source="button" data-di-source-revision="r1"
          onClick={event=>{event.currentTarget.dataset.clicks=String(Number(event.currentTarget.dataset.clicks||0)+1)}}>新增客户</button>
        <section id="region" data-di-name="内容区" data-di-source="region" data-di-source-revision="r1" style={{padding:40,marginTop:30,border:'1px solid #ccc'}}>
          <p id="child" data-di-name="说明" data-di-source="child" data-di-source-revision="r1">客户资料说明</p>
        </section>
      </main><DevInspector/>
    </DevInspectorProvider>);
  `);
  const previewServer = http.createServer((_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(`<main><h1 id="candidate-title">客户管理</h1><button id="candidate-button">添加客户</button><section id="candidate-region">候选内容</section></main><script>
      window.received=[];addEventListener('message',event=>window.received.push(event.data));
    </script>`);
  });
  await new Promise(resolve => previewServer.listen(0, '127.0.0.1', resolve));
  const previewUrl = `http://127.0.0.1:${previewServer.address().port}/`;
  const caps = () => ({ protocolVersion: 2, batch: state.batch, configured: state.configured, model: 'batch-browser-fixture', token: 'fixture', baseRevision: state.revision,
    target: { id: 'fixture', label: '客户列表', rootSelector: '#host' }, systems: [{ id: 'none', label: '不选设计系统' }],
    index: { revision: state.revision, nodes: nodes.filter(node => !state.missing.has(node.id)), bindings: [] } });
  const server = await createServer({ configFile: false, root, cacheDir: path.join(root, '.vite-cache'), logLevel: 'silent', esbuild: { jsx: 'automatic' },
    server: { host: '127.0.0.1', port: 0, fs: { allow: [root, repo] } }, plugins: [{ name: 'batch-browser-fixture', configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/__dev/generation/')) return next();
        res.setHeader('Content-Type', 'application/json');
        if (req.method === 'POST') {
          let raw = ''; for await (const chunk of req) raw += chunk;
          const body = JSON.parse(raw || '{}');
          if (req.url === '/__dev/generation/tasks') {
            state.posts.push(body);
            if (state.reject) { res.statusCode = 409; res.end(JSON.stringify({ error: '该组源码版本已变化，请重新核对' })); return; }
            const entries = body.targets || [];
            const task = { schemaVersion: 2, id: `batch-${state.posts.length}`, createdAt: new Date().toISOString(), status: state.nextStatus, model: 'batch-browser-fixture', request: body,
              targets: entries, before: {}, after: {}, adapter: null, checks: [{ name: 'fixture 检查', required: true, status: 'passed', detail: '仅测试 UI 协议' }], attempts: [], previewUrl,
              candidateIndex: { revision: 'c1', nodes: nodes.map(node => ({ ...node })), bindings: [] },
              targetResults: state.nextStatus === 'review' ? entries.map(target => ({ key: target.key, label: target.label, selector: target.selection?.selector || '#host',
                selection: target.selection ? { ...target.selection, revision: 'c1' } : undefined,
                status: target.changes.some(change => change.prop === 'annotation:intent') ? 'manual' : 'passed',
                checks: target.changes.map(change => ({ prop: change.prop, label: change.label || change.prop, expected: change.val,
                  actual: change.prop === 'annotation:intent' ? undefined : change.val, status: change.prop === 'annotation:intent' ? 'manual' : 'passed', detail: change.prop === 'annotation:intent' ? '需要用户确认视觉效果' : 'fixture 精确值已核对' })) })) : [] };
            state.entries.unshift(task); res.end(JSON.stringify(task)); return;
          }
          const operation = req.url.split('/').at(-1), task = state.entries.find(entry => entry.id === req.url.split('/').at(-2));
          state.operations.push({ operation, id: task?.id, body });
          if (task && operation === 'apply') { task.status = 'applied'; task.appliedRevision = 'applied-r1'; state.revision = 'applied-r1'; }
          if (task && operation === 'undo') { task.status = 'reverted'; state.revision = 'r1'; }
          res.end(JSON.stringify(operation === 'preview' ? { previewUrl } : task || { ok: true })); return;
        }
        res.end(JSON.stringify(req.url.endsWith('/capabilities') ? caps() : state.entries));
      });
    } }] });
  await server.listen();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); await new Promise(resolve => previewServer.close(resolve)); fs.rmSync(root, { recursive: true, force: true }); });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(10000);
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'networkidle' });
  const bar = page.getByRole('region', { name: '悬浮设计工具条', exact: true });
  const input = bar.getByRole('textbox', { name: '描述设计修改', exact: true });
  const send = bar.getByRole('button', { name: '生成候选', exact: true });
  const basket = page.getByRole('region', { name: '本次修改清单', exact: true });
  const result = page.getByRole('region', { name: 'AI 页面设计', exact: true });
  async function note(selector, text) { await page.locator(selector).click(selector === '#region' ? { position: { x: 8, y: 8 } } : {}); await input.fill(text); }
  async function openBasket() { await bar.getByRole('button', { name: /^本次修改/ }).click(); await basket.waitFor(); }
  async function closeBasket() { await basket.getByRole('button', { name: '关闭修改清单', exact: true }).click(); }
  return { state, page, bar, input, send, basket, result, errors, note, openBasket, closeBasket };
}

test('batch toolbar collects three objects, merges exact edits, keeps failed submissions and freezes accepted requests', { timeout: 60000 }, async t => {
  const f = await fixture(t), { page, bar, input, send, basket, state } = f;
  await f.note('#heading', '标题改成客户管理');
  await f.note('#action', '保留图标与点击行为');
  await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();
  const panel = page.locator('[data-di-panel-role="primary"]');
  await panel.getByRole('textbox', { name: '文案', exact: true }).fill('创建客户');
  await panel.getByRole('textbox', { name: '文案', exact: true }).fill('添加客户');
  await panel.getByRole('button', { name: '关闭面板' }).click();
  await f.note('#region', '内容紧凑一点');
  assert.equal(await bar.getByRole('button', { name: /^本次修改/ }).innerText(), '本次修改 · 3 处');
  await page.locator('#heading').click(); assert.equal(await input.inputValue(), '标题改成客户管理');
  await page.locator('.di-design-chip').getByRole('button', { name: '清除选区，返回整页' }).click();
  assert.equal(await input.count(), 0); assert.equal(await bar.getByText('点选中', { exact: true }).count(), 1);
  assert.equal(await bar.getByRole('button', { name: '本次修改 3 处，打开清单', exact: true }).count(), 1);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click();
  await f.openBasket();
  assert.equal(await basket.getByRole('button', { name: /^定位 / }).count(), 3);
  assert.equal(await basket.getByRole('button', { name: /^修改要求 / }).count(), 3);
  assert.equal(await basket.getByRole('button', { name: /^移除对象 / }).count(), 3);
  assert.match(await basket.innerText(), /新增客户.*添加客户/);
  assert.doesNotMatch(await basket.innerText(), /创建客户/);
  for (const viewport of [{ width: 1280, height: 800 }, { width: 1440, height: 900 }]) {
    await page.setViewportSize(viewport);
    for (const surface of [bar, basket]) {
      const box = await surface.boundingBox();
      assert.ok(box.x >= 0 && box.y >= 0 && box.x + box.width <= viewport.width && box.y + box.height <= viewport.height);
      assert.ok(await surface.evaluate(element => element.scrollWidth <= element.clientWidth + 1), 'surface must not overflow horizontally');
    }
    await captureEvidence(page, `three-object-basket-${viewport.width}`);
  }
  await f.closeBasket();
  await bar.getByRole('button', { name: '更多操作', exact: true }).click(); await bar.getByRole('button', { name: '整页修改…', exact: true }).click();
  assert.match(await send.getAttribute('title'), /3\s*处/);
  state.reject = true;
  const rejected = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 409);
  await send.click(); await rejected;
  await page.getByText('该组源码版本已变化，请重新核对', { exact: true }).first().waitFor();
  assert.equal(state.posts.length, 1);
  assert.equal(await page.locator('#action').innerText(), '添加客户');
  assert.equal(await bar.getByRole('button', { name: /^本次修改/ }).innerText(), '本次修改 · 3 处');
  state.reject = false; state.nextStatus = 'generating';
  const accepted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await input.press('Enter'); await accepted;
  const launcher = page.getByRole('button', { name: '打开 AI 设计', exact: true });
  await launcher.waitFor();
  assert.equal(await launcher.getAttribute('aria-description'), '生成中');
  assert.equal(state.posts.length, 2); assert.equal(state.posts[1].targets.length, 3);
  const button = state.posts[1].targets.find(target => target.selection?.nodeId === 'button');
  assert.deepEqual(button.changes.filter(change => change.prop === 'component-text').map(({ from, val }) => ({ from, val })), [{ from: '新增客户', val: '添加客户' }]);
  assert.equal(await page.locator('#action').innerText(), '新增客户');
  // A running request owns an immutable snapshot, but browsing remains usable.
  const frozen = JSON.stringify(state.posts[1]);
  assert.equal(await bar.count(), 0);
  await page.locator('#action').click(); assert.equal(await page.locator('#action').getAttribute('data-clicks'), '1');
  await launcher.click();
  await f.result.waitFor();
  assert.equal(JSON.stringify(state.posts[1]), frozen);
  await bar.getByRole('button', { name: '更多操作', exact: true }).click(); assert.equal(await bar.getByRole('button', { name: '整页修改…', exact: true }).isDisabled(), true); assert.deepEqual(f.errors, []);
});

test('batch submission never drops an invalid object and lets the user rebind that draft', { timeout: 45000 }, async t => {
  const f = await fixture(t), { page, state, bar, input, send, basket } = f;
  await f.note('#heading', '标题更清晰');
  await f.note('#action', '按钮保留交互');
  // Simulate a replaced source node while keeping the draft. A different valid
  // object remains available, so silently sending only it would lose intent.
  await page.locator('#heading').evaluate(element => element.remove());
  await page.locator('#action').click();
  await f.openBasket();
  const rebind = basket.getByRole('button', { name: /^重新定位 / });
  await rebind.waitFor();
  assert.match(await basket.innerText(), /定位|失效|不存在/);
  assert.equal(state.posts.length, 0);
  await rebind.click();
  await page.locator('#child').click();
  try { await page.waitForFunction(() => document.querySelector('[aria-label="描述设计修改"]')?.value === '标题更清晰'); }
  catch (error) {
    const selected = await page.locator('.di-label').allTextContents();
    const context = await bar.innerText();
    await f.openBasket();
    assert.fail(`${error.message}\nSelected: ${JSON.stringify(selected)}\nToolbar: ${context}\nBasket: ${await basket.innerText()}`);
  }
  assert.equal(await input.inputValue(), '标题更清晰');
  assert.equal(await bar.getByRole('button', { name: /^本次修改/ }).innerText(), '本次修改 · 2 处');
  const accepted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await accepted;
  assert.equal(state.posts.length, 1); assert.equal(state.posts[0].targets.length, 2);
  assert.ok(state.posts[0].targets.some(target => target.selection?.nodeId === 'child' && target.changes.some(change => change.val === '标题更清晰')));
  assert.ok(state.posts[0].targets.some(target => target.selection?.nodeId === 'button'));
  assert.deepEqual(f.errors, []);
});

test('whole-page and local requirements require overlap review without discarding either scope', { timeout: 45000 }, async t => {
  const f = await fixture(t), { state, page, bar, input, send, basket } = f;
  await page.getByRole('button', { name: '更多操作', exact: true }).click(); await page.getByRole('button', { name: '整页修改…', exact: true }).click();
  await input.fill('整页保留现有内容，只调整密度');
  await f.note('#action', '按钮文案改成添加客户');
  await f.openBasket();
  const review = basket.getByRole('checkbox', { name: '已核对重叠范围要求，无冲突', exact: true });
  await review.waitFor(); assert.equal(await review.isChecked(), false);
  await captureEvidence(page, 'overlap-requires-review');
  assert.equal(state.posts.length, 0);
  assert.equal(await send.isDisabled(), true);
  await review.check(); await f.closeBasket();
  assert.equal(await send.isEnabled(), true);
  // Editing either requirement invalidates an earlier review.
  await input.fill('按钮文案改成创建客户');
  await f.openBasket(); assert.equal(await review.isChecked(), false);
  await review.check(); await f.closeBasket();
  const accepted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await accepted;
  assert.equal(state.posts.length, 1); assert.equal(state.posts[0].reviewedOverlaps, true);
  assert.deepEqual(state.posts[0].targets.map(target => target.scope).sort(), ['page', 'selection']);
  assert.deepEqual(f.errors, []);
});

test('candidate results retain per-object evidence and continue against the candidate before whole-group apply and undo', { timeout: 60000 }, async t => {
  const f = await fixture(t), { state, page, bar, input, send, result } = f;
  await f.note('#heading', '标题更突出');
  await page.locator('#action').click(); await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();
  const panel = page.locator('[data-di-panel-role="primary"]');
  await panel.getByRole('textbox', { name: '文案', exact: true }).fill('添加客户'); await panel.getByRole('button', { name: '关闭面板' }).click();
  let submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted; await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click(); await result.waitFor();
  assert.equal(state.entries[0].targetResults.length, 2);
  assert.match(await result.innerText(), /待你确认|待确认/); assert.match(await result.innerText(), /已核对|通过/);
  assert.match(await result.innerText(), /添加客户/);
  await result.getByRole('region', { name: '逐项修改结果', exact: true }).scrollIntoViewIfNeeded();
  await captureEvidence(page, 'per-object-candidate-results');
  const locate = result.getByRole('button', { name: /^定位候选 / }).first();
  await locate.click();
  const frame = page.frameLocator('iframe[title="候选页面预览"]');
  await page.waitForFunction(() => Boolean(document.querySelector('iframe[title="候选页面预览"]')));
  await frame.locator('body').waitFor();
  assert.ok((await frame.locator('body').evaluate(() => window.received)).some(message => /focus|locate|highlight/.test(message.type)));
  await result.getByRole('button', { name: /^继续修改 / }).first().click();
  await input.fill('只调整这一处，其他两处结果保留');
  submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted; await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click(); await result.waitFor();
  assert.equal(state.posts.length, 2); assert.equal(state.posts[1].parentTaskId, 'batch-1');
  assert.equal(state.posts[1].selection?.revision || state.posts[1].targets?.[0]?.selection?.revision, 'c1');
  assert.equal(state.posts[1].targets.length, 1);
  assert.equal(state.posts[1].targets[0].key, state.posts[0].targets[0].key);
  // UI submits a single group operation; atomically materializing/rechecking all
  // retained targets is covered by the backend transaction tests.
  await result.getByRole('button', { name: '应用到源码并复测', exact: true }).click();
  await result.getByRole('button', { name: '撤销本次应用', exact: true }).waitFor();
  assert.deepEqual(state.operations.filter(entry => entry.operation === 'apply').map(entry => entry.id), ['batch-2']);
  // After closing the result, the resting toolbar offers undo until the source changes.
  await page.getByRole('button', { name: '关闭 AI 设计', exact: true }).click();
  const capsuleUndo = bar.getByRole('button', { name: '撤销本次应用', exact: true });
  await capsuleUndo.waitFor(); assert.match(await bar.innerText(), /已应用/);
  await bar.getByRole('button', { name: '更多操作', exact: true }).click();
  assert.equal(await bar.getByRole('group', { name: '更多设计操作' }).getByRole('button', { name: '撤销本次应用', exact: true }).count(), 0);
  await page.keyboard.press('Escape');
  await capsuleUndo.click(); await capsuleUndo.waitFor({ state: 'detached' });
  assert.deepEqual(state.operations.filter(entry => entry.operation === 'undo').map(entry => entry.id), ['batch-2']);
  assert.deepEqual(f.errors, []);
});


test('removing one object restores its temporary preview and keeps other requirements editable', { timeout: 45000 }, async t => {
  const f = await fixture(t), { page, bar, input, basket } = f;
  await f.note('#heading', '标题更突出');
  await page.locator('#action').click();
  await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();
  const panel = page.locator('[data-di-panel-role="primary"]');
  await panel.getByRole('textbox', { name: '文案', exact: true }).fill('添加客户');
  assert.equal(await page.locator('#action').innerText(), '添加客户');
  await panel.getByRole('button', { name: '关闭面板' }).click();
  await page.locator('#heading').click();
  await f.openBasket();
  const remove = basket.getByRole('button', { name: /^移除对象 / }).last();
  const before = await remove.evaluate(element => getComputedStyle(element).backgroundColor);
  await remove.hover();
  assert.notEqual(await remove.evaluate(element => getComputedStyle(element).backgroundColor), before);
  await remove.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await remove.evaluate(element => document.activeElement === element && getComputedStyle(element).outlineStyle !== 'none'), true);
  await remove.click();
  assert.equal(await page.locator('#action').innerText(), '新增客户');
  assert.equal(await basket.getByRole('button', { name: /^移除对象 / }).count(), 1);
  assert.match(await basket.innerText(), /标题更突出/);
  await basket.getByRole('button', { name: /^定位 / }).click();
  assert.equal(await input.inputValue(), '标题更突出');
  await basket.getByRole('button', { name: /^修改要求 / }).click();
  await basket.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === '描述设计修改');
  await input.fill('标题保持内容，调整字重');
  await f.openBasket();
  assert.match(await basket.innerText(), /标题保持内容，调整字重/);
  assert.doesNotMatch(await basket.innerText(), /标题更突出/);
  assert.deepEqual(f.errors, []);
});

test('a changed source version keeps the whole basket until every old object is rebound', { timeout: 45000 }, async t => {
  const f = await fixture(t), { page, bar, input, send, basket, state } = f;
  await f.note('#heading', '标题保留内容');
  await f.note('#action', '按钮保留交互');
  state.revision = 'r2';
  await page.locator('[data-di-source]').evaluateAll(elements => elements.forEach(element => element.setAttribute('data-di-source-revision', 'r2')));
  await f.openBasket();
  await basket.getByText(/源码版本已变化/).first().waitFor();
  assert.equal(await send.isDisabled(), true);
  assert.equal(await basket.getByRole('button', { name: /^重新定位 / }).count(), 2);
  assert.equal(state.posts.length, 0);
  await basket.getByRole('button', { name: /^重新定位 / }).first().click();
  await page.locator('#heading').click();
  await page.waitForFunction(() => document.querySelector('[aria-label="描述设计修改"]')?.value === '标题保留内容');
  await f.openBasket();
  assert.equal(await basket.getByRole('button', { name: /^重新定位 / }).count(), 1);
  assert.equal(await send.isDisabled(), true);
  await basket.getByRole('button', { name: /^重新定位 / }).click();
  await page.locator('#action').click();
  await page.waitForFunction(() => document.querySelector('[aria-label="描述设计修改"]')?.value === '按钮保留交互');
  assert.equal(await bar.getByRole('button', { name: /^本次修改/ }).innerText(), '本次修改 · 2 处');
  assert.equal(await input.inputValue(), '按钮保留交互');
  const accepted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await accepted;
  assert.equal(state.posts.length, 1);
  assert.equal(state.posts[0].targets.length, 2);
  assert.equal(state.posts[0].baseRevision, 'r2');
  assert.ok(state.posts[0].targets.every(target => target.selection.revision === 'r2'));
  assert.deepEqual(f.errors, []);
});

test('whole-page candidate results locate the candidate root and continue the same page target', { timeout: 45000 }, async t => {
  const f = await fixture(t), { state, page, input, send, basket, result } = f;
  await page.getByRole('button', { name: '更多操作', exact: true }).click(); await page.getByRole('button', { name: '整页修改…', exact: true }).click();
  await input.fill('整页保留配色，调整内容密度');
  await f.note('#action', '保留按钮交互');
  await f.openBasket();
  await basket.getByRole('checkbox', { name: '已核对重叠范围要求，无冲突', exact: true }).check();
  await f.closeBasket();
  let submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted; await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click(); await result.waitFor();
  const original = state.posts[0].targets.find(target => target.scope === 'page');
  assert.ok(original);
  const frame = page.frameLocator('iframe[title="候选页面预览"]');
  await frame.locator('body').waitFor();
  await result.getByRole('button', { name: `定位候选 ${original.label}`, exact: true }).click();
  assert.ok((await frame.locator('body').evaluate(() => window.received)).some(message =>
    message.type === 'di-generation-locate' && message.scope === 'page' && message.revision === 'c1' && message.select === false));
  await result.getByRole('button', { name: `继续修改 ${original.label}`, exact: true }).click();
  assert.ok((await frame.locator('body').evaluate(() => window.received)).some(message =>
    message.type === 'di-generation-locate' && message.scope === 'page' && message.revision === 'c1' && message.select === true));
  await input.fill('继续调整整页密度，保留按钮候选结果');
  submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted;
  assert.equal(state.posts.length, 2);
  assert.equal(state.posts[1].parentTaskId, 'batch-1');
  assert.equal(state.posts[1].targets.length, 1);
  assert.equal(state.posts[1].targets[0].key, original.key);
  assert.equal(state.posts[1].targets[0].scope, 'page');
  assert.equal(state.posts[1].targets[0].selection, undefined);
  assert.equal(state.posts[1].selection, undefined);
  assert.equal(state.posts[1].targets[0].changes[0].val, '继续调整整页密度，保留按钮候选结果');
  assert.deepEqual(f.errors, []);
});

test('rebinding a stale whole-page draft immediately restores submission without another poll', { timeout: 45000 }, async t => {
  const f = await fixture(t), { state, page, input, send, basket } = f;
  await page.getByRole('button', { name: '更多操作', exact: true }).click(); await page.getByRole('button', { name: '整页修改…', exact: true }).click();
  await input.fill('整页保留内容，调整密度');
  await f.openBasket();
  state.revision = 'r2';
  await basket.getByText(/源码版本已变化/).waitFor();
  assert.equal(await send.isDisabled(), true);
  assert.equal(state.posts.length, 0);
  // Hold all later capability refreshes. The stale-page rebind must rerender
  // immediately instead of waiting for the normal two-second polling loop.
  await page.route('**/__dev/generation/capabilities', () => {});
  await basket.getByRole('button', { name: '重新定位 当前整页', exact: true }).click();
  assert.equal(await send.isEnabled(), true);
  assert.equal(await basket.getByText(/源码版本已变化/).count(), 0);
  assert.equal(await basket.getByRole('button', { name: /^重新定位 / }).count(), 0);
  assert.equal(await input.inputValue(), '整页保留内容，调整密度');
  const submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted;
  assert.equal(state.posts.length, 1);
  assert.equal(state.posts[0].baseRevision, 'r2');
  assert.equal(state.posts[0].targets.length, 1);
  assert.equal(state.posts[0].targets[0].scope, 'page');
  assert.equal(state.posts[0].targets[0].changes[0].val, '整页保留内容，调整密度');
  assert.deepEqual(f.errors, []);
});

test('pending and failed history records retain every submitted object before results exist', { timeout: 45000 }, async t => {
  const f = await fixture(t), { state, page, bar, send } = f;
  await f.note('#heading', '标题清晰一点');
  await f.note('#action', '保留按钮行为');
  state.nextStatus = 'generating';
  const submitted = page.waitForResponse(response => response.url().endsWith('/__dev/generation/tasks') && response.status() === 200);
  await send.click(); await submitted;
  assert.equal(state.entries[0].targetResults.length, 0);
  await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click();
  await bar.getByRole('button', { name: '更多操作', exact: true }).click();
  await bar.getByRole('button', { name: '历史', exact: true }).click();
  const history = page.getByRole('region', { name: '设计历史', exact: true });
  // Rows name the objects and quote the first note instead of a page-level count.
  await history.getByText('“标题清晰一点”', { exact: true }).waitFor();
  assert.equal(await history.getByRole('listitem').count(), 1); assert.match(await history.getByRole('listitem').innerText(), /模型/);
  for (const target of state.posts[0].targets) assert.ok((await history.innerText()).includes(target.label));
  state.entries[0].status = 'failed';
  state.entries[0].error = 'fixture 生成失败';
  await history.getByText('未通过', { exact: true }).waitFor();
  assert.equal(await history.getByText('“标题清晰一点”', { exact: true }).count(), 1);
  for (const target of state.posts[0].targets) assert.ok((await history.innerText()).includes(target.label));
  assert.deepEqual(f.errors, []);
});
