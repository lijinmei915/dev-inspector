import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {loadGeneration} from './helpers/load-generation.mjs';
const {createPreview}=await loadGeneration('preview');
test('candidate selection bridge binds a unique native child and rejects repeated instances',async t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-preview-selection-'))),repo=path.resolve(import.meta.dirname,'..');
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="root"></div><script type="module" src="/page.tsx"></script>');
 fs.writeFileSync(path.join(root,'parts.tsx'),`export function Custom(){return <button data-component="Button"><span data-slot="label">绑定子项</span></button>}export function Unknown(){return <section data-component="Unknown">不可扩大</section>}`);
 const file=path.join(root,'page.tsx'),code=`import {Custom,Unknown} from './parts';import {createRoot} from 'react-dom/client';createRoot(document.getElementById('root')!).render(<main><Custom/><Unknown/><button>选择我</button>{[1,2].map(i=><p key={i}>重复 {i}</p>)}</main>)`;fs.writeFileSync(file,code);
 let previewUrl='';const harness=createServer((_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<iframe src="${previewUrl}"></iframe><output id="result"></output><script>addEventListener('message',e=>{if(e.data.type==='di-generation-selection')document.querySelector('output').textContent=JSON.stringify(e.data.selection)});document.querySelector('iframe').onload=()=>document.querySelector('iframe').contentWindow.postMessage({type:'di-generation-select',enabled:true},'*')</script>`)});
 await new Promise(resolve=>harness.listen(0,'127.0.0.1',resolve));t.after(async()=>{harness.closeAllConnections();await new Promise(resolve=>harness.close(resolve))});const hostUrl=`http://127.0.0.1:${harness.address().port}/`;
 const preview=await createPreview({target:{url:hostUrl,rootSelector:'#root'},bindings:[{id:'custom',component:'Custom',label:'组件绑定',selector:'#root [data-component="Button"]'},{id:'root',component:'main',label:'页面绑定',selector:'#root'}],previewConfig:()=>({root,logLevel:'silent',esbuild:{jsx:'automatic'},server:{fs:{allow:[root,repo]}}})},{[file]:code});previewUrl=preview.url;
 assert.ok(preview.server.config.cacheDir.includes('/.dev-inspector/preview-cache/'));
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await preview.server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage();
 // This parent document is part of the isolated test harness, never the user's browser.
 await page.goto(hostUrl);
 const frame=page.frameLocator('iframe');await frame.getByRole('button',{name:'选择我',exact:true}).click();
 await page.locator('output').filter({hasText:'nodeId'}).waitFor();const selection=JSON.parse(await page.locator('output').innerText());assert.equal(selection.label,'button');
 await frame.getByText('重复 1',{exact:true}).click();await page.waitForTimeout(100);assert.equal(await page.locator('output').innerText(),JSON.stringify(selection));
 await frame.getByText('绑定子项',{exact:true}).click();await page.locator('output').filter({hasText:'组件绑定'}).waitFor();const bound=await page.locator('output').innerText();
 await frame.getByText('不可扩大',{exact:true}).click();await page.waitForTimeout(100);assert.equal(await page.locator('output').innerText(),bound);
});
