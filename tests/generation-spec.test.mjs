import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright';
import { loadGeneration } from './helpers/load-generation.mjs';

const { loadComponentSpecs, registeredTokens, specContext, fixedOnlyChanges, skippedMessage, specValueCheck, specSlotChecks } = await loadGeneration('spec');
const { createGenerationEngine } = await loadGeneration('engine');
const repo = path.resolve(import.meta.dirname, '..');

const cardSpec = {
  id: 'card', component: 'Card', label: '卡片', selector: '.card', source: 'project',
  props: [{ name: 'tone', label: '语气', values: ['default', 'emphasis'] }],
  slots: [
    { id: 'radius', label: '圆角', property: 'border-radius', tokens: ['--card-radius'], reason: '全部卡片统一圆角' },
    { id: 'padding', label: '内边距', property: 'padding', tokens: ['--card-space', '--card-space-compact'] },
  ],
};

function specFile(t, value) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'di-spec-file-'));
  const file = path.join(dir, 'component-spec.json');
  fs.writeFileSync(file, JSON.stringify(value));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return file;
}

test('component spec file is the only spec source and invalid declarations are refused', t => {
  assert.deepEqual(loadComponentSpecs(specFile(t, { components: [cardSpec] })), [cardSpec]);
  assert.deepEqual(loadComponentSpecs(specFile(t, [cardSpec])), [cardSpec]);
  assert.throws(() => loadComponentSpecs(specFile(t, { components: {} })), /components 数组/);
  assert.throws(() => loadComponentSpecs(specFile(t, [{ ...cardSpec, label: '' }])), /缺少 label/);
  assert.throws(() => loadComponentSpecs(specFile(t, [{ ...cardSpec, slots: [{ ...cardSpec.slots[0], tokens: ['card-radius'] }] }])), /slots.radius 无效/);
  assert.throws(() => loadComponentSpecs(specFile(t, [{ ...cardSpec, slots: [{ ...cardSpec.slots[0], property: 'borderRadius' }] }])), /slots.radius 无效/);
  assert.throws(() => loadComponentSpecs(specFile(t, [{ ...cardSpec, props: [{ name: 'tone', values: [] }] }])), /缺少可用取值/);
  assert.throws(() => loadComponentSpecs(specFile(t, [cardSpec, cardSpec])), /id 重复/);
  assert.throws(() => loadComponentSpecs(specFile(t, [{ ...cardSpec, source: 'vendor' }])), /source 无效/);
  assert.deepEqual(registeredTokens([cardSpec], ['--color-surface']), ['--card-radius', '--card-space', '--card-space-compact', '--color-surface']);
});

test('spec prompt lists switchable props, optional slots, fixed slots and the skipped contract', () => {
  const context = specContext(cardSpec);
  assert.match(context, /可切换 props：tone（语气） = default \/ emphasis/);
  assert.match(context, /可改槽位：内边距（padding）只能取 var\(--card-space\) \/ var\(--card-space-compact\)/);
  assert.match(context, /固定槽位（不可改）：圆角（border-radius）规范固定为 var\(--card-radius\)；全部卡片统一圆角/);
  assert.match(context, /规范未列出的属性一律不可改/);
  assert.match(context, /"skipped"/);
  assert.match(skippedMessage([{ slot: '圆角', reason: '规范固定' }]), /圆角（规范固定）/);
});

test('explicit edits that only touch fixed slots are recognised, mixed edits are not', () => {
  const fixed = fixedOnlyChanges(cardSpec, [{ prop: 'borderRadius', from: '8px', val: '12px' }]);
  assert.deepEqual(fixed.map(slot => slot.id), ['radius']);
  assert.deepEqual(fixedOnlyChanges(cardSpec, [{ prop: 'borderRadius', from: '8px', val: '12px' }, { prop: 'padding', from: '24px', val: '16px' }]), []);
  assert.deepEqual(fixedOnlyChanges(cardSpec, [{ prop: 'annotation:intent', from: '', val: '圆角改成12px' }]), []);
  assert.deepEqual(fixedOnlyChanges({ ...cardSpec, slots: [cardSpec.slots[1]] }, [{ prop: 'borderRadius', from: '8px', val: '12px' }]), []);
});

