import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright';
import { loadGeneration } from './helpers/load-generation.mjs';
const {createGenerationEngine}=await loadGeneration('engine');
const repo=path.resolve(import.meta.dirname,'..');
const base=`import {useState} from 'react';
function Page(){const [label,setLabel]=useState('客户列表');return <main><h1>{label}</h1><button onClick={()=>setLabel('已点击')}>新增客户</button><p>固定说明</p></main>}
export {Page};`;

const sharedBase=base.replace("import {useState} from 'react';","import {useState} from 'react';import {Nav} from './nav';").replace('return <main>','return <main><Nav/>');
const menuSource="export const menu = [{ label: '客户地址', order: 1 }, { label: '联系人', order: 2 }];\n";
async function setup(t,{stylesheet=false,shared=false}={}) {
  const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-gen-engine-')));
  fs.mkdirSync(path.join(root,'src'));fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');
  fs.writeFileSync(path.join(root,'package.json'),'{}');
  fs.writeFileSync(path.join(root,'tsconfig.json'),JSON.stringify({compilerOptions:{strict:true,jsx:'react-jsx',moduleResolution:'bundler',module:'ESNext',target:'ES2020',esModuleInterop:true}}));
  fs.writeFileSync(path.join(root,'index.html'),'<div id="root"></div><script type="module" src="/src/main.tsx"></script>');
  fs.writeFileSync(path.join(root,'src/main.tsx'),`${stylesheet?"import './page.css';":''}import {createRoot} from 'react-dom/client';import {Page} from './page';createRoot(document.getElementById('root')!).render(<Page/>);`);
  const source=path.join(root,'src/page.tsx');fs.writeFileSync(source,shared?sharedBase:base);
  if(shared){
    fs.writeFileSync(path.join(root,'src/menu.ts'),menuSource);
    fs.writeFileSync(path.join(root,'src/nav.tsx'),"import {menu} from './menu';\nexport function Nav(){return <nav id=\"nav\">{menu.map(item=><a key={item.label} href=\"#\">{item.label}</a>)}</nav>}\n");
    fs.mkdirSync(path.join(root,'src/pages'));
    fs.writeFileSync(path.join(root,'src/pages/customers.tsx'),"import {Nav} from '../nav';\nexport function Customers(){return <Nav/>}\n");
    fs.writeFileSync(path.join(root,'src/pages/contacts.tsx'),"import {menu} from '../menu';\nexport const firstOrder: string = menu[0].order.toFixed(0);\n");
    fs.writeFileSync(path.join(root,'src/pages/about.tsx'),"export function About(){return <p>关于</p>}\n");
  }
  const cssSource=path.join(root,'src/page.css');if(stylesheet)fs.writeFileSync(cssSource,'#root h1 { letter-spacing: 0px; }');
  let respond=()=>({summary:'fixture',code:base.replace("'客户列表'","'客户列表新版'")});let calls=0;let engine;let hostStyle='';
  const model=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;calls++;const candidate=respond(JSON.parse(body));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(candidate)},finish_reason:'stop'}]}));});
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  const config=()=>({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]},watch:{ignored:['**/.dev-inspector/**']}}});
  let failBehavior=false;const checkedUrls=[];
  const options={target:{id:'fixture',label:'fixture',file:'src/page.tsx',...(stylesheet?{styleFile:'src/page.css'}:{}),exportName:'Page',url:'http://127.0.0.1/',rootSelector:'#root'},bindings:[],allowedImports:shared?['react','./nav']:['react'],previewConfig:config,...(shared?{sharedTargets:[{id:'menu',label:'主导航',file:'src/menu.ts',selector:'#nav',mode:'config'}],pageDirectories:['src/pages']}:{}),
    browserChecks:async({url})=>{checkedUrls.push(url);if(failBehavior)return[{name:'fixture behavior',required:true,status:'failed',detail:'故意注入行为失败'}];const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.goto(url,{waitUntil:'networkidle'});await page.getByRole('button',{name:'新增客户',exact:true}).click();assert.match(await page.getByRole('heading',{level:1}).innerText(),/已点击/);return[{name:'实际按钮行为',required:true,status:'passed',detail:'点击按钮后标题更新。'}]}finally{await browser.close()}},
    provider:{baseUrl:`http://127.0.0.1:${model.address().port}/v1`,model:'fixed-response-fixture',apiKey:'not-a-real-key'}};
  engine=createGenerationEngine(root,options);
  const host=await createViteServer({...config(),plugins:[{name:'test-source-instrumentation',enforce:'pre',transform(code,id){return engine?.transform(code,id)},transformIndexHtml(){return hostStyle?[{tag:'style',children:hostStyle,injectTo:'head'}]:[]}}]});await host.listen();
  options.target.url=`http://127.0.0.1:${host.httpServer.address().port}/`; 
  t.after(async()=>{await engine.close();await host.close();model.closeAllConnections();await new Promise(resolve=>model.close(resolve));fs.rmSync(root,{recursive:true,force:true})});
  return {root,source,cssSource,engine,options,checkedUrls,get calls(){return calls},set respond(value){respond=value},set failBehavior(value){failBehavior=value},set hostStyle(value){hostStyle=value}};
}
async function finished(engine,id) {
  const deadline=Date.now()+90000;
  while(Date.now()<deadline){const task=engine.get(id);if(!['generating','checking','applying'].includes(task.status))return task;await new Promise(resolve=>setTimeout(resolve,50))}
  throw new Error('fixture task did not settle');
}
function request(engine,overrides={}){return{prompt:'修改列表标题',action:'modify',scope:'page',systemId:'none',keepColors:true,baseRevision:engine.capabilities().baseRevision,...overrides}}

