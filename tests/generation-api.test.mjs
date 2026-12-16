import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import {createServer} from 'vite';
import {loadGeneration} from './helpers/load-generation.mjs';
const {createDevInspectorGenerationPlugin}=await loadGeneration('plugin');
test('generation API: same-origin nonce, limits, explicit pending configuration and dev-only instrumentation',async t=>{
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-api-')));
 fs.writeFileSync(path.join(root,'page.tsx'),'export function Page(){return <main>fixture</main>}');
 const plugin=createDevInspectorGenerationPlugin(root,{target:{id:'fixture',label:'fixture',file:'page.tsx',exportName:'Page',url:'http://127.0.0.1/',rootSelector:'#root'},bindings:[],allowedImports:[],previewConfig:()=>({}),browserChecks:async()=>[]});
 const server=await createServer({configFile:false,root,logLevel:'silent',plugins:[plugin],server:{host:'127.0.0.1',port:0}});await server.listen();
 t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const base=`http://127.0.0.1:${server.httpServer.address().port}`;
 const get=await fetch(`${base}/__dev/generation/capabilities`);assert.equal(get.status,200);const caps=await get.json();assert.equal(caps.configured,false);assert.equal(caps.protocolVersion,2);assert.equal(caps.token.length,64);
 assert.equal((await fetch(`${base}/__dev/generation/capabilities`,{headers:{Origin:'http://127.0.0.1:9999'}})).status,403);
 const port=server.httpServer.address().port;const withHost=(host,origin)=>new Promise((resolve,reject)=>{http.get({host:'127.0.0.1',port,path:'/__dev/generation/capabilities',headers:{Host:host,...(origin?{Origin:origin}:{})}},res=>{res.resume();resolve(res.statusCode)}).on('error',reject)});
 assert.equal(await withHost(`localhost:${port}`),200);assert.equal(await withHost(`localhost:${port}`,`http://localhost:${port}`),200);assert.equal(await withHost(`localhost:${port}`,`http://127.0.0.1:${port}`),403);assert.equal(await withHost(`192.168.1.2:${port}`),403);
 const send=(body,headers={})=>fetch(`${base}/__dev/generation/tasks`,{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
 assert.equal((await send('{}')).status,403);
 const headers={'X-Dev-Inspector-Token':caps.token};
 assert.equal((await send('{',headers)).status,400);assert.equal((await send(JSON.stringify({prompt:'x'.repeat(300000)}),headers)).status,413);
 const pending=await send('{}',headers);assert.equal(pending.status,409);assert.match((await pending.json()).error,/模型待配置/);
 const module=await(await fetch(`${base}/page.tsx`)).text();assert.match(module,/data-di-source/);assert.equal(plugin.apply,'serve');
});

test('model connection: lists models server-side and surfaces upstream error reasons without the key', async t => {
 const http=await import('node:http');let mode='ok';
 const upstream=http.createServer((req,res)=>{assert.equal(req.headers.authorization,'Bearer fixture-key');res.setHeader('Content-Type','application/json');
  if(mode==='down'){res.statusCode=503;res.end(JSON.stringify({error:{message:'no available channel for model VV (fixture-key)'}}));return;}
  if(req.method==='GET'&&req.url==='/v1/models'){res.end(JSON.stringify({object:'list',data:[{id:'model-b'},{id:'model-a'},{id:'model-a'},{id:''},{id:42}]}));return;}
  res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'OK'}}]}));});
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>upstream.close(resolve)));
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-models-')));
 fs.writeFileSync(path.join(root,'page.tsx'),'export function Page(){return <main>fixture</main>}');
 const options={target:{id:'fixture',label:'fixture',file:'page.tsx',exportName:'Page',url:'http://127.0.0.1/',rootSelector:'#root'},bindings:[],allowedImports:[],previewConfig:()=>({}),browserChecks:async()=>[]};
 const server=await createServer({configFile:false,root,logLevel:'silent',plugins:[createDevInspectorGenerationPlugin(root,options)],server:{host:'127.0.0.1',port:0}});await server.listen();
 t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${server.httpServer.address().port}`;
 const caps=await(await fetch(`${base}/__dev/generation/capabilities`)).json();
 const draft={name:'测试连接',apiBase:`http://127.0.0.1:${upstream.address().port}/v1`,model:'',apiKey:'fixture-key'};
 const post=(route,data,token=caps.token)=>fetch(`${base}/__dev/generation/${route}`,{method:'POST',headers:{'Content-Type':'application/json','X-Dev-Inspector-Token':token},body:JSON.stringify(data)});
 assert.equal((await post('connection/models',draft,'')).status,403);
 const listed=await post('connection/models',draft);assert.equal(listed.status,200);
 assert.deepEqual(await listed.json(),{models:['model-a','model-b']});
 assert.equal((await post('connection/models',{...draft,apiKey:''})).status,409);
 const closed=http.createServer();await new Promise(resolve=>closed.listen(0,'127.0.0.1',resolve));const closedPort=closed.address().port;await new Promise(resolve=>closed.close(resolve));
 const offline=await post('connection/models',{...draft,apiBase:`http://127.0.0.1:${closedPort}/v1`});assert.equal(offline.status,409);assert.match((await offline.json()).error,/^连不上模型服务/);
 mode='down';
 for(const route of ['connection/models','connection/test']){
  const failed=await post(route,{...draft,model:'VV'});assert.equal(failed.status,409);
  const {error}=await failed.json();assert.match(error,/HTTP 503：no available channel for model VV/);assert.doesNotMatch(error,/fixture-key/);
 }
});

