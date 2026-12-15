import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGeneration } from './helpers/load-generation.mjs';
const { sourceIndex, publicIndex } = await loadGeneration('source');
const { validateTargets, batchPlan, materializeBatch, remapTargets, mergeTargets, preservesReviewedOverlaps } = await loadGeneration('batch');
const code = 'export function Page(){return <main><h1>Old</h1><section><p>Keep</p><button onClick={()=>1}>Add</button></section><footer>Unchanged</footer></main>}';
function target(tag, changes = [{prop:'annotation:intent',from:'',val:'请修改'}], source=code) {
 const index=publicIndex(source,[]),node=index.nodes.find(node=>node.component===tag);
 return {key:tag,label:tag,scope:'selection',selection:{nodeId:node.id,revision:index.revision,selector:node.selector,label:tag},changes};
}
const request=targets=>({prompt:'修改这几处',scope:'page',action:'modify',targets});

test('batch patches share one immutable index, preserve outside bytes, and remap shifted target identities',()=>{
 const targets=[target('h1'),target('button')],r=request(targets);validateTargets(r,code,[]);
 const output=materializeBatch(code,r,{summary:'two',patches:[{key:'h1',replacement:'<h1>Much longer new title</h1>'},{key:'button',replacement:'<button onClick={()=>1}>Create customer</button>'}]});
 assert.equal(output.code,code.replace('<h1>Old</h1>','<h1>Much longer new title</h1>').replace('>Add</button>','>Create customer</button>'));
 const mapped=remapTargets(code,output.code,targets,[],output.edits);
 assert.notEqual(mapped[1].selection.nodeId,targets[1].selection.nodeId);
 assert.equal(mapped[1].selection.nodeId,publicIndex(output.code,[]).nodes.find(node=>node.component==='button').id);
 assert.ok(mapped.every(item=>item.selection.revision===publicIndex(output.code,[]).revision));
});

test('batch refuses omitted, repeated or extra targets and cannot turn local work into page overwrite',()=>{
 const r=request([target('h1'),target('button')]);
 for(const candidate of [{code},{patches:[{key:'h1',replacement:'<h1>X</h1>'}]},{patches:[{key:'h1',replacement:'<h1>X</h1>'},{key:'h1',replacement:'<h1>Y</h1>'}]},{patches:[{key:'h1',replacement:'<h1>X</h1>'},{key:'unknown',replacement:'<button>X</button>'}]}]) assert.throws(()=>materializeBatch(code,r,{summary:'bad',...candidate}));
});

test('preflight refuses stale, unsupported and conflicting targets before model generation',()=>{
 assert.throws(()=>validateTargets(request([{...target('h1'),selection:{...target('h1').selection,revision:'old'}}]),code,[]),/旧版本/);
 assert.throws(()=>validateTargets(request([target('h1',[{prop:'library-delete',from:'',val:'x'}])]),code,[]),/不支持/);
 assert.throws(()=>validateTargets(request([target('h1',[{prop:'font-size',from:'12px',val:'16px',valueKey:16}])]),code,[]),/不支持/);
 const a=target('h1',[{prop:'font-size',from:'12px',val:'16px'}]),b={...a,key:'alias',changes:[{prop:'font-size',from:'12px',val:'20px'}]};
 assert.throws(()=>validateTargets({...request([a,b]),reviewedOverlaps:true},code,[]),/不同要求/);
});

test('reviewed parent-child targets use one patch covering both requirements, retain child identity',()=>{
 const targets=[target('section'),target('p')],r=request(targets);
 assert.throws(()=>validateTargets(r,code,[]),/范围重叠/);r.reviewedOverlaps=true;validateTargets(r,code,[]);
 assert.deepEqual(batchPlan(code,targets).map(group=>group.targetKeys),[['section','p']]);
 const output=materializeBatch(code,r,{summary:'nested',patches:[{key:'section',replacement:'<section className="compact"><p>New text</p><button onClick={()=>1}>Add</button></section>'}]});
 const mapped=remapTargets(code,output.code,targets,[],output.edits);
 assert.equal(mapped[1].selection.nodeId,publicIndex(output.code,[]).nodes.find(node=>node.component==='p').id);
});

test('page and local requirements need review and every local target must remain uniquely locatable',()=>{
 const targets=[{key:'page',label:'整页',scope:'page',changes:[{prop:'annotation:intent',from:'',val:'保持布局'}]},target('h1')];
 assert.throws(()=>validateTargets(request(targets),code,[]),/范围重叠/);
 const r={...request(targets),reviewedOverlaps:true};validateTargets(r,code,[]);
 const output=materializeBatch(code,r,{summary:'page',code:code.replace('>Old</h1>','>New</h1>')});
 assert.equal(remapTargets(code,output.code,targets,[])[1].selection.nodeId,target('h1',undefined,output.code).selection.nodeId);
 assert.throws(()=>remapTargets(code,code.replace('<h1>Old</h1>','<h2>Lost</h2>'),targets,[]),/无法唯一/);
});