test('fixed-response integration: isolated candidate, independent checks, apply/reload, guarded undo, resume and no credential leakage', {timeout:120000}, async t=>{
  const fixture=await setup(t),{engine,source,root,options}=fixture;
  const before=fs.readFileSync(source,'utf8');
  fixture.respond=body=>{
    assert.match(body.messages[0].content,/用户本轮明确的配色要求优先于默认配色设置/);
    assert.match(body.messages[0].content,/配色要求不扩大源码作用范围或组件能力/);
    assert.equal(JSON.parse(body.messages[1].content).request.keepColors,true);
    return {summary:'fixture',code:base.replace("'客户列表'","'客户列表新版'")};
  };
  const created=await engine.create(request(engine));const task=await finished(engine,created.id);
  assert.equal(task.status,'review',JSON.stringify({checks:task.checks,error:task.error}));assert.equal(fs.readFileSync(source,'utf8'),before);
  assert.ok(task.previewUrl);assert.ok(task.screenshots['after-1440']);assert.ok(task.checks.every(check=>check.status==='passed'));
  assert.ok(!JSON.stringify(task).includes('not-a-real-key'));assert.ok(!JSON.stringify(engine.capabilities()).includes('not-a-real-key'));
  const applied=await engine.apply(task.id);assert.equal(applied.status,'applied',applied.error);assert.match(fs.readFileSync(source,'utf8'),/客户列表新版/);
  fs.appendFileSync(source,'\n// external edit');assert.throws(()=>engine.undo(task.id),/后续修改/);
  fs.writeFileSync(source,task.after[source]);assert.equal(engine.undo(task.id).status,'reverted');assert.equal(fs.readFileSync(source,'utf8'),before);
  await engine.close();const resumed=createGenerationEngine(root,options);assert.equal(resumed.get(task.id).status,'reverted');await resumed.close();
});

test('fixed-response integration: invalid output repairs are bounded, behavior failure blocks apply, conflicts never overwrite', {timeout:120000},async t=>{
  const fixture=await setup(t),{engine,source}=fixture;
  fixture.respond=()=>({summary:'bad',code:'export function Page(){return <broken}'});
  const failed=await finished(engine,(await engine.create(request(engine))).id);
  assert.equal(failed.status,'failed');assert.equal(fixture.calls,3);await assert.rejects(engine.apply(failed.id),/不能应用/);assert.equal(fs.readFileSync(source,'utf8'),base);
  fixture.respond=()=>({summary:'ok',code:base.replace('固定说明','候选说明')});
  fixture.failBehavior=true;
  const behaviorFailed=await finished(engine,(await engine.create(request(engine))).id);
  assert.equal(behaviorFailed.status,'failed');assert.ok(behaviorFailed.checks.some(check=>check.status==='failed'));
  await assert.rejects(engine.apply(behaviorFailed.id),/不能应用/);assert.equal(fs.readFileSync(source,'utf8'),base);
  fixture.failBehavior=false;
  const candidate=await finished(engine,(await engine.create(request(engine))).id);assert.equal(candidate.status,'review',candidate.error);
  fs.appendFileSync(source,'\n// concurrent edit');await assert.rejects(engine.apply(candidate.id),/正式源码已被修改/);assert.match(fs.readFileSync(source,'utf8'),/concurrent edit/);
});