test('model connection: protected save/test, private storage, reload and address-change credential isolation', async t => {
 const http=await import('node:http');let calls=0;
 const upstream=http.createServer(async(req,res)=>{calls++;assert.equal(req.headers.authorization,'Bearer fixture-key');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'OK'}}]}));});
 await new Promise(resolve=>upstream.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>upstream.close(resolve)));
 const root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-connection-')));
 fs.writeFileSync(path.join(root,'page.tsx'),'export function Page(){return <main>fixture</main>}');
 const options={target:{id:'fixture',label:'fixture',file:'page.tsx',exportName:'Page',url:'http://127.0.0.1/',rootSelector:'#root'},bindings:[],allowedImports:[],previewConfig:()=>({}),browserChecks:async()=>[]};
 const start=async()=>{const server=await createServer({configFile:false,root,logLevel:'silent',plugins:[createDevInspectorGenerationPlugin(root,options)],server:{host:'127.0.0.1',port:0}});await server.listen();return server;};
 let server=await start();t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 let base=`http://127.0.0.1:${server.httpServer.address().port}`;
 const caps=await(await fetch(`${base}/__dev/generation/capabilities`)).json();
 const draft={name:'测试连接',apiBase:`http://127.0.0.1:${upstream.address().port}/v1`,model:'fixture',apiKey:'fixture-key'};
 const post=(route,data,token=caps.token)=>fetch(`${base}/__dev/generation/${route}`,{method:'POST',headers:{'Content-Type':'application/json','X-Dev-Inspector-Token':token},body:JSON.stringify(data)});
 assert.equal((await post('connection',draft,'')).status,403);
 assert.equal((await post('connection/test',draft)).status,200);assert.equal(calls,1);
 assert.equal(fs.existsSync(path.join(root,'.dev-inspector/provider.local.json')),false);
 const saved=await post('connection',draft);assert.equal(saved.status,200);assert.doesNotMatch(await saved.text(),/fixture-key/);
 const file=path.join(root,'.dev-inspector/provider.local.json');assert.equal(fs.statSync(file).mode&0o777,0o600);
 for(const url of ['/.dev-inspector/provider.local.json','/@fs/'+file,'/.dev-inspector/provider.local.json?raw']){const response=await fetch(base+url);assert.notEqual(response.status,200);assert.doesNotMatch(await response.text(),/fixture-key/);}
 assert.equal((await post('connection',{...draft,apiKey:'',model:'fixture-new'})).status,200);
 assert.equal((await post('connection/test',{...draft,apiBase:'http://127.0.0.1:1/v1',apiKey:''})).status,409);
 assert.equal(calls,1);
 assert.equal((await post('connection',{...draft,apiBase:'http://example.com/v1'})).status,409);
 await server.close();server=await start();base=`http://127.0.0.1:${server.httpServer.address().port}`;
 const view=await(await fetch(`${base}/__dev/generation/connection`)).json();assert.equal(view.model,'fixture-new');assert.equal(view.hasKey,true);assert.equal(view.apiKey,undefined);
 assert.equal((await(await fetch(`${base}/__dev/generation/capabilities`)).json()).configured,true);
});