test('spec value check only judges added visual values: raw values and unregistered tokens fail, registered tokens and empty states pass', () => {
  const tokens = registeredTokens([cardSpec]);
  const before = { code: 'export function Page(){return <section className="card" style={{padding:\'var(--card-space)\'}}>卡片</section>}', css: '.card{border-radius:var(--card-radius)}' };
  const wrap = style => ({ code: `export function Page(){return <section className="card" style={${style}}>卡片</section>}`, css: before.css });
  assert.equal(specValueCheck(before, before, tokens).status, 'passed');
  assert.equal(specValueCheck(before, wrap('{padding:\'var(--card-space-compact)\'}'), tokens).status, 'passed');
  assert.equal(specValueCheck(before, wrap('{margin:0}'), tokens).status, 'passed');
  const raw = specValueCheck(before, wrap('{borderRadius:\'12px\'}'), tokens);
  assert.equal(raw.status, 'failed'); assert.equal(raw.required, true); assert.match(raw.detail, /border-radius: 12px —— 不是 token 引用/);
  const unknown = specValueCheck(before, wrap('{padding:\'var(--space-elsewhere)\'}'), tokens);
  assert.equal(unknown.status, 'failed'); assert.match(unknown.detail, /未登记的 token --space-elsewhere/);
  const mixed = specValueCheck(before, wrap('{padding:\'var(--card-space) 4px\'}'), tokens);
  assert.equal(mixed.status, 'failed'); assert.match(mixed.detail, /混入了原始值/);
  const css = specValueCheck(before, { code: before.code, css: `${before.css}\n.card{padding:20px}` }, tokens);
  assert.equal(css.status, 'failed'); assert.match(css.detail, /页面样式 padding: 20px/);
});

test('spec slot check reads every instance and refuses values outside the slot, missing instances and unresolvable tokens', () => {
  const instance = (padding, index = 0, radius = '8px') => ({ index, slots: [
    { id: 'radius', label: '圆角', property: 'border-radius', actual: radius, expected: ['8px'], ok: radius === '8px' },
    { id: 'padding', label: '内边距', property: 'padding', actual: padding, expected: ['24px', '16px'], ok: ['24px', '16px'].includes(padding) },
  ] });
  const observation = instances => ({ specs: { card: { selector: '.card', count: instances.length, containsSelection: true, instances } } });
  const passed = specSlotChecks([observation([instance('24px')]), observation([instance('16px')])], cardSpec);
  assert.equal(passed[0].status, 'passed'); assert.equal(passed[0].name, '符合组件规范 · 卡片槽位'); assert.equal(passed[0].required, true);
  const failed = specSlotChecks([observation([instance('24px'), instance('8px', 1)])], cardSpec);
  assert.equal(failed[0].status, 'failed'); assert.match(failed[0].detail, /第 2 个实例 · 内边距（padding）实际 8px；规范允许 24px \/ 16px/);
  assert.equal(specSlotChecks([observation([])], cardSpec)[0].status, 'failed');
  assert.equal(specSlotChecks([{ specs: { card: { selector: '.card', count: 1, containsSelection: false, instances: [instance('24px')] } } }], cardSpec)[0].status, 'failed');
  assert.match(specSlotChecks([{}], cardSpec)[0].detail, /找不到该组件规范的实例/);
});

// ─── 固定响应集成：规范任务从创建到应用都受规范约束 ─────────────────────────
const base = `import {useState} from 'react';
function Page(){const [label,setLabel]=useState('客户列表');return <main><h1>{label}</h1><section className="card"><p>卡片内容</p></section><button onClick={()=>setLabel('已点击')}>新增客户</button></main>}
export {Page};`;
const baseCss = ':root{--card-radius:8px;--card-space:24px;--card-space-compact:16px;}\n#root .card{border-radius:var(--card-radius);padding:var(--card-space);}\n';
const section = '<section className="card"><p>卡片内容</p></section>';
const withSection = value => base.replace(section, value);