test('continuation keeps previous object requirements and replaces only the changed property',()=>{
 const before=[target('h1',[{prop:'component-text',from:'Old',val:'New'}]),target('button')];
 const next=mergeTargets(before,[target('button',[{prop:'annotation:intent',from:'',val:'再紧凑一点'}])]);
 assert.deepEqual(next[0],before[0]);assert.equal(next[1].changes.length,1);assert.equal(next[1].changes[0].val,'再紧凑一点');
});

test('exact prose conflicts with structured attributes and cannot be overridden by overlap review',()=>{
 const mixed=target('h1',[{prop:'annotation:intent',from:'',val:'字号改成20px'},{prop:'font-size',from:'12px',val:'16px'}]);
 assert.throws(()=>validateTargets({...request([mixed]),reviewedOverlaps:true},code,[]),/冲突/);
 const padding=target('button',[{prop:'annotation:intent',from:'',val:'内边距改为20px'},{prop:'padding-top',from:'0px',val:'16px'}]);
 assert.throws(()=>validateTargets(request([padding]),code,[]),/冲突/);
});

test('continuation prose overrides its previous exact value while preserving unrelated requirements and other objects',()=>{
 const before=[target('h1',[{prop:'component-text',from:'Old',val:'New'}]),target('button',[{prop:'padding',from:'0px',val:'16px'},{prop:'font-size',from:'12px',val:'18px'}])];
 const next=mergeTargets(before,[target('button',[{prop:'annotation:intent',from:'',val:'内边距改成20px'}])]);
 assert.deepEqual(next[0],before[0]);assert.equal(next[1].changes.find(change=>change.prop==='padding'),undefined);
 assert.equal(next[1].changes.find(change=>change.prop==='font-size').val,'18px');validateTargets(request(next),code,[]);
 const explicit=mergeTargets([target('button',[{prop:'annotation:intent',from:'',val:'内边距改成16px；圆角改成8px；布局再紧凑一些'}])],[target('button',[{prop:'padding-top',from:'16px',val:'20px'}])]);
 const changes=new Map(explicit[0].changes.map(change=>[change.prop,change.val]));
 assert.equal(changes.get('padding-top'),'20px');assert.equal(changes.get('padding-right'),'16px');assert.equal(changes.get('border-radius'),'8px');assert.match(changes.get('annotation:intent'),/布局再紧凑/);
 validateTargets(request(explicit),code,[]);
 assert.throws(()=>mergeTargets(before,[{...target('p'),key:'button'}]),/续改对象/);
});

test('global explicit prose conflicts are rejected even after overlap review, and new overlaps are not inherited',()=>{
 const page={key:'page',label:'整页',scope:'page',changes:[{prop:'annotation:intent',from:'',val:'所有字号改成20px'}]};
 const local=target('h1',[{prop:'font-size',from:'12px',val:'16px'}]);
 assert.throws(()=>validateTargets({...request([page,local]),reviewedOverlaps:true},code,[]),/整页要求冲突/);
 assert.doesNotThrow(()=>validateTargets({...request([page,target('h1',[{prop:'font-size',from:'12px',val:'20px'}])]),reviewedOverlaps:true},code,[]));
 const previous=[target('section'),target('p')];
 assert.equal(preservesReviewedOverlaps(code,previous,previous),true);
 assert.equal(preservesReviewedOverlaps(code,previous,[...previous,target('button')]),false);
 assert.equal(preservesReviewedOverlaps(code,previous,[...previous,target('h1')]),true);
});

test('parent patch remapping follows unique child identity after reorder and refuses ambiguous siblings',()=>{
 const before='export function Page(){return <section><p id="first">One</p><p id="second">Two</p></section>}';
 const targets=[target('section',undefined,before),target('p',undefined,before)];
 const output=materializeBatch(before,{...request(targets),reviewedOverlaps:true},{summary:'reorder',patches:[{key:'section',replacement:'<section><p id="second">Two</p><p id="first">Changed</p></section>'}]});
 const mapped=remapTargets(before,output.code,targets,[],output.edits);
 const nodes=sourceIndex(output.code).entries.filter(entry=>entry.component==='p');
 assert.equal(mapped[1].selection.nodeId,nodes[1].id);
 const ambiguous=before.replace(/ id="[^"]+"/g,'');
 const ambiguousTargets=[target('section',undefined,ambiguous),target('p',undefined,ambiguous)];
 const changed=materializeBatch(ambiguous,{...request(ambiguousTargets),reviewedOverlaps:true},{summary:'ambiguous',patches:[{key:'section',replacement:'<section><p>Two</p><p>Changed</p></section>'}]});
 assert.throws(()=>remapTargets(ambiguous,changed.code,ambiguousTargets,[],changed.edits),/无法唯一/);
});
