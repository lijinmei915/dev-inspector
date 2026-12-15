// Engineering fixture only: deterministic local responses, never real-model acceptance.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {loadGeneration} from '../tests/helpers/load-generation.mjs';
const {sourceIndex}=await loadGeneration('source');
const repo=path.resolve(import.meta.dirname,'..');
const evidence=process.env.DEV_INSPECTOR_GENERATION_EVIDENCE_DIR
 ?path.resolve(process.env.DEV_INSPECTOR_GENERATION_EVIDENCE_DIR):path.join(repo,'tests/evidence/generation-v1/engineering');fs.mkdirSync(evidence,{recursive:true});
const temporary=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-generation-workflow-'))),root=path.join(temporary,'pilot');
fs.cpSync(path.join(repo,'examples/arcloom-customer'),root,{recursive:true,filter:file=>!['node_modules','.dev-inspector','dist'].includes(path.basename(file))});
fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');
fs.cpSync(path.join(repo,'packages/dev-inspector-vite/src'),path.join(temporary,'companion'),{recursive:true});
fs.mkdirSync(path.join(temporary,'scripts'));for(const name of ['design-task-store.mjs','pilot-generation-checks.mjs'])fs.copyFileSync(path.join(repo,'scripts',name),path.join(temporary,'scripts',name));
fs.symlinkSync(path.join(repo,'node_modules'),path.join(temporary,'node_modules'),'dir');
const config=path.join(root,'vite.config.mts');
fs.writeFileSync(config,fs.readFileSync(config,'utf8').replaceAll("'../../scripts/",`'${temporary}/scripts/`).replace("'../../packages/dev-inspector-vite/src/index'",`'${temporary}/companion/index'`));
const source=path.join(root,'src/pages/customer-list.tsx');
const arcloom=fs.readFileSync(source,'utf8'),native=fs.readFileSync(path.join(repo,'tests/fixtures/generation/native-list.tsx'),'utf8');
let response={};let received=[];
const model=createServer(async(req,res)=>{let body='';for await(const chunk of req)body+=chunk;received.push(JSON.parse(body));res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(response)},finish_reason:'stop'}]}));});
await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
const probe=createServer();await new Promise(resolve=>probe.listen(0,'127.0.0.1',resolve));const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));const base=`http://127.0.0.1:${port}`;
const child=spawn(process.execPath,[path.join(repo,'node_modules/vite/bin/vite.js'),'--config',config],{cwd:root,env:{...process.env,DEV_INSPECTOR_REPO_ROOT:repo,DEV_INSPECTOR_PILOT_PORT:String(port),DEV_INSPECTOR_AI_BASE_URL:`http://127.0.0.1:${model.address().port}/v1`,DEV_INSPECTOR_AI_MODEL:'engineering-fixed-response-NOT-real-model',DEV_INSPECTOR_AI_API_KEY:'engineering-fixture-key'},stdio:['ignore','pipe','pipe']});
let log='';child.stdout.on('data',chunk=>{log+=chunk});child.stderr.on('data',chunk=>{log+=chunk});
const report={kind:'engineering-fixed-response',realModelAcceptance:'not_run: user will configure API later',root,results:[]};
let token;
async function api(route,payload){
 for(let attempt=0;;attempt++)try{
  const result=await fetch(`${base}/__dev/generation/${route}`,payload===undefined?{headers:{Connection:'close'}}:{method:'POST',headers:{'Content-Type':'application/json','X-Dev-Inspector-Token':token,Connection:'close'},body:JSON.stringify(payload)});
  const value=await result.json();if(!result.ok)throw new Error(`${result.status}: ${JSON.stringify(value)}`);return value;
 }catch(error){
  // Polling can reconnect after a local socket closes; never replay creation/apply/undo.
  if(payload!==undefined||attempt>=2||!['ECONNRESET','UND_ERR_SOCKET'].includes(error.cause?.code)||child.exitCode!==null)throw error;
  report.pollingReadRetries=(report.pollingReadRetries||0)+1;await new Promise(resolve=>setTimeout(resolve,100));
 }
}
async function caps(){const value=await api('capabilities');token=value.token;return value}
async function settle(id){const deadline=Date.now()+180000;while(Date.now()<deadline){const task=await api(`tasks/${id}`);if(!['generating','checking','applying'].includes(task.status))return task;await new Promise(resolve=>setTimeout(resolve,200))}throw new Error(`task timeout ${id}`)}
async function execute(systemId,action,selection,changes,parentTaskId){
 const cap=await caps();const before=fs.readFileSync(source,'utf8');response=changes;
 const created=await api('tasks',{prompt:`工程固定响应验收 ${systemId}/${action}`,action,scope:selection?'selection':'page',systemId,baseRevision:cap.baseRevision,keepColors:action!=='generate'&&action!=='regenerate',...(selection?{selection}:{}),...(parentTaskId?{parentTaskId}:{})});
 const task=await settle(created.id);fs.writeFileSync(path.join(evidence,`${systemId}-${action}-candidate.json`),JSON.stringify(task,null,2));
 assert.equal(task.status,'review',JSON.stringify(task.checks));assert.equal(fs.readFileSync(source,'utf8'),before,'candidate must not write source');
 const applied=await api(`tasks/${task.id}/apply`,{});fs.writeFileSync(path.join(evidence,`${systemId}-${action}-applied.json`),JSON.stringify(applied,null,2));assert.equal(applied.status,'applied',JSON.stringify({error:applied.error,checks:applied.appliedChecks}));
 for(const [key,file]of Object.entries(task.screenshots||{}))fs.copyFileSync(file,path.join(evidence,`${systemId}-${action}-${key}.png`));
 report.results.push({systemId,action,taskId:task.id,checks:task.checks,appliedChecks:applied.appliedChecks,sourceBefore:before,sourceAfter:fs.readFileSync(source,'utf8'),designSource:task.adapter?.revision||'none'});
 return applied;
}
try{
 const deadline=Date.now()+30000;while(true){try{await caps();break}catch{if(child.exitCode!==null||Date.now()>deadline)throw new Error(`host not ready: ${log}`);await new Promise(resolve=>setTimeout(resolve,200))}}
 // API readiness does not mean a cold Vite host has finished compiling its first page.
 // Establish the actual browser baseline before exercising generation failures.
 const {chromium}=await import('playwright');const warmBrowser=await chromium.launch({headless:true});
 try{
  const warmPage=await warmBrowser.newPage();await warmPage.goto(base,{waitUntil:'domcontentloaded',timeout:60000});
  await warmPage.locator('#root table tbody tr').first().waitFor({state:'visible',timeout:60000});await warmPage.waitForLoadState('networkidle',{timeout:60000});
  report.hostReady=true;
 }finally{await warmBrowser.close()}
 // Prove a made-up real Arcloom API value is blocked independently of model claims.
 const faultCaps=await caps(),faultBefore=fs.readFileSync(source,'utf8');
 response={summary:'故意注入非法真实组件属性',code:arcloom.replace('density="compact"','density="not-a-real-density"')};
 const fault=await api('tasks',{prompt:'工程负例：错误属性必须被拦截',action:'generate',scope:'page',systemId:'arcloom',baseRevision:faultCaps.baseRevision,keepColors:false});
 const blocked=await settle(fault.id);assert.equal(blocked.status,'failed');assert.ok(blocked.checks.some(check=>check.name.includes('TypeScript')&&check.status==='failed'));assert.equal(blocked.attempts.length,3);assert.equal(fs.readFileSync(source,'utf8'),faultBefore);
 await assert.rejects(api(`tasks/${fault.id}/apply`,{}),/不能应用/);
 report.invalidApiBlocked={taskId:blocked.id,checks:blocked.checks,attempts:blocked.attempts.length};
 fs.writeFileSync(path.join(evidence,'invalid-arcloom-api.json'),JSON.stringify(blocked,null,2));
 for(const systemId of ['none','arcloom']){
  const page=systemId==='none'?native:arcloom;
  if(systemId==='none')assert.ok(!native.includes('@/'),'free generation cannot require Arcloom');
  await execute(systemId,'generate',null,{summary:'工程固定响应：空白生成客户列表',code:page});
  let cap=await caps(),code=fs.readFileSync(source,'utf8');
  let button=systemId==='arcloom'?cap.index.bindings.find(binding=>binding.id==='create'):cap.index.nodes.find(node=>node.component==='button');
  const nodeId=button.nodeId||button.id,entry=sourceIndex(code).entries.find(item=>item.id===nodeId);
  await execute(systemId,'modify',{nodeId,selector:button.selector,label:'新增客户按钮',revision:cap.index.revision},{summary:'工程固定响应：只改按钮文案',replacement:code.slice(entry.start,entry.end).replace('新增客户','添加客户')});
  cap=await caps();code=fs.readFileSync(source,'utf8');
  const container=sourceIndex(code).entries.find(item=>item.component===(systemId==='arcloom'?'CrmAppShell':'main'));
  const selector=systemId==='arcloom'?'#root':`[data-di-source="${container.id}"]`;
  const tag=systemId==='arcloom'?'CrmAppShell':'main';
  const addition=systemId==='arcloom'?'<span className="text-caption text-muted-foreground">工程验收补充</span>':'<p>工程验收补充</p>';
  await execute(systemId,'append',{nodeId:container.id,selector,label:'页面容器',revision:cap.index.revision},{summary:'工程固定响应：在容器末尾补充',replacement:code.slice(container.start,container.end).replace(`</${tag}>`,`${addition}</${tag}>`)});
  const last=await execute(systemId,'regenerate',null,{summary:'工程固定响应：重新生成整页',code:page.replace('客户列表','客户列表重生成')});
  const undone=await api(`tasks/${last.id}/undo`,{});assert.equal(undone.status,'reverted');assert.match(fs.readFileSync(source,'utf8'),/工程验收补充/);
 }
 assert.ok(received.every(value=>value.stream===false));
 report.status='passed';console.log('Engineering fixed-response workflow: 8/8 passed; real-model acceptance NOT RUN.');
}catch(error){report.status='failed';report.error=String(error.stack);console.error(error);process.exitCode=1}
finally{fs.writeFileSync(path.join(evidence,'report.json'),JSON.stringify(report,null,2));fs.writeFileSync(path.join(evidence,'server.log'),log);child.kill('SIGTERM');model.closeAllConnections();await new Promise(resolve=>model.close(resolve))}
