import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createServer} from 'vite';import {chromium} from 'playwright';


test('floating design toolbar keeps host scope, rejects stale selection and sends the existing candidate protocol', {timeout:30000}, async t=>{
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-toolbar-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const module=(name)=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {useState} from 'react';import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${module('DevInspectorProvider')};import {GenerationWorkbench} from ${module('GenerationWorkbench')};import ${module('dev-inspector.css')};
 function App(){const [selected,setSelected]=useState<Element>(),[editing,setEditing]=useState(true);return <DevInspectorProvider><div id="host"><button data-di-source="button1" data-di-source-revision="r1" onClick={event=>{if(editing)setSelected(event.currentTarget)}}>宿主按钮</button><div data-di-source="other" data-di-source-revision="r1" onClick={event=>{if(editing)setSelected(event.currentTarget)}}>其他区域</div></div><GenerationWorkbench endpoint="/__dev/generation" selected={selected} editing={editing} onEditingChange={value=>{setEditing(value);if(!value)setSelected(undefined)}} onClearSelection={()=>setSelected(undefined)}/></DevInspectorProvider>};createRoot(document.getElementById('app')!).render(<App/>);`);
 let revision='r1',configured=true,posted,entries=[],reads=0,lastOperation='',reachable=true,responseStatus='review',postCalls=0;
 const caps=()=>({protocolVersion:2,configured,model:'engineering-fixture',token:'fixture',baseRevision:revision,target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'},{id:'arcloom',label:'项目9 Arcloom'}],index:{revision,nodes:[{id:'button1',selector:'[data-di-source="button1"]',component:'button',label:'button'}],bindings:[]}});
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'toolbar-fixture',configureServer(server){server.middlewares.use(async(req,res,next)=>{
  if(!req.url?.startsWith('/__dev/generation/'))return next();res.setHeader('Content-Type','application/json');
  if(req.url.endsWith('/capabilities')){reads++;if(!reachable){res.statusCode=503;res.end(JSON.stringify({error:'fixture 连接中断'}));return}res.end(JSON.stringify(caps()));return}
  if(req.method==='POST'){postCalls++;let body='';for await(const part of req)body+=part;
   if(req.url.endsWith('/tasks')){posted=JSON.parse(body);entries=[{schemaVersion:2,id:'candidate',status:responseStatus,model:'fixture',request:posted,adapter:null,before:{},checks:[{name:'fixture',required:true,status:'passed',detail:'fixture only'}],attempts:[]}];res.end(JSON.stringify(entries[0]));return}
   if(req.url.endsWith('/undo')){lastOperation=req.url;entries[0].status='reverted';res.end(JSON.stringify(entries[0]));return}
  }
  res.end(JSON.stringify(entries));
 })}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(10000);await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'});
 assert.equal(await bar.getByRole('group',{name:'修改范围',exact:true}).count(),0);
 assert.match(await bar.getByRole('textbox',{name:'描述设计修改'}).getAttribute('aria-description'),/当前范围：当前整页/);
 const send=bar.getByRole('button',{name:'生成候选',exact:true});
 const sendStyle=()=>send.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,opacity:s.opacity,cursor:s.cursor,shadow:s.boxShadow,outline:s.outlineStyle,focused:el.matches(':focus-visible')};});
 assert.equal(await send.getAttribute('title'),'请先描述想要的页面或修改');
 const disabledStyle=await sendStyle();await send.hover();await page.waitForTimeout(160);assert.deepEqual(await sendStyle(),disabledStyle);assert.equal(disabledStyle.cursor,'not-allowed');
 assert.equal(disabledStyle.opacity,'0.5');assert.equal(disabledStyle.shadow,'none');
 const input=bar.getByRole('textbox',{name:'描述设计修改',exact:true});
 await input.fill('只改所选按钮文案');
 await page.mouse.move(0,0);await page.waitForTimeout(160);const normalStyle=await sendStyle();
 await send.hover();await page.waitForTimeout(160);const hoverStyle=await sendStyle();assert.notEqual(hoverStyle.background,normalStyle.background);
 await page.mouse.down();await page.waitForTimeout(160);assert.notEqual((await sendStyle()).background,hoverStyle.background);await page.mouse.move(0,0);await page.mouse.up();assert.equal(postCalls,0);
 assert.equal(await bar.getByRole('button',{name:'历史',exact:true}).count(),0);assert.equal(await bar.locator('.di-design-status').count(),0);
 await bar.getByRole('button',{name:'更多操作',exact:true}).focus();await page.keyboard.press('Tab');assert.equal((await sendStyle()).focused,true);assert.equal((await sendStyle()).outline,'solid');
 const compactBox=await bar.boundingBox();assert.ok(compactBox.height>=48&&compactBox.height<=56,`compact height ${compactBox.height}`);
 assert.equal(await bar.getByRole('combobox').count(),0);
 await input.fill('第一行\n第二行\n第三行\n第四行\n第五行');
 assert.ok(await bar.evaluate(el=>el.classList.contains('di-design-toolbar--multiline')));assert.ok(await input.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
 assert.equal(await bar.locator('.di-design-prompt-meta').textContent(),'Shift + 回车换行');assert.equal(await bar.getByRole('button',{name:'展开输入框'}).count(),0);
 await input.fill(Array.from({length:9},(_,i)=>`第${i+1}行`).join('\n'));
 const cappedHeight=(await bar.boundingBox()).height;assert.ok(cappedHeight<=230,`capped height ${cappedHeight}`);assert.ok(await input.evaluate(el=>el.scrollHeight>el.clientHeight));
 assert.equal(await bar.locator('.di-design-prompt-meta').textContent(),'9 行');
 await bar.getByRole('button',{name:'展开输入框'}).click();assert.ok(await input.evaluate(el=>el.scrollHeight<=el.clientHeight+1));
 await page.keyboard.press('Escape');assert.equal(await bar.getByRole('button',{name:'展开输入框'}).count(),1);assert.ok(await input.evaluate(el=>document.activeElement===el));
 await input.fill('长'.repeat(9000));assert.equal(await bar.getAttribute('data-limit'),'near');assert.equal(await bar.locator('.di-design-prompt-meta').textContent(),'9,000 / 10,000');
 await input.fill('长'.repeat(10000));assert.equal(await bar.getAttribute('data-limit'),'full');assert.ok(await bar.locator('.di-design-send').isDisabled());
 await input.fill('只改所选按钮文案');assert.equal((await bar.boundingBox()).height,compactBox.height);
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();
 const emptyHistory=page.getByRole('region',{name:'设计历史',exact:true});await emptyHistory.getByText('还没有设计记录',{exact:true}).waitFor();
 assert.equal(await emptyHistory.getByRole('textbox').count(),0);assert.equal(await page.getByRole('region',{name:'AI 页面设计',exact:true}).count(),0);
 const emptyBox=await emptyHistory.boundingBox();assert.equal(emptyBox.width,360);assert.ok(emptyBox.height<220);
 await emptyHistory.getByRole('button',{name:'关闭历史',exact:true}).click();

 assert.equal(await bar.getByRole('button',{name:'描述修改',exact:true}).count(),0);
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();
 const more=bar.getByRole('group',{name:'更多设计操作'});
 for(const name of ['修改设计','局部补充','从空白生成','整页重生成','允许调整配色','保持配色','交给外部 AI','使用模型生成候选','撤销本次应用','收起工具条']) assert.equal(await more.getByRole('button',{name,exact:true}).count(),0,name);
 assert.equal(await more.getByRole('combobox').count(),0);
 assert.equal(await more.getByRole('button',{name:'历史',exact:true}).locator('svg').count(),0,'menu items carry no leading icons');
 await more.getByRole('button',{name:/^设计系统/}).click();const systems=bar.getByRole('group',{name:'设计系统',exact:true});
 assert.equal(await systems.getByRole('button',{name:'不选',exact:true}).getAttribute('aria-pressed'),'true');
 await systems.getByRole('button',{name:'项目9 Arcloom',exact:true}).click();assert.match(await more.getByRole('button',{name:/^设计系统/}).innerText(),/项目9 Arcloom/);
 await more.getByRole('button',{name:/^设计系统/}).click();await systems.waitFor();assert.equal(await systems.getByRole('button',{name:'项目9 Arcloom',exact:true}).evaluate(button=>document.activeElement===button),true);await page.keyboard.press('Escape');await more.waitFor();assert.equal(await systems.count(),0);
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();
 assert.equal(await page.getByRole('region',{name:'AI 页面设计',exact:true}).count(),0);
 await page.getByRole('button',{name:'宿主按钮',exact:true}).click();
 await bar.getByText('按钮',{exact:true}).waitFor();assert.ok(await bar.getByRole('button',{name:'生成候选',exact:true}).isEnabled());
 const prior=reads;revision='r2';while(reads===prior)await new Promise(resolve=>setTimeout(resolve,50));
 await bar.getByText('选区已过期，请重新选择',{exact:true}).waitFor();assert.equal(await send.getAttribute('title'),'选区已过期，请重新选择元素');assert.equal(await bar.getByRole('button',{name:'生成候选',exact:true}).isEnabled(),false);
 revision='r1';while(reads<prior+2)await new Promise(resolve=>setTimeout(resolve,50));
 await bar.getByText('按钮',{exact:true}).waitFor();
 await input.dispatchEvent('keydown',{key:'Enter',isComposing:true});
 assert.equal(postCalls,0);
 await input.press('Shift+Enter');assert.match(await input.inputValue(),/\n$/);
 await input.fill('只改所选按钮文案');await input.press('Enter');
 await page.getByRole('button',{name:'打开 AI 设计',exact:true}).click();
 await page.getByRole('region',{name:'AI 页面设计',exact:true}).waitFor();assert.equal(posted.scope,'selection');assert.equal(posted.selection.nodeId,'button1');assert.equal(posted.baseRevision,'r1');assert.equal(posted.systemId,'arcloom');assert.equal(posted.keepColors,true);assert.equal(posted.action,'modify');
 assert.ok(await page.getByRole('button',{name:'应用到源码并复测',exact:true}).isEnabled());
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();
 await page.getByRole('button',{name:'宿主按钮',exact:true}).click();await bar.getByRole('button',{name:'清除选区，返回整页',exact:true}).click();await bar.getByRole('group',{name:'修改范围',exact:true}).waitFor({state:'hidden'});
 assert.equal(await bar.getByRole('button',{name:'清除选区，返回整页',exact:true}).count(),0);
 assert.equal(await bar.getByRole('group',{name:'修改范围',exact:true}).getByRole('button').count(),0);
 assert.equal(await bar.getByRole('textbox',{name:'描述设计修改',exact:true}).inputValue(),'只改所选按钮文案');
 assert.equal(await input.evaluate(element=>document.activeElement===element),true);
 await page.getByText('其他区域',{exact:true}).click();await bar.getByText('暂不支持该选区',{exact:true}).waitFor();assert.equal(await bar.getByRole('button',{name:'生成候选',exact:true}).isEnabled(),false);
 entries=[{schemaVersion:2,id:'applied-task',status:'applied',appliedRevision:'older-version',model:'fixture',request:{prompt:'已应用的任务'},adapter:null,before:{},checks:[],attempts:[]}];
 let readCount=reads;while(reads===readCount)await new Promise(resolve=>setTimeout(resolve,50));
 const box=await bar.boundingBox();assert.ok(box.x>=0&&box.x+box.width<=1280&&box.y+box.height<=800);
 reachable=false;await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('group',{name:'更多设计操作'}).getByText('服务连接失败',{exact:true}).waitFor();assert.ok(await bar.getByRole('button',{name:'重试',exact:true}).isVisible());assert.equal(await bar.getByRole('button',{name:'更多操作',exact:true}).getAttribute('aria-description'),'服务连接失败');assert.equal(await bar.getByRole('button',{name:'生成候选',exact:true}).isEnabled(),false);
 await bar.getByRole('button',{name:'重试',exact:true}).click();await bar.getByText('重试未成功 · 请确认本地服务已启动',{exact:true}).waitFor();
 assert.doesNotMatch(await bar.innerText(),/Error:|fixture/);
 await bar.getByRole('button',{name:'模型设置',exact:true}).click();
 const settingsDialog=page.getByRole('dialog',{name:'模型设置',exact:true});await settingsDialog.locator('.di-model-pill--err').getByText('重试未成功 · 请确认本地服务已启动',{exact:true}).waitFor();const diagnostics=settingsDialog.locator('.di-generation-diagnostics');await diagnostics.locator('summary').click();try { await diagnostics.getByText('Error: fixture 连接中断',{exact:true}).waitFor(); } catch(error) { console.error('diagnostic snapshot',await diagnostics.evaluate(el=>({html:el.outerHTML,rect:el.getBoundingClientRect().toJSON()})));throw error; }
 reachable=true;const beforeRetry=postCalls;await settingsDialog.getByRole('button',{name:'重试连接',exact:true}).click();await settingsDialog.locator('.di-model-pill--err').waitFor({state:'hidden'});assert.equal(postCalls,beforeRetry);
 await page.getByRole('button',{name:'关闭模型设置',exact:true}).click();
 responseStatus='generating';
 await input.press('Enter');
 const ball=page.getByRole('button',{name:'打开 AI 设计',exact:true});
 await ball.waitFor();
 assert.equal(await bar.count(),0);
 assert.equal(await ball.getAttribute('aria-description'),'生成中');
 await page.emulateMedia({reducedMotion:'reduce'});
 assert.equal(await ball.locator('svg').evaluate(el=>getComputedStyle(el).animationName),'none');
 entries[0].status='review';
 await page.waitForFunction(()=>document.querySelector('.di-trigger--design')?.getAttribute('aria-description')==='候选就绪');
 await ball.click();
 await page.getByRole('region',{name:'AI 页面设计',exact:true}).waitFor();
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();
 configured=false;entries=[];
 await page.waitForFunction(()=>document.querySelector('.di-design-send')?.getAttribute('title')==='请先在模型设置中配置模型');
 assert.ok(await send.isDisabled());
 assert.equal(await input.inputValue(),'只改所选按钮文案');
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'模型设置',exact:true}).click();
 const settings=page.getByRole('dialog',{name:'模型设置',exact:true});await settings.waitFor();assert.equal(await settings.getByRole('textbox',{name:'API 地址',exact:true}).count(),1);assert.equal(await settings.getByText('模型待配置',{exact:true}).count(),1);assert.ok(await settings.getByRole('button',{name:'保存并启用',exact:true}).isDisabled());assert.equal(await settings.getByRole('textbox',{name:'描述设计修改',exact:true}).count(),0);
 await page.getByRole('button',{name:'关闭模型设置',exact:true}).click();
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'更多操作',exact:true}).press('Escape');assert.equal(await bar.getByRole('group',{name:'更多设计操作',exact:true}).count(),0);
});

test('empty host typography catalogs keep the inspector and floating toolbar mounted', {timeout:30000},async t=>{
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-toolbar-empty-theme-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const source=(name)=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${source('DevInspectorProvider')};import DevInspector from ${source('DevInspector')};import ${source('dev-inspector.css')};createRoot(document.getElementById('app')!).render(<DevInspectorProvider config={{generationEndpoint:'/__dev/generation',tokens:{fontWeightOptions:[],fontSizeOptions:[],typographyStyles:[],typographyTokens:[]}}}><div id="host"><p data-di-source="text1" data-di-source-revision="r1">无预设的正文</p></div><DevInspector/></DevInspectorProvider>);`);
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'empty-theme-api',configureServer(server){server.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/__dev/generation/'))return next();res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.endsWith('/capabilities')?{protocolVersion:2,configured:false,token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'}],index:{revision:'r1',nodes:[{id:'text1',selector:'[data-di-source="text1"]',component:'p',label:'p'}],bindings:[]}}:[]))})}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage();page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'});await page.getByText('无预设的正文',{exact:true}).click();await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();
 const weight=page.locator('.di-typography-control--weight');await weight.waitFor();assert.match(await weight.innerText(),/自定义/);assert.match(await weight.innerText(),/400/);assert.deepEqual(errors,[]);assert.ok(await bar.isVisible());
});

