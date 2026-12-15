import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadGeneration } from './helpers/load-generation.mjs';
const { sourceIndex, publicIndex, instrument, materializeLocal, validateCode, inside } = await loadGeneration('source');
const code = `import {Button} from 'ui';
const columns = [{name:'客户'}];
function CustomerPage(){return <main><Button onClick={create}><span>+</span>新增客户</Button><table columns={columns}/><p>保留</p></main>}
export {CustomerPage};`;

test('source index resolves only unique component calls and native instrumentation stays in compiled output', () => {
  const binding = {id:'button',selector:'button',label:'主按钮',component:'Button'};
  const first = publicIndex(code,[binding]); assert.ok(first.bindings[0].nodeId);
  assert.equal(publicIndex(code.replace('<p>保留</p>','<Button>第二个</Button>'),[binding]).bindings[0].nodeId,null);
  const transformed = instrument(code,'page.tsx');
  assert.match(transformed.code,/data-di-source=/); assert.doesNotMatch(code,/data-di-source/);
  assert.ok(transformed.map.sourcesContent[0].includes('新增客户'));
});
test('local patches preserve every byte outside selected source and reject roots, events and shared declarations', () => {
  const entries = sourceIndex(code).entries;
  const button = entries.find(entry=>entry.component==='Button');
  const next = materializeLocal(code,button.id,{replacement:'<Button onClick={create}><span>+</span>添加客户</Button>'},'modify');
  assert.equal(next,code.replace('新增客户','添加客户'));
  assert.throws(()=>materializeLocal(code,button.id,{replacement:'<div>越界</div>'},'modify'),/根组件/);
  assert.throws(()=>materializeLocal(code,button.id,{replacement:'<Button>无事件</Button>'},'modify'),/事件/);
  const table=entries.find(entry=>entry.component==='table');
  const declaration={columns:"const columns = [{name:'新客户'}];"};
  assert.match(materializeLocal(code,table.id,{replacement:'<table columns={columns}/>',declarations:declaration},'modify'),/新客户/);
  const shared=code.replace('<p>保留</p>','<p>{columns.length}</p>');
  assert.throws(()=>materializeLocal(shared,sourceIndex(shared).entries.find(e=>e.component==='table').id,{replacement:'<table columns={columns}/>',declarations:declaration},'modify'),/其他对象/);
});
test('append can only add children after the existing children', () => {
  const p=sourceIndex(code).entries.find(entry=>entry.component==='p');
  assert.match(materializeLocal(code,p.id,{replacement:'<p>保留<span>补充</span></p>'},'append'),/补充/);
  assert.throws(()=>materializeLocal(code,p.id,{replacement:'<p>重写<span>补充</span></p>'},'append'),/追加/);
});
test('candidate validation rejects imports, executable browser powers and fake design system components', () => {
  const base="import {Button} from 'ui'; export function Page(){return <Button>确定</Button>}";
  assert.deepEqual(validateCode(base,['ui'],'Page',['Button'],{componentImports:{Button:'ui'}}),['ui']);
  for(const bad of ["import fs from 'node:fs'; export function Page(){return <div/>}","export function Page(){fetch('/secret');return <div/>}","export function Page(){return <iframe/>}","export function Page(){return <div dangerouslySetInnerHTML={{__html:'x'}}/>}"]) assert.throws(()=>validateCode(bad,['ui'],'Page'));
  assert.throws(()=>validateCode('function Button(){return <button/>};export function Page(){return <Button/>}',['ui'],'Page',['Button'],{componentImports:{Button:'ui'}}),/真实 API/);
  assert.throws(()=>validateCode(base.replace('<Button>','<Button className="bg-red-500">'),['ui'],'Page',['Button']),/视觉覆盖/);
  assert.throws(()=>validateCode(base.replace('<Button>','<Button unknown={1}>'),['ui'],'Other',['Button']),/具名导出/);
});
test('registered file paths cannot cross project root through a symlink', t => {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'di-path-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  fs.symlinkSync(os.tmpdir(),path.join(root,'outside'),'dir');
  assert.throws(()=>inside(root,'outside/secret.tsx'),/越界/);
});