test('fixed-response integration: native selection changes only selected subtree and cancellation leaves source unchanged', {timeout:120000},async t=>{
  const fixture=await setup(t),{engine,source}=fixture;
  const caps=engine.capabilities();const h1=caps.index.nodes.find(node=>node.component==='h1');
  fixture.respond=()=>({summary:'仅选区',replacement:'<h1>{label} · 局部修改</h1>'});
  const local=await finished(engine,(await engine.create(request(engine,{scope:'selection',selection:{nodeId:h1.id,revision:caps.index.revision,selector:h1.selector,label:'标题'}}))).id);
  assert.equal(local.status,'review',local.error);assert.equal(local.after[source],base.replace('<h1>{label}</h1>','<h1>{label} · 局部修改</h1>'));assert.equal(fs.readFileSync(source,'utf8'),base);
  const next=await engine.create(request(engine));engine.cancel(next.id);const cancelled=await finished(engine,next.id);assert.equal(cancelled.status,'cancelled');assert.equal(fs.readFileSync(source,'utf8'),base);
  await assert.rejects(engine.create(request(engine,{scope:'selection',selection:{nodeId:h1.id,revision:'stale',selector:h1.selector,label:'标题'}})),/旧版本/);
});

test('real-model regressions: empty css is not a style write, real css is refused with guidance, host checks disable the Inspector', {timeout:120000},async t=>{
  const fixture=await setup(t,{stylesheet:true}),{engine,source,cssSource,options}=fixture;
  const beforeCss=fs.readFileSync(cssSource,'utf8');
  const caps=engine.capabilities();const h1=caps.index.nodes.find(node=>node.component==='h1');
  const selection={nodeId:h1.id,revision:caps.index.revision,selector:h1.selector,label:'标题'};
  fixture.respond=body=>{assert.match(body.messages[0].content,/可写页面样式：无，不返回 css/);return {summary:'仅选区',replacement:'<h1>{label} · 局部修改</h1>',css:''}};
  const local=await finished(engine,(await engine.create(request(engine,{scope:'selection',selection}))).id);
  assert.equal(local.status,'review',JSON.stringify({error:local.error,checks:local.checks}));assert.equal(local.attempts.length,1);assert.equal(local.after[cssSource],beforeCss);
  const applied=await engine.apply(local.id);assert.equal(applied.status,'applied',applied.error);
  const host=new URL(options.target.url);
  assert.ok(fixture.checkedUrls.some(url=>{const value=new URL(url);return value.port===host.port&&value.searchParams.get('di-inspector')==='off'}),fixture.checkedUrls.join(','));
  assert.ok(fixture.checkedUrls.filter(url=>new URL(url).port!==host.port).every(url=>!url.includes('di-inspector')),'isolated previews keep their own URL');
  assert.equal(engine.undo(local.id).status,'reverted');assert.equal(fs.readFileSync(source,'utf8'),base);
  const refreshed=engine.capabilities();const title=refreshed.index.nodes.find(node=>node.component==='h1');
  fixture.respond=()=>({summary:'越权样式',replacement:'<h1>{label}</h1>',css:'#root h1 { color: red; }'});
  const refused=await finished(engine,(await engine.create(request(engine,{scope:'selection',selection:{nodeId:title.id,revision:refreshed.index.revision,selector:title.selector,label:'标题'}}))).id);
  assert.equal(refused.status,'failed');assert.match(refused.checks[0].detail,/请删除 css 字段/);assert.equal(fs.readFileSync(cssSource,'utf8'),beforeCss);
});

 test('fixed-response integration: post-apply behavior failure restores only this transaction', {timeout:120000},async t=>{
 const fixture=await setup(t),{engine,source}=fixture;
 const candidate=await finished(engine,(await engine.create(request(engine))).id);assert.equal(candidate.status,'review',candidate.error);
 fixture.failBehavior=true;const applied=await engine.apply(candidate.id);assert.equal(applied.status,'failed');assert.match(applied.error,/应用后/);assert.equal(fs.readFileSync(source,'utf8'),base);
 });

