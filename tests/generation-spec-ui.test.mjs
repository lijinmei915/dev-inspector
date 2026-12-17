import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const cardSpec = {
  id: 'card', component: 'Card', label: '卡片', selector: '.card', source: 'project',
  props: [{ name: 'tone', label: '语气', values: ['default', 'emphasis'] }],
  slots: [
    { id: 'radius', label: '圆角', property: 'border-radius', tokens: ['--card-radius'], reason: '全部卡片统一圆角' },
    { id: 'padding', label: '内边距', property: 'padding', tokens: ['--card-space', '--card-space-compact'] },
  ],
};

test('spec selection: toolbar shows fixed slots and library entry, prompt examples come from the spec, skipped rounds are explained', { timeout: 60000 }, async t => {
  const repo = path.resolve(import.meta.dirname, '..'), root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'di-spec-ui-')));
  fs.symlinkSync(path.join(repo, 'node_modules'), path.join(root, 'node_modules'), 'dir'); fs.writeFileSync(path.join(root, 'package.json'), '{}');
  fs.writeFileSync(path.join(root, 'index.html'), '<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
  const module = name => JSON.stringify(path.join(repo, 'packages/dev-inspector/src', name));
  fs.writeFileSync(path.join(root, 'main.tsx'), `import {useState} from 'react';import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${module('DevInspectorProvider')};import {GenerationWorkbench} from ${module('GenerationWorkbench')};import ${module('dev-inspector.css')};
  function App(){const [selected,setSelected]=useState<Element>(),[editing,setEditing]=useState(true),[drafts,setDrafts]=useState<any[]>([]);const pick=(event:{currentTarget:Element})=>setSelected(event.currentTarget);
   const target={key:'card1',targetLabel:'卡片',scopeLabel:'当前元素',selector:'[data-di-source="card1"]'};
   const session={drafts,target,adjusting:true,reviewRequest:0,onHideAdjust:()=>{},onPrompt:(_target:any,value:string)=>setDrafts(value?[{...target,changes:[{prop:'annotation:intent',from:'AI识别',val:value}]}]:[]),onRemove:()=>setDrafts([]),onSubmitted:()=>setDrafts([]),format:()=>'',onHistory:()=>{},onOpenLibrary:()=>{(window as any).__library=((window as any).__library||0)+1}};
   return <DevInspectorProvider><div id="host"><section className="card" data-di-source="card1" data-di-source-revision="r1" onClick={pick}><p>卡片内容</p></section></div><GenerationWorkbench endpoint="/__dev/generation" selected={selected} editing={editing} onEditingChange={setEditing} onClearSelection={()=>setSelected(undefined)} designSession={session as any}/></DevInspectorProvider>};createRoot(document.getElementById('app')!).render(<App/>);`);
  let posted, entries = [];
  const caps = () => ({ protocolVersion: 2, configured: true, model: 'engineering-fixture', token: 'fixture', baseRevision: 'r1', target: { label: 'fixture', rootSelector: '#host' }, systems: [{ id: 'none', label: '不选设计系统' }], componentSpecs: [cardSpec],
    index: { revision: 'r1', nodes: [{ id: 'card1', selector: '[data-di-source="card1"]', component: 'section', label: 'section' }], bindings: [], shared: [], external: [] } });
  const server = await createServer({ configFile: false, root, cacheDir: path.join(root, '.vite-cache'), logLevel: 'silent', esbuild: { jsx: 'automatic' }, server: { host: '127.0.0.1', port: 0, fs: { allow: [root, repo] } }, plugins: [{ name: 'spec-fixture', configureServer(server) { server.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith('/__dev/generation/')) return next(); res.setHeader('Content-Type', 'application/json');
    if (req.url.endsWith('/capabilities')) { res.end(JSON.stringify(caps())); return; }
    if (req.method === 'POST' && req.url.endsWith('/tasks')) {
      let body = ''; for await (const part of req) body += part; posted = JSON.parse(body);
      entries = [{ schemaVersion: 2, id: 'skipped-round', createdAt: new Date().toISOString(), status: 'skipped', model: 'fixture', request: posted, adapter: null, before: {}, componentSpec: cardSpec,
        skipped: [{ slot: '圆角', reason: '规范固定为 --card-radius' }], error: '本次要求都在组件规范的固定范围内：圆角（规范固定为 --card-radius）', checks: [], attempts: [] }];
      res.end(JSON.stringify(entries[0])); return;
    }
    res.end(JSON.stringify(entries));
  }); } }] });
  await server.listen();
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); await server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } }); page.setDefaultTimeout(10000);
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`, { waitUntil: 'networkidle' });
  await page.getByText('卡片内容', { exact: true }).click();
  const bar = page.getByRole('region', { name: '悬浮设计工具条' });
  await bar.getByText('卡片规范固定：圆角 --card-radius（全部卡片统一圆角）', { exact: true }).waitFor();
  const input = bar.getByRole('textbox', { name: '描述设计修改', exact: true });
  assert.equal(await input.getAttribute('placeholder'), '描述要改的地方，例如：语气改成emphasis');
  await bar.getByRole('button', { name: '去设计库改规范', exact: true }).click();
  assert.equal(await page.evaluate(() => window.__library), 1);
  await input.fill('内边距紧一点，圆角也小一点'); await input.press('Enter');
  await page.getByRole('button', { name: '打开 AI 设计', exact: true }).click();
  const details = page.getByRole('region', { name: 'AI 页面设计', exact: true }); await details.waitFor();
  assert.equal(posted.componentSpec, 'card'); assert.equal(posted.scope, 'selection');
  const skipped = details.getByRole('region', { name: '已跳过的要求', exact: true });
  await skipped.getByText('已跳过 · 1 项', { exact: true }).waitFor();
  await skipped.getByText('圆角：规范固定为 --card-radius', { exact: true }).waitFor();
  await details.getByText('规范限制 · 未生成', { exact: false }).first().waitFor();
  assert.equal(await details.getByRole('button', { name: '应用到源码并复测', exact: true }).count(), 0);
});