async function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'di-gen-spec-')));
  fs.mkdirSync(path.join(root, 'src')); fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'dir');
  fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { strict: true, jsx: 'react-jsx', moduleResolution: 'bundler', module: 'ESNext', target: 'ES2020', esModuleInterop: true } }));
  fs.writeFileSync(path.join(root, 'index.html'), '<div id="root"></div><script type="module" src="/src/main.tsx"></script>');
  fs.writeFileSync(path.join(root, 'src/main.tsx'), "import './page.css';import {createRoot} from 'react-dom/client';import {Page} from './page';createRoot(document.getElementById('root')!).render(<Page/>);");
  const source = path.join(root, 'src/page.tsx'); fs.writeFileSync(source, base);
  const cssSource = path.join(root, 'src/page.css'); fs.writeFileSync(cssSource, baseCss);
  fs.writeFileSync(path.join(root, 'src/component-spec.json'), JSON.stringify({ components: [cardSpec] }));
  let respond = () => ({ summary: 'fixture', skipped: [{ slot: '圆角', reason: '规范固定为 --card-radius' }] });
  const model = createServer(async (req, res) => {
    let body = ''; for await (const chunk of req) body += chunk;
    const candidate = respond(JSON.parse(body));
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(candidate) }, finish_reason: 'stop' }] }));
  });
  await new Promise(resolve => model.listen(0, '127.0.0.1', resolve));
  const config = () => ({ configFile: false, root, cacheDir: path.join(root, '.vite-cache'), logLevel: 'silent', esbuild: { jsx: 'automatic' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [root, repo] }, watch: { ignored: ['**/.dev-inspector/**'] } } });
  const options = {
    target: { id: 'fixture', label: 'fixture', file: 'src/page.tsx', styleFile: 'src/page.css', exportName: 'Page', url: 'http://127.0.0.1/', rootSelector: '#root' },
    bindings: [], allowedImports: ['react'], previewConfig: config, componentSpecs: 'src/component-spec.json',
    themeVariables: ['--card-radius', '--card-space', '--card-space-compact'],
    browserChecks: async ({ url }) => {
      const browser = await chromium.launch({ headless: true });
      try {
        const page = await browser.newPage(); await page.goto(url, { waitUntil: 'networkidle' });
        await page.getByRole('button', { name: '新增客户', exact: true }).click();
        assert.match(await page.getByRole('heading', { level: 1 }).innerText(), /已点击/);
        return [{ name: '实际按钮行为', required: true, status: 'passed', detail: '点击按钮后标题更新。' }];
      } finally { await browser.close(); }
    },
    provider: { baseUrl: `http://127.0.0.1:${model.address().port}/v1`, model: 'fixed-response-fixture', apiKey: 'not-a-real-key' },
  };
  const engine = createGenerationEngine(root, options);
  const host = await createViteServer({ ...config(), plugins: [{ name: 'test-source-instrumentation', enforce: 'pre', transform(code, id) { return engine.transform(code, id); } }] });
  await host.listen(); options.target.url = `http://127.0.0.1:${host.httpServer.address().port}/`;
  t.after(async () => { await engine.close(); await host.close(); model.closeAllConnections(); await new Promise(resolve => model.close(resolve)); fs.rmSync(root, { recursive: true, force: true }); });
  return { engine, source, cssSource, set respond(value) { respond = value; } };
}

async function finished(engine, id) {
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) { const task = engine.get(id); if (!['generating', 'checking', 'applying'].includes(task.status)) return task; await new Promise(resolve => setTimeout(resolve, 50)); }
  throw new Error('fixture task did not settle');
}
const request = (engine, overrides = {}) => ({ prompt: '调整卡片', action: 'modify', scope: 'page', systemId: 'none', keepColors: true, baseRevision: engine.capabilities().baseRevision, ...overrides });
const checkNamed = (task, name) => task.checks.find(check => check.name === name);