test('fixed-response integration: continue an unapplied candidate using its own source version', {timeout:120000},async t=>{
 const fixture=await setup(t),{engine,source}=fixture;
 const parent=await finished(engine,(await engine.create(request(engine))).id);assert.equal(parent.status,'review',parent.error);
 const node=parent.candidateIndex.nodes.find(item=>item.component==='p');
 fixture.respond=()=>({summary:'候选上继续补充',replacement:'<p>固定说明<span>继续补充</span></p>'});
 const child=await finished(engine,(await engine.create(request(engine,{parentTaskId:parent.id,action:'append',scope:'selection',selection:{nodeId:node.id,selector:node.selector,label:'说明',revision:parent.candidateIndex.revision}}))).id);
 assert.equal(child.status,'review',child.error);assert.match(child.after[source],/客户列表新版/);assert.match(child.after[source],/继续补充/);assert.equal(fs.readFileSync(source,'utf8'),base);
 const applied=await engine.apply(child.id);assert.equal(applied.status,'applied',applied.error);assert.equal(engine.undo(child.id).status,'reverted');assert.equal(fs.readFileSync(source,'utf8'),base);
});

function batchTarget(engine,tag,changes,index=engine.capabilities().index) {
 const node=index.nodes.find(node=>node.component===tag);
 return {key:tag,label:tag,scope:'selection',selection:{nodeId:node.id,revision:index.revision,selector:node.selector,label:tag},changes};
}
test('batch integration: one candidate contains three targets, continuation preserves other requirements, apply and undo are one transaction', {timeout:180000},async t=>{
 const fixture=await setup(t),{engine,source}=fixture;
 fixture.hostStyle='#root h1 { color: rgb(255, 0, 0) !important; }';
 const browser=await chromium.launch({headless:true});try{const page=await browser.newPage();await page.goto(fixture.options.target.url,{waitUntil:'networkidle'});assert.equal(await page.locator('h1').evaluate(node=>getComputedStyle(node).color),'rgb(255, 0, 0)')}finally{await browser.close()}
 const targets=[batchTarget(engine,'h1',[{prop:'component-text',from:'客户列表',val:'客户列表 · 新标题'}]),batchTarget(engine,'button',[{prop:'padding',from:'2px 6px',val:'16px'}]),batchTarget(engine,'p',[{prop:'component-text',from:'固定说明',val:'更新说明'}])];
 fixture.respond=body=>{const payload=JSON.parse(body.messages[1].content);assert.equal(payload.request.targets.length,3);return {summary:'三处修改',patches:[{key:'h1',replacement:'<h1>{label} · 新标题</h1>'},{key:'button',replacement:'<button onClick={()=>setLabel(\'已点击\')} style={{padding:"16px"}}>新增客户</button>'},{key:'p',replacement:'<p>更新说明</p>'}]}};
 const task=await finished(engine,(await engine.create(request(engine,{targets}))).id);
 assert.equal(task.status,'review',JSON.stringify({error:task.error,checks:task.checks}));
 assert.equal(task.targetResults.length,3);assert.ok(task.targetResults.every(item=>item.status==='passed'),JSON.stringify(task.targetResults));
 assert.ok(task.baseline.every(observation=>observation.targets.h1.color==='0,0,0,255'),'the frozen source baseline excludes host draft styles');
 assert.equal(fs.readFileSync(source,'utf8'),base);
 const button=task.targetResults.find(item=>item.key==='button');assert.notEqual(button.selection.nodeId,targets[1].selection.nodeId);
 fs.appendFileSync(source,'\n// external edit before group apply');await assert.rejects(engine.apply(task.id),/正式源码已被修改/);assert.match(fs.readFileSync(source,'utf8'),/external edit before group apply/);fs.writeFileSync(source,base);
 fixture.respond=body=>{const payload=JSON.parse(body.messages[1].content);assert.equal(payload.request.targets.length,1);assert.equal(payload.preservedRequirements.length,3);return{summary:'仅继续按钮内边距',patches:[{key:'button',replacement:'<button onClick={()=>setLabel(\'已点击\')} style={{padding:"20px"}}>新增客户</button>'}]}};
 const child=await finished(engine,(await engine.create(request(engine,{parentTaskId:task.id,targets:[{key:'button',label:'button',scope:'selection',selection:button.selection,changes:[{prop:'annotation:intent',from:'',val:'内边距改成20px'}]}]}))).id);
 assert.equal(child.status,'review',JSON.stringify({error:child.error,checks:child.checks}));assert.equal(child.targetResults.length,3);assert.ok(child.targetResults.every(item=>item.status==='passed'));
 assert.equal(child.after[source],task.after[source].replace('padding:"16px"','padding:"20px"'),'continuation preserves every byte outside the requested button change');assert.equal(fs.readFileSync(source,'utf8'),base);
 fixture.hostStyle='';
 const applied=await engine.apply(child.id);assert.equal(applied.status,'applied',applied.error);assert.equal(fs.readFileSync(source,'utf8'),child.after[source]);
 fs.appendFileSync(source,'\n// external edit after group apply');assert.throws(()=>engine.undo(child.id),/后续修改/);assert.match(fs.readFileSync(source,'utf8'),/external edit after group apply/);fs.writeFileSync(source,child.after[source]);
 assert.equal(engine.undo(child.id).status,'reverted');assert.equal(fs.readFileSync(source,'utf8'),base);
});