test('design history lists actual tasks and opens read-only results separately from settings', {timeout:30000},async t=>{
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-history-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const source=name=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${source('DevInspectorProvider')};import {GenerationWorkbench} from ${source('GenerationWorkbench')};import ${source('dev-inspector.css')};createRoot(document.getElementById('app')!).render(<DevInspectorProvider><GenerationWorkbench endpoint="/__dev/generation" editing={true} onEditingChange={()=>{}} onClearSelection={()=>{}}/></DevInspectorProvider>);`);
 const entry=(id,status,prompt,hour,extra={})=>({schemaVersion:2,id,status,createdAt:`2026-10-24T${hour}:00:00Z`,model:'engineering-fixture',request:{prompt,scope:'selection',selection:{label:'button'},systemId:'arcloom',action:'modify'},adapter:null,before:{},checks:[{name:'类型检查',required:true,status:status==='failed'?'failed':'passed',detail:'fixture only'}],attempts:[],...extra});
 const entries=[entry('failed','failed','错误属性导致检查失败','10',{error:'组件属性不存在',request:{prompt:'错误属性导致检查失败',scope:'page',systemId:'arcloom',action:'modify',keepColors:true,baseRevision:'r1'},checks:[{name:'保持配色',required:true,status:'failed',detail:'fixture only'}]}),entry('current','applied','当前紧凑表格','12',{appliedRevision:'r1'}),entry('review','review','按钮改文案','11'),entry('older','applied','旧的配色修改','09',{appliedRevision:'r0'}),entry('cancelled','cancelled','取消的布局修改','08')];
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'history-api',configureServer(server){server.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/__dev/generation/'))return next();res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.endsWith('/capabilities')?{protocolVersion:2,configured:true,model:'engineering-fixture',token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#app'},systems:[{id:'none',label:'不选设计系统'},{id:'arcloom',label:'项目9 Arcloom'}],index:{revision:'r1',nodes:[],bindings:[]}}:entries))})}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(10000);await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'}),history=page.getByRole('region',{name:'设计历史',exact:true}),details=page.getByRole('region',{name:'AI 页面设计',exact:true});
 await bar.getByRole('textbox',{name:'描述设计修改',exact:true}).fill('尚未发送的草稿');
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();await history.getByText('当前已应用',{exact:true}).waitFor();
 assert.equal(await history.getByRole('textbox').count(),0);assert.equal(await details.count(),0);assert.equal(await history.getByRole('listitem').count(),5);
 const rows=await history.getByRole('listitem').allTextContents();assert.match(rows[0],/当前紧凑表格/);assert.match(rows[0],/当前已应用/);assert.match(rows[1],/按钮改文案.*候选待应用/);assert.match(rows[2],/错误属性.*未通过 · 保持配色/);assert.match(rows[3],/旧的配色.*曾应用/);assert.match(rows[4],/已取消/);assert.doesNotMatch(rows.join(''),/查看候选|查看原因|查看对比|当前整页 ·/);
 assert.equal(await history.getByRole('heading',{name:'10月24日',exact:true}).count(),1);assert.equal(await history.getByRole('group',{name:'记录来源'}).count(),0);
 await history.getByRole('listitem').first().getByRole('button').focus();await page.keyboard.press('ArrowDown');assert.equal(await history.getByRole('listitem').nth(1).getByRole('button').evaluate(button=>document.activeElement===button),true);assert.match(rows[1],/按钮/);assert.doesNotMatch(rows.join(''),/时间未记录/);
 let box=await history.boundingBox();assert.ok(box.width===360&&box.height<=480&&box.x>=0&&box.y>=0&&box.x+box.width<=1280&&box.y+box.height<=800);
 await history.getByRole('button',{name:/错误属性导致检查失败/}).click();await details.getByRole('alert').getByText('组件属性不存在',{exact:true}).waitFor();assert.equal(await details.getByRole('textbox').count(),0);assert.equal(await details.getByRole('button',{name:'应用到源码并复测',exact:true}).count(),0);assert.ok(await details.getByRole('button',{name:'允许调整配色并重新生成',exact:true}).isEnabled());
 assert.equal(await bar.getByRole('textbox',{name:'描述设计修改',exact:true}).inputValue(),'尚未发送的草稿');
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();
 await history.getByRole('button',{name:/旧的配色修改/}).click();assert.equal(await details.getByRole('button',{name:'撤销本次应用',exact:true}).isEnabled(),false);
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();await history.getByRole('button',{name:/当前紧凑表格/}).click();assert.ok(await details.getByRole('button',{name:'撤销本次应用',exact:true}).isEnabled());
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();await history.getByRole('button',{name:/按钮改文案/}).click();
 await details.getByRole('button',{name:'继续修改此候选',exact:true}).click();assert.equal(await details.count(),0);assert.equal(await bar.getByRole('textbox',{name:'描述设计修改',exact:true}).inputValue(),'');await bar.getByRole('button',{name:'更多操作',exact:true}).click();assert.match(await bar.getByRole('button',{name:/^设计系统/}).innerText(),/项目9 Arcloom/);await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByText('当前整页 · 基于候选',{exact:true}).waitFor();
 await page.setViewportSize({width:1440,height:900});assert.ok((await bar.boundingBox()).height<=56);await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();box=await history.boundingBox();assert.ok(box.y>=0&&box.x+box.width<=1440&&box.y+box.height<=900);
 await history.getByRole('button',{name:'关闭历史',exact:true}).press('Escape');assert.equal(await history.count(),0);assert.equal(await bar.getByRole('button',{name:'更多操作',exact:true}).evaluate(button=>document.activeElement===button),true);
});

test('unified session retains per-object notes and exact edits, hands off without a model, and guards automatic scope', {timeout:45000}, async t => {
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-unified-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const source=name=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${source('DevInspectorProvider')};import DevInspector from ${source('DevInspector')};createRoot(document.getElementById('app')!).render(<DevInspectorProvider config={{generationEndpoint:'/__dev/generation',designTaskEndpoint:'/__dev/design-tasks'}}><main id="host" style={{padding:80}}><button id="first" onClick={event=>{event.currentTarget.dataset.clicked=String(Number(event.currentTarget.dataset.clicked||0)+1)}} data-component="Button" data-di-name="主操作" data-di-source="button1" data-di-source-revision="r1">新增客户</button><section id="second" style={{marginTop:80, marginBottom:100}} data-di-name="侧栏" data-di-source="section1" data-di-source-revision="r1">其他区域</section><table id="customers" data-di-name="客户表格"><thead className="bg-card"><tr><th>客户名称</th></tr></thead><tbody><tr className="bg-card"><td className="bg-card"><span>青禾商贸</span></td></tr></tbody></table></main><DevInspector/></DevInspectorProvider>);`);
 let configured=false,posted,generated,saveFails=false;
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'unified-api',configureServer(server){server.middlewares.use(async(req,res,next)=>{
   if(!req.url?.startsWith('/__dev/'))return next();res.setHeader('Content-Type','application/json');
   if(req.method==='POST'){let raw='';for await(const chunk of req)raw+=chunk;const body=JSON.parse(raw);
     if(req.url==='/__dev/generation/connection/models'){res.end(JSON.stringify({models:body.apiKey?['fixture','fixture-pro']:[]}));return;}
     if(req.url==='/__dev/generation/connection/test'){res.end(JSON.stringify({ok:true,model:body.model}));return;}
     if(req.url==='/__dev/generation/connection'){configured=true;res.end(JSON.stringify({hasKey:true}));return;}
     if(req.url==='/__dev/design-tasks'){if(saveFails){res.statusCode=500;res.end(JSON.stringify({error:'fixture save failure'}));return;}posted=body;res.end(JSON.stringify({id:'manual-1'}));return;}
     if(req.url==='/__dev/generation/tasks'){generated=body;res.end(JSON.stringify({id:'auto-1',status:'review',checks:[],attempts:[],request:body,model:'fixture',before:{}}));return;}
   }
   if(req.url==='/__dev/generation/connection'){res.end(JSON.stringify({name:'测试连接',apiBase:'',model:'',hasKey:false}));return;}
   if(req.url==='/__dev/design-tasks'){res.end(JSON.stringify(posted?[{id:'manual-1',status:'pending',createdAt:new Date().toISOString(),page:'',prompt:posted.prompt,targets:posted.targets.map(target=>({selector:target.selector,targetLabel:target.targetLabel,scopeLabel:target.scopeLabel})),guidance:{source:'fixture',revision:'r1',constraints:[],acceptance:[]},baseline:posted.baseline,sourceFile:'',beforeSource:'',feedback:[]}]:[]));return;}
   res.end(JSON.stringify(req.url.endsWith('/capabilities')?{protocolVersion:2,configured,token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'}],index:{revision:'r1',nodes:[{id:'button1',selector:'[data-di-source="button1"]',component:'Button',label:'button'},{id:'section1',selector:'[data-di-source="section1"]',component:'Button',label:'section'}],bindings:[{id:'table',nodeId:'table-call',selector:'#customers',label:'客户表格',reason:''}]}}:[]));
 })}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800},permissions:['clipboard-read','clipboard-write']});page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'}),input=bar.getByRole('textbox',{name:'描述设计修改'}),send=bar.getByRole('button',{name:'生成候选',exact:true});
 assert.equal(await input.count(),0);
 await bar.getByRole('button', { name: '更多操作', exact: true }).click(); await bar.getByRole('button', { name: '整页修改…', exact: true }).click();
 assert.ok(await bar.getByRole('button',{name:'生成候选',exact:true}).isDisabled());
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'模型设置',exact:true}).click();
 const settings=page.getByRole('dialog',{name:'模型设置',exact:true});
 await settings.getByLabel('API 地址',{exact:true}).fill('http://127.0.0.1:9999/v1');
 await settings.getByLabel('API Key',{exact:true}).fill('fixture-browser-key');
 const modelField=settings.getByRole('combobox',{name:'模型名称'});await modelField.click();
 await settings.getByRole('option',{name:'fixture-pro'}).waitFor();await settings.getByText('已获取 2 个模型，可选择或输入搜索。',{exact:true}).waitFor();
 await modelField.press('ArrowDown');await modelField.press('Enter');assert.equal(await modelField.inputValue(),'fixture');assert.equal(await modelField.getAttribute('aria-expanded'),'false');
 await modelField.fill('VV');await settings.getByText('列表里没有「VV」，确认名称无误再保存。',{exact:true}).waitFor();
 await modelField.fill('pro');assert.equal(await settings.getByRole('option').count(),1);await modelField.press('Escape');assert.equal(await settings.count(),1);assert.equal(await modelField.getAttribute('aria-expanded'),'false');
 await modelField.fill('fixture');await modelField.press('Escape');
 await settings.getByRole('button',{name:'测试连接',exact:true}).click();await settings.getByText('连接成功：fixture。配置尚未保存。',{exact:true}).waitFor();assert.equal(await settings.getByRole('button',{name:'重新测试',exact:true}).count(),1);
 await settings.getByRole('button',{name:'保存并启用',exact:true}).click();await settings.getByText('连接已保存并启用',{exact:true}).waitFor();
 assert.equal(await settings.getByLabel('API Key',{exact:true}).inputValue(),'');await settings.getByText('已保存',{exact:true}).waitFor();
 await page.keyboard.press('Escape');await settings.waitFor({state:'detached'});await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='更多操作');
 await input.fill('测试请求');assert.equal(await bar.getByRole('button',{name:'生成候选',exact:true}).isEnabled(),true);await input.fill('');
 configured=false;
 await page.waitForFunction(()=>document.querySelector('.di-design-send')?.getAttribute('title')==='请先在模型设置中配置模型');assert.ok(await send.isDisabled());assert.equal(await page.locator('.di-task-launch').count(),0);
 assert.equal(await bar.getByRole('button',{name:'切换到浏览'}).count(),1);
 assert.equal(await input.getAttribute('placeholder'), '描述整页想怎么修改…');
 await input.fill('整页紧凑一点');assert.equal(await bar.getByRole('group',{name:'修改范围'}).count(),0);
 await page.locator('#first').click();assert.equal(await page.locator('#first').getAttribute('data-clicked'),null);assert.equal(await input.inputValue(),'');
 // A non-empty page draft stays visible after clearing the selection.
 await input.press('Escape');assert.equal(await input.inputValue(),'整页紧凑一点');assert.equal(await bar.count(),1);await input.fill('');
 // An empty page prompt returns to the pill; the pill reopens it from the more menu.
 await input.press('Escape');assert.equal(await input.count(),0);assert.equal(await bar.getByText('点选中',{exact:true}).count(),1);
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'整页修改…',exact:true}).click();
 assert.ok(await input.evaluate(el=>document.activeElement===el));
 await input.press('Escape');assert.equal(await input.count(),0);
 await page.keyboard.press('Escape');
 const launcher = page.getByRole('button',{name:'打开 AI 设计',exact:true});
 await launcher.waitFor();
 assert.equal(await bar.count(),0);
 await page.locator('#first').click();
 assert.equal(await page.locator('#first').getAttribute('data-clicked'),'1');
 assert.equal(await page.locator('.di-design-chip').count(),0);
 await launcher.press('Alt+i');
 await bar.waitFor();
 await page.locator('#first').click();await page.keyboard.press('Escape');await bar.getByRole('group',{name:'修改范围'}).waitFor({state:'hidden'});assert.equal(await bar.count(),1);
 await page.locator('#first').click();
 assert.equal(await page.locator('[data-di-panel-role="primary"]').count(),0);
 assert.match(await page.locator('.di-design-chip').getByRole('button',{name:/^选区层级：/}).getAttribute('aria-label'), /^选区层级：/);
 assert.equal(await bar.getByRole('group', { name: '修改范围' }).count(), 0);
 assert.equal(await bar.getByRole('button', { name: '调整', exact: true }).count(), 0);
 assert.equal(await input.getAttribute('placeholder'), '描述修改…');
 await bar.getByRole('button', { name: '更多操作', exact: true }).click();
 assert.equal(await bar.getByRole('button', { name: '调整', exact: true }).count(), 0);
 const selectionLabel = page.getByRole('button', { name: /^已选中.*打开属性面板/ });
 assert.equal(await selectionLabel.getAttribute('title'), '属性');assert.ok(await selectionLabel.isVisible());
 await selectionLabel.press('Enter');
 assert.equal(await selectionLabel.getAttribute('aria-expanded'), 'true');
 assert.equal(await bar.getByRole('group', { name: '更多设计操作' }).count(), 0);
 await input.fill('保持图标和点击行为');
 const panel=page.locator('[data-di-panel-role="primary"]');await panel.getByRole('textbox',{name:'文案',exact:true}).fill('添加客户');
 assert.equal(await page.locator('#first').innerText(),'添加客户');assert.equal(await panel.locator('.di-annotation-section').count(),0);assert.equal(await panel.getByRole('button',{name:'发送给AI',exact:true}).count(),0);
 await panel.getByRole('button',{name:'关闭面板'}).click();await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();assert.equal(await panel.getByRole('textbox',{name:'文案',exact:true}).inputValue(),'添加客户');await panel.getByRole('button',{name:'关闭面板'}).click();
 await page.locator('#second').click({position:{x:8,y:8}});assert.equal(await input.inputValue(),'');await input.fill('只调整这个区域的间距');assert.doesNotMatch(await bar.innerText(),/暂不支持该选区/);
 await page.locator('#first').click();assert.equal(await input.inputValue(),'保持图标和点击行为');
 await input.press('Escape');await page.keyboard.press('Escape');await page.getByRole('button',{name:'打开 AI 设计'}).click();
 assert.equal(await page.locator('#first').innerText(),'添加客户');await page.locator('#first').click();assert.equal(await input.inputValue(),'保持图标和点击行为');
 await bar.getByText('模型未配置',{exact:true}).waitFor();await bar.getByRole('button',{name:'去配置',exact:true}).waitFor();const basket=page.getByRole('region',{name:'本次修改清单'});
 // No handoff route: the toolbar and basket only name why the model can't run.
 assert.equal(await page.getByRole('button',{name:'交给外部 AI',exact:true}).count(),0);assert.equal(generated,undefined);
 await bar.getByRole('button',{name:'本次修改 · 2 处',exact:true}).click();await basket.waitFor();assert.equal(await basket.getByRole('button',{name:/^生成这/}).count(),0);
 assert.equal(await basket.getByRole('button',{name:'交给外部 AI',exact:true}).count(),0);assert.equal(await basket.getByText('任务文字',{exact:true}).count(),0);
 for(const viewport of [{width:1280,height:800},{width:1440,height:900}]) {await page.setViewportSize(viewport);for(const surface of [bar,basket]){const box=await surface.boundingBox();assert.ok(box.x>=0&&box.y>=0&&box.x+box.width<=viewport.width&&box.y+box.height<=viewport.height);}}
 await basket.getByRole('button',{name:'关闭修改清单',exact:true}).click();
 // Relay tasks saved earlier still appear in the history timeline.
 posted={prompt:'新增客户 改为 添加客户',targets:[{selector:'#first',targetLabel:'新增客户',scopeLabel:'当前元素'}]};
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await bar.getByRole('button',{name:'历史',exact:true}).click();const history=page.getByRole('region',{name:'设计历史',exact:true});
 await history.getByText('待 AI 执行',{exact:true}).waitFor();const relayRow=history.getByRole('listitem').first();assert.match(await relayRow.innerText(),/外部 AI · 人工回传/);
 assert.equal(await history.getByRole('heading',{name:'今天',exact:true}).count(),1);assert.equal(await history.getByRole('group',{name:'记录来源'}).count(),0);
 await bar.getByRole('button',{name:'更多操作',exact:true}).click();await history.waitFor({state:'hidden'});
 // Automatic execution keeps source validation and never silently expands the basket to the page.
 configured=true;
 const auto=bar.getByRole('button',{name:'生成候选',exact:true});await page.waitForFunction(()=>document.querySelector('.di-design-send')?.getAttribute('title')?.includes('清单包含其他对象'));assert.ok(await auto.isDisabled());
 await bar.getByRole('button',{name:'本次修改 · 2 处',exact:true}).click();await basket.getByRole('button',{name:/移除 .* annotation:intent/}).last().click();await basket.getByRole('button',{name:/移除 .* component-text/}).click();assert.equal(await page.locator('#first').innerText(),'新增客户');
 await basket.getByRole('button',{name:'关闭修改清单',exact:true}).click();
 await page.getByRole('button', { name: /^已选中.*打开属性面板/ }).click();await panel.getByRole('textbox',{name:'文案',exact:true}).fill('添加客户');await panel.getByRole('button',{name:'关闭面板'}).click();assert.ok(await auto.isEnabled());
 await auto.click();await page.getByRole('button',{name:'打开 AI 设计'}).click();await page.waitForFunction(()=>!!document.querySelector('[aria-label="AI 页面设计"]'));assert.equal(generated.scope,'selection');assert.equal(generated.selection.nodeId,'button1');assert.match(generated.prompt,/新增客户.*添加客户/);assert.match(generated.prompt,/保持图标和点击行为/);
 await page.getByRole('button',{name:'关闭 AI 设计',exact:true}).click();
 // Accepted automatic tasks own the submitted snapshot; temporary DOM edits are restored.
 assert.equal(await page.locator('#first').innerText(),'新增客户');
 assert.equal(await bar.getByRole('button',{name:/^本次修改/}).count(),0);
 await page.keyboard.press('Escape');await page.getByRole('button',{name:'打开 AI 设计'}).click();
 // Table content can be inspected without inheriting the enclosing source binding.
 const customer=page.getByText('青禾商贸',{exact:true});
 await bar.getByRole('button', { name: '更多操作', exact: true }).click(); await bar.getByRole('button', { name: '整页修改…', exact: true }).click();
 await input.fill('整页保留配色');
 await customer.click();
 await page.getByRole('button',{name:'已选中 客户表格，打开属性面板'}).waitFor();
 await customer.dblclick();
 await page.getByRole('button',{name:'已选中 客户名称，打开属性面板'}).click();
 assert.match(await panel.getByRole('navigation',{name:'选区层级'}).innerText(),/客户表格\s*第 1 行\s*客户名称/);
 assert.equal(await panel.getByRole('textbox',{name:'标题',exact:true}).count(),0);
 assert.ok(await panel.getByText('元素样式',{exact:true}).isVisible());
 await bar.locator('.di-design-locked__go').waitFor();assert.equal(await input.count(),0);
 await panel.getByRole('button',{name:'返回父层：第 1 行'}).click();
 assert.ok(await page.locator('#customers tbody tr.di-selected').count());
 await panel.getByRole('button',{name:'返回父层：客户表格'}).click();
 await page.locator('.di-design-chip').getByRole('button',{name:'清除选区，返回整页'}).click();
 assert.equal(await input.inputValue(),'整页保留配色');
 await bar.getByRole('button',{name:'切换到浏览'}).click();
 assert.ok(await bar.isVisible());
 await page.locator('#first').click();
 assert.equal(await page.locator('#first').getAttribute('data-clicked'),'2');
 assert.equal(await page.locator('.di-design-chip').count(),0);
 await bar.getByRole('button',{name:'返回点选编辑'}).click();
 await page.locator('#first').click();
 assert.equal(await page.locator('#first').getAttribute('data-clicked'),'2');
 await customer.dblclick();
 // A locked object takes no prompt; the row leads to the nearest editable ancestor.
 const goUp=bar.locator('.di-design-locked__go');await goUp.waitFor();assert.equal(await input.count(),0);
 await goUp.press('Escape');
 assert.equal(await input.inputValue(),'整页保留配色');
 await customer.dblclick();await goUp.click();
 await bar.getByRole('button',{name:/^回到「/}).waitFor();
 await input.waitFor();assert.equal(await input.evaluate(element=>document.activeElement===element),true);assert.equal(await goUp.count(),0);
 assert.deepEqual(errors,[]);
});