test('fixed-response integration: spec tasks refuse fixed slots, record skipping, and block raw values and out-of-slot tokens', { timeout: 300000 }, async t => {
  const fixture = await setup(t); const { engine, source, cssSource } = fixture;
  const caps = engine.capabilities();
  assert.deepEqual(caps.componentSpecs, [cardSpec]);
  const node = caps.index.nodes.find(item => item.component === 'section');
  const selection = { nodeId: node.id, revision: caps.index.revision, selector: node.selector, label: '卡片' };
  const specRequest = overrides => request(engine, { scope: 'selection', selection, componentSpec: 'card', ...overrides });

  // 未登记规范 / 非局部选区 / 只改固定槽位：都不进入模型。
  await assert.rejects(engine.create(specRequest({ componentSpec: 'unknown' })), /组件规范未登记/);
  await assert.rejects(engine.create(request(engine, { componentSpec: 'card' })), /只用于局部选区/);
  await assert.rejects(engine.create(specRequest({ targets: [{ key: 'card', label: '卡片', scope: 'selection', selection, changes: [{ prop: 'borderRadius', label: '圆角', from: '8px', val: '12px' }] }] })), /圆角规范固定为 --card-radius，这里改不了/);

  // 全部要求都落在固定槽位：结束本轮，不生成候选，也不动源码。
  fixture.respond = body => {
    assert.match(body.messages[0].content, /固定槽位（不可改）：圆角/);
    return { summary: '圆角规范固定，未生成改动', skipped: [{ slot: '圆角', reason: '规范固定为 --card-radius' }] };
  };
  const skipped = await finished(engine, (await engine.create(specRequest({ prompt: '圆角改成12px' }))).id);
  assert.equal(skipped.status, 'skipped'); assert.match(skipped.error, /圆角（规范固定为 --card-radius）/);
  assert.deepEqual(skipped.skipped, [{ slot: '圆角', reason: '规范固定为 --card-radius' }]);
  assert.equal(skipped.after, undefined); assert.equal(fs.readFileSync(source, 'utf8'), base);
  await assert.rejects(engine.apply(skipped.id), /不能应用/);

  // 部分跳过：可改的内边距照常生成，固定圆角写进 skipped，应用后仍复核槽位。
  fixture.respond = () => ({ summary: '内边距改紧凑，圆角保持规范', replacement: section.replace('className="card"', 'className="card" style={{padding:\'var(--card-space-compact)\'}}'), skipped: [{ slot: '圆角', reason: '规范固定为 --card-radius' }] });
  const partial = await finished(engine, (await engine.create(specRequest({ prompt: '内边距紧一点，圆角也小一点' }))).id);
  assert.equal(partial.status, 'review', JSON.stringify({ error: partial.error, checks: partial.checks }));
  assert.equal(partial.skipped.length, 1);
  assert.equal(checkNamed(partial, '符合组件规范 · 规范值').status, 'passed');
  assert.equal(checkNamed(partial, '符合组件规范 · 卡片槽位').status, 'passed');
  assert.equal(fs.readFileSync(source, 'utf8'), base);
  const applied = await engine.apply(partial.id);
  assert.equal(applied.status, 'applied', applied.error);
  assert.ok(applied.appliedChecks.some(check => check.name === '符合组件规范 · 卡片槽位' && check.status === 'passed'));
  assert.match(fs.readFileSync(source, 'utf8'), /--card-space-compact/);
  assert.equal(engine.undo(partial.id).status, 'reverted');
  assert.equal(fs.readFileSync(source, 'utf8'), base); assert.equal(fs.readFileSync(cssSource, 'utf8'), baseCss);

  // 裸值：源码检查直接拦下。
  fixture.respond = () => ({ summary: '裸值圆角', replacement: section.replace('className="card"', 'className="card" style={{borderRadius:\'12px\'}}') });
  const raw = await finished(engine, (await engine.create(specRequest({ prompt: '圆角柔和一点' }))).id);
  assert.equal(raw.status, 'failed');
  assert.equal(checkNamed(raw, '符合组件规范 · 规范值').status, 'failed');
  assert.match(checkNamed(raw, '符合组件规范 · 规范值').detail, /不是 token 引用/);
  assert.equal(fs.readFileSync(source, 'utf8'), base);

  // 绕过：用的是库内 token，但不属于该槽位 —— 源码检查看不出来，运行时计算样式拦下。
  fixture.respond = () => ({ summary: '内边距用圆角 token', replacement: section.replace('className="card"', 'className="card" style={{padding:\'var(--card-radius)\'}}') });
  const workaround = await finished(engine, (await engine.create(specRequest({ prompt: '内边距紧一点' }))).id);
  assert.equal(workaround.status, 'failed');
  assert.equal(checkNamed(workaround, '符合组件规范 · 规范值').status, 'passed');
  const slotCheck = checkNamed(workaround, '符合组件规范 · 卡片槽位');
  assert.equal(slotCheck.status, 'failed'); assert.match(slotCheck.detail, /内边距（padding）实际 8px；规范允许 24px \/ 16px/);
  assert.equal(fs.readFileSync(source, 'utf8'), base);

  // 未登记 token：同样拦下。
  fixture.respond = () => ({ summary: '库外 token', replacement: section.replace('className="card"', 'className="card" style={{padding:\'var(--space-elsewhere)\'}}') });
  const unregistered = await finished(engine, (await engine.create(specRequest({ prompt: '内边距紧一点' }))).id);
  assert.equal(unregistered.status, 'failed');
  assert.match(checkNamed(unregistered, '符合组件规范 · 规范值').detail, /未登记的 token --space-elsewhere/);
  assert.ok(!JSON.stringify(unregistered).includes('not-a-real-key'));
  assert.equal(fs.readFileSync(source, 'utf8'), base); assert.equal(fs.readFileSync(cssSource, 'utf8'), baseCss);
});