test('batch integration: omitted target and unmet exact requirement fail the whole group', {timeout:180000},async t=>{
 const fixture=await setup(t),{engine,source}=fixture;
 const targets=[batchTarget(engine,'h1',[{prop:'component-text',from:'客户列表',val:'客户列表 · 新标题'}]),batchTarget(engine,'p',[{prop:'component-text',from:'固定说明',val:'必须改成这句'}])];
 fixture.respond=()=>({summary:'漏掉说明',patches:[{key:'h1',replacement:'<h1>{label} · 新标题</h1>'}]});
 const missing=await finished(engine,(await engine.create(request(engine,{targets}))).id);assert.equal(missing.status,'failed');assert.equal(fixture.calls,3);assert.equal(fs.readFileSync(source,'utf8'),base);
 fixture.respond=()=>({summary:'声称完成但实际没改',patches:[{key:'h1',replacement:'<h1>{label} · 新标题</h1>'},{key:'p',replacement:'<p>固定说明</p>'}]});
 const failed=await finished(engine,(await engine.create(request(engine,{targets}))).id);assert.equal(failed.status,'failed');assert.equal(failed.targetResults.find(item=>item.key==='p').status,'failed');await assert.rejects(engine.apply(failed.id),/不能应用/);assert.equal(fs.readFileSync(source,'utf8'),base);
});

test('batch integration: local continuation retains reviewed page styles and unresolved visual intent without claiming it passed', {timeout:180000},async t=>{
 const fixture=await setup(t,{stylesheet:true}),{engine,source,cssSource}=fixture;
 const beforeCss=fs.readFileSync(cssSource,'utf8'),candidateCss='#root h1 { letter-spacing: 1px; }';
 const targets=[{key:'page',label:'当前整页',scope:'page',changes:[{prop:'annotation:intent',from:'',val:'页面更清爽'}]},batchTarget(engine,'p',[{prop:'component-text',from:'固定说明',val:'初版说明'}])];
 fixture.respond=()=>({summary:'页面与局部一起调整',code:base.replace('固定说明','初版说明'),css:candidateCss});
 const parent=await finished(engine,(await engine.create(request(engine,{targets,reviewedOverlaps:true}))).id);
 assert.equal(parent.status,'review',JSON.stringify({error:parent.error,checks:parent.checks}));
 assert.equal(parent.targetResults.find(result=>result.key==='page').status,'manual');
 assert.ok(parent.checks.some(check=>check.name==='要求核对 · 当前整页'&&!check.required&&check.status==='not_run'));
 const p=parent.targetResults.find(result=>result.key==='p');
 fixture.respond=()=>({summary:'只补充说明',patches:[{key:'p',replacement:'<p>初版说明<span>继续说明</span></p>'}]});
 const child=await finished(engine,(await engine.create(request(engine,{action:'append',parentTaskId:parent.id,targets:[{...targets[1],selection:p.selection,changes:[{prop:'annotation:intent',from:'',val:'文字改成“初版说明继续说明”'}]}]}))).id);
 assert.equal(child.status,'review',JSON.stringify({error:child.error,checks:child.checks}));
 assert.equal(child.after[cssSource],candidateCss);assert.equal(child.targetResults.length,2);assert.equal(child.targetResults.find(result=>result.key==='page').status,'manual');assert.equal(child.targetResults.find(result=>result.key==='p').status,'passed');
 assert.equal(fs.readFileSync(source,'utf8'),base);assert.equal(fs.readFileSync(cssSource,'utf8'),beforeCss);
 const applied=await engine.apply(child.id);assert.equal(applied.status,'applied',applied.error);assert.equal(fs.readFileSync(cssSource,'utf8'),candidateCss);
 assert.equal(engine.undo(child.id).status,'reverted');assert.equal(fs.readFileSync(source,'utf8'),base);assert.equal(fs.readFileSync(cssSource,'utf8'),beforeCss);
});

