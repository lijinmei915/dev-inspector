import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createServer} from 'vite';import {chromium} from 'playwright';

test('shared object: chip note shows impact, candidate needs impact confirmation before apply', {timeout:45000}, async t=>{
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-ownership-ui-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const module=(name)=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {useState} from 'react';import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${module('DevInspectorProvider')};import {GenerationWorkbench} from ${module('GenerationWorkbench')};import ${module('dev-inspector.css')};
 function App(){const [selected,setSelected]=useState<Element>(),[editing,setEditing]=useState(true);const pick=(event:{currentTarget:Element})=>setSelected(event.currentTarget);return <DevInspectorProvider><div id="host"><nav id="nav"><a href="#" onClick={event=>{event.preventDefault();pick(event)}}>客户地址</a></nav><button data-di-source="button1" data-di-source-revision="r1" onClick={pick}>宿主按钮</button></div><GenerationWorkbench endpoint="/__dev/generation" selected={selected} editing={editing} onEditingChange={setEditing} onClearSelection={()=>setSelected(undefined)}/></DevInspectorProvider>};createRoot(document.getElementById('app')!).render(<App/>);`);
 const shared={id:'menu',label:'主导航',file:'src/menu.ts',mode:'config',affectedPages:['src/pages/contacts.tsx','src/pages/customers.tsx']};
 let posted,applied,entries=[];
 const caps=()=>({protocolVersion:2,configured:true,model:'engineering-fixture',token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'}],
  index:{revision:'r1',nodes:[{id:'button1',selector:'[data-di-source="button1"]',component:'button',label:'button'}],bindings:[],shared:[{...shared,nodeId:'shared:menu',selector:'#nav',ownership:'shared'}],external:[]}});
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'ownership-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  if(!req.url?.startsWith('/__dev/generation/'))return next();res.setHeader('Content-Type','application/json');
  if(req.url.endsWith('/capabilities')){res.end(JSON.stringify(caps()));return}
  if(req.method==='POST'){let body='';for await(const part of req)body+=part;
   if(req.url.endsWith('/tasks')){posted=JSON.parse(body);entries=[{schemaVersion:2,id:'candidate',createdAt:new Date().toISOString(),status:'review',model:'fixture',request:posted,adapter:null,before:{},shared,
     checks:[{name:'候选 TypeScript 检查',required:true,status:'passed',detail:'fixture'},{name:'受影响页面类型检查',required:true,status:'passed',detail:'2 个受影响页面文件全部通过'}],attempts:[]}];res.end(JSON.stringify(entries[0]));return}
   if(req.url.endsWith('/apply')){applied=JSON.parse(body);entries[0].status='applied';res.end(JSON.stringify(entries[0]));return}
  }
  res.end(JSON.stringify(entries));
 })}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(10000);await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'});
 await page.getByText('客户地址',{exact:true}).click();
 await bar.getByText('共享对象，来自 src/menu.ts，会影响 2 个页面文件；生成后需检查并确认影响面。',{exact:true}).waitFor();
 const input=bar.getByRole('textbox',{name:'描述设计修改',exact:true});await input.fill('客户地址改名为收货地址');await input.press('Enter');
 await page.getByRole('button',{name:'打开 AI 设计',exact:true}).click();
 const details=page.getByRole('region',{name:'AI 页面设计',exact:true});await details.waitFor();
 assert.equal(posted.scope,'selection');assert.equal(posted.selection.nodeId,'shared:menu');assert.equal(posted.selection.selector,'#nav');
 const impact=details.getByRole('region',{name:'共享改动影响面',exact:true});
 await impact.getByText('影响面 · 2 个页面文件',{exact:true}).waitFor();await impact.getByText('受影响页面类型检查已通过。',{exact:true}).waitFor();
 const apply=details.getByRole('button',{name:'应用到源码并复测',exact:true});
 assert.equal(await apply.isEnabled(),false);assert.equal(await apply.getAttribute('title'),'请先确认共享改动的影响面');
 assert.equal(await details.getByRole('button',{name:'继续修改此候选',exact:true}).count(),0);
 await impact.getByRole('checkbox',{name:'已确认这 2 个页面文件都会改变'}).check();
 assert.ok(await apply.isEnabled());await apply.click();
 while(!applied)await new Promise(resolve=>setTimeout(resolve,50));
 assert.deepEqual(applied,{confirmedImpact:true});
});

test('inspector session: shared chip tag, declared external source names its owner in the note and handoff text', {timeout:45000}, async t=>{
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-ownership-session-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const source=name=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${source('DevInspectorProvider')};import DevInspector from ${source('DevInspector')};createRoot(document.getElementById('app')!).render(<DevInspectorProvider config={{generationEndpoint:'/__dev/generation'}}><main id="host" style={{padding:80}}><nav id="nav"><a id="nav-link" href="#" onClick={event=>event.preventDefault()}>客户地址</a></nav><aside id="ext" style={{marginTop:120}}><a id="ext-link" href="#" onClick={event=>event.preventDefault()}>外部菜单</a></aside><section id="plain" style={{marginTop:120}}>未登记区域</section></main><DevInspector/></DevInspectorProvider>);`);
 const capabilities={protocolVersion:2,configured:true,model:'fixture',token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'}],
  index:{revision:'r1',nodes:[],bindings:[],shared:[{id:'menu',nodeId:'shared:menu',label:'主导航',selector:'#nav',file:'src/menu.ts',mode:'config',affectedPages:['src/pages/a.tsx'],ownership:'shared'}],external:[{selector:'#ext',kind:'api',where:'/api/menus',ownership:'external'}]}};
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'ownership-session',configureServer(server){server.middlewares.use((req,res,next)=>{
   if(!req.url?.startsWith('/__dev/'))return next();res.setHeader('Content-Type','application/json');
   res.end(JSON.stringify(req.url.endsWith('/capabilities')?capabilities:[]));
 })}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800},permissions:['clipboard-read','clipboard-write']});page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'});
 await page.locator('#nav-link').click();
 await bar.locator('.di-design-chip__tag[data-kind="shared"]').getByText('共享',{exact:true}).waitFor();
 await bar.getByText(/共享对象，来自 src\/menu\.ts，会影响 1 个页面文件/).waitFor();
 await page.locator('#plain').click();
 await bar.getByText('无法定位该对象的独立源码。仍可记录要求，交给外部 AI。',{exact:true}).waitFor();
 await page.locator('#ext-link').click();
 await bar.locator('.di-design-chip__tag').getByText('仅记录',{exact:true}).waitFor();
 await bar.getByText('该对象来自后端接口 /api/menus，仍可记录要求，交给外部 AI。',{exact:true}).waitFor();
 await bar.getByRole('textbox',{name:'描述设计修改'}).fill('菜单改名');
 await bar.getByRole('button',{name:'交给外部 AI',exact:true}).first().click();
 await page.waitForFunction(async()=>(await navigator.clipboard.readText()).includes('来源说明'));
 const text=await page.evaluate(()=>navigator.clipboard.readText());
 assert.match(text,/来源说明：.*来自后端接口 \/api\/menus，需在该处修改，不要改当前页面源码。/);
 assert.doesNotMatch(text,/来源说明：.*客户地址/);
 assert.deepEqual(errors,[]);
});
