import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { loadGeneration } from './helpers/load-generation.mjs';
const {completion,parseCandidate,providerSettings,isConfigured}=await loadGeneration('provider');

test('candidate response is data only: rejects file paths, scripts, malformed or oversized fields',()=>{
  assert.equal(parseCandidate('```json\n{"summary":"ok","code":"export {}"}\n```').summary,'ok');
  for(const value of [{summary:'bad',files:{'/etc/passwd':'x'}},{summary:'bad',code:1},{summary:'bad',declarations:{x:1}}]) assert.throws(()=>parseCandidate(JSON.stringify(value)));
  assert.equal(isConfigured(providerSettings({baseUrl:'',model:'',apiKey:''})),false);
});
test('compatibility transport sends credentials only in server header, handles cancellation, timeout and unsupported payload',async t=>{
  let mode='ok'; let received;
  const server=createServer(async(req,res)=>{
    let data='';for await(const chunk of req)data+=chunk;
    received={url:req.url,auth:req.headers.authorization,body:JSON.parse(data)};
    if(mode==='wait')return;
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(mode==='ok'?{choices:[{message:{content:'OK'},finish_reason:'stop'}]}:{content:'unsupported'}));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));t.after(()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)}));
  const settings=providerSettings({baseUrl:`http://127.0.0.1:${server.address().port}/v1`,model:'fixture-model',apiKey:'fixture-key',timeoutMs:5000});
  assert.equal(await completion(settings,[{role:'user',content:'hello'}],new AbortController().signal),'OK');
  assert.equal(received.url,'/v1/chat/completions');assert.equal(received.auth,'Bearer fixture-key');assert.ok(!JSON.stringify(received.body).includes('fixture-key'));
  mode='unsupported';await assert.rejects(completion(settings,[],new AbortController().signal),/不.*支持/);
  mode='wait';await assert.rejects(completion({...settings,timeoutMs:100},[],new AbortController().signal),/超时/);
  const cancelled=new AbortController();cancelled.abort();await assert.rejects(completion(settings,[],cancelled.signal),/取消/);
});