test('shared target: impact counted by page files, config shape enforced, impact typecheck and confirmation gate apply', {timeout:240000},async t=>{
  const fixture=await setup(t,{shared:true}),{engine,root}=fixture;const menuFile=path.join(root,'src/menu.ts');
  const caps=engine.capabilities();const shared=caps.index.shared[0];
  assert.deepEqual(shared.affectedPages,['src/pages/contacts.tsx','src/pages/customers.tsx']);assert.equal(shared.nodeId,'shared:menu');assert.equal(shared.file,'src/menu.ts');
  assert.ok(caps.index.bindings.every(binding=>binding.ownership==='page'));
  const selection={nodeId:'shared:menu',selector:'#nav',label:'主导航',revision:caps.index.revision};
  const sharedRequest=()=>request(engine,{scope:'selection',selection,prompt:'客户地址改名为收货地址'});
  // Mixing a shared object with others is refused before any model call.
  await assert.rejects(engine.create(request(engine,{targets:[{key:'a',label:'主导航',scope:'selection',selection,changes:[{prop:'annotation:intent',from:'',val:'改名'}]},{key:'page',label:'当前整页',scope:'page',changes:[{prop:'annotation:intent',from:'',val:'改标题'}]}]})),/单独生成/);
  // Structure change: adding an item is not a data edit.
  fixture.respond=()=>({summary:'加一项',shared:menuSource.replace("];",", { label: '新增', order: 3 }];")});
  let task=await finished(engine,(await engine.create(sharedRequest())).id);
  assert.equal(task.status,'failed');assert.ok(task.attempts.some(attempt=>attempt.checks.some(check=>/配置模式只允许修改已有数据项/.test(check.detail))));assert.equal(fs.readFileSync(menuFile,'utf8'),menuSource);
  // Literal edit that breaks another page's types: impact typecheck fails and names the page file.
  fixture.respond=()=>({summary:'改序号',shared:menuSource.replace('order: 1','order: \'1\'')});
  task=await finished(engine,(await engine.create(sharedRequest())).id);
  const impact=task.attempts.flatMap(attempt=>attempt.checks).find(check=>check.name==='受影响页面类型检查');
  assert.equal(task.status,'failed');assert.equal(impact.status,'failed');assert.match(impact.detail,/src\/pages\/contacts\.tsx/);
  // Valid rename passes, but apply waits for explicit impact confirmation.
  fixture.respond=body=>{const content=JSON.parse(body.messages[1].content);assert.equal(content.sharedFile.path,'src/menu.ts');assert.match(body.messages[0].content,/2 个页面文件/);return {summary:'改名',shared:menuSource.replace('客户地址','收货地址')}};
  task=await finished(engine,(await engine.create(sharedRequest())).id);
  assert.equal(task.status,'review',JSON.stringify({checks:task.checks,error:task.error}));
  assert.equal(task.checks.find(check=>check.name==='受影响页面类型检查').status,'passed');assert.deepEqual(task.shared.affectedPages,shared.affectedPages);
  await assert.rejects(engine.apply(task.id,{}),/请先确认影响面/);assert.equal(fs.readFileSync(menuFile,'utf8'),menuSource);
  const applied=await engine.apply(task.id,{confirmedImpact:true});assert.equal(applied.status,'applied',applied.error);assert.match(fs.readFileSync(menuFile,'utf8'),/收货地址/);
  engine.undo(task.id);assert.equal(fs.readFileSync(menuFile,'utf8'),menuSource);
  // A shared candidate may not touch the page file.
  fixture.respond=()=>({summary:'越界',shared:menuSource.replace('客户地址','收货地址'),code:sharedBase});
  task=await finished(engine,(await engine.create(sharedRequest())).id);
  assert.equal(task.status,'failed');assert.ok(task.attempts.some(attempt=>attempt.checks.some(check=>/只能返回 shared/.test(check.detail))));
});
