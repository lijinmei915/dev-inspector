import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createServer} from 'vite';import {chromium} from 'playwright';

// Selection interaction regressions: blank clicks fall back to the whole page,
// frames survive host overflow and viewport edges, hover names the target,
// ArrowUp walks parents, the toolbar chip replaces the old label, and the
// follow input never covers the selected row.
test('selection overlay, blank-click fallback, hover label, parent shortcut and row-safe input placement', {timeout:45000}, async t => {
 const repo=path.resolve(import.meta.dirname,'..'),root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'di-selection-')));
 fs.symlinkSync(path.join(repo,'node_modules'),path.join(root,'node_modules'),'dir');fs.writeFileSync(path.join(root,'package.json'),'{}');
 fs.writeFileSync(path.join(root,'index.html'),'<meta charset="utf-8"><div id="app"></div><script type="module" src="/main.tsx"></script>');
 const source=name=>JSON.stringify(path.join(repo,'packages/dev-inspector/src',name));
 fs.writeFileSync(path.join(root,'main.tsx'),`import {createRoot} from 'react-dom/client';import {DevInspectorProvider} from ${source('DevInspectorProvider')};import DevInspector from ${source('DevInspector')};import ${source('dev-inspector.css')};createRoot(document.getElementById('app')!).render(<DevInspectorProvider config={{generationEndpoint:'/__dev/generation'}}><main id="host" style={{padding:24,width:760}}><div style={{display:'flex',gap:8}}><button id="first" data-component="Button" data-di-name="主操作" data-di-source="button1" data-di-source-revision="r1">新增客户</button><button id="neighbor" data-component="Button" data-di-name="次操作">导出</button></div><div id="clip" style={{overflow:'hidden',width:320,marginTop:24}}><table id="customers" data-di-name="客户表格" style={{width:640}}><thead><tr><th style={{width:100}}>客户名称</th><th>状态</th></tr></thead><tbody><tr><td><span>青禾商贸</span></td><td><span data-component="Badge" data-di-name="合作中">合作中</span></td></tr></tbody></table></div><section id="tall" data-di-name="超长区块" data-di-source="tall1" data-di-source-revision="r1" style={{height:1400,marginTop:24}}>长区块内容</section></main><DevInspector/></DevInspectorProvider>);`);
 const server=await createServer({configFile:false,root,cacheDir:path.join(root,'.vite-cache'),logLevel:'silent',esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,fs:{allow:[root,repo]}},plugins:[{name:'selection-api',configureServer(server){server.middlewares.use((req,res,next)=>{if(!req.url?.startsWith('/__dev/generation/'))return next();res.setHeader('Content-Type','application/json');res.end(JSON.stringify(req.url.endsWith('/capabilities')?{protocolVersion:2,configured:true,model:'engineering-fixture',token:'fixture',baseRevision:'r1',target:{label:'fixture',rootSelector:'#host'},systems:[{id:'none',label:'不选设计系统'}],index:{revision:'r1',nodes:[{id:'button1',selector:'[data-di-source="button1"]',component:'Button',label:'button'},{id:'tall1',selector:'[data-di-source="tall1"]',component:'section',label:'section'}],bindings:[{id:'table',nodeId:'table-call',selector:'#customers',label:'客户表格',reason:''}]}}:[]))})}}]});await server.listen();
 const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();await server.close();fs.rmSync(root,{recursive:true,force:true})});
 const page=await browser.newPage({viewport:{width:1280,height:800}});page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`,{waitUntil:'networkidle'});
 const bar=page.getByRole('region',{name:'悬浮设计工具条'}),input=bar.getByRole('textbox',{name:'描述设计修改'});
 const label=name=>page.getByRole('button',{name:`已选中 ${name}，打开属性面板`,exact:true});
 const hoverLabel=page.locator('.di-hover-label');
 const chip=bar.locator('.di-design-chip'),levels=chip.getByRole('button',{name:/^选区层级：/}),menu=page.getByRole('menu',{name:'选区层级'});
 const openLevels=async()=>{await levels.click();await menu.waitFor();};

 // Hover names the target and its size; tables hint the drill-in gesture.
 await page.locator('#first').hover();
 await hoverLabel.waitFor();assert.match(await hoverLabel.innerText(),/主操作/);assert.match(await hoverLabel.innerText(),/\d+×\d+/);
 assert.equal(await page.locator('[data-di-selection-frame="hover"]').count(),1);
 await page.getByText('青禾商贸',{exact:true}).hover();
 await hoverLabel.waitFor();assert.match(await hoverLabel.innerText(),/客户表格/);assert.match(await hoverLabel.innerText(),/双击选单元格/);

 // A resolvable object gets a solid frame with a passive name tag; controls move
 // into the toolbar chip and the purple label is gone.
 await page.locator('#first').click();await label('主操作').waitFor();
 await page.locator('.di-selection-frame--selected:not(.di-selection-frame--record-only)').waitFor();
 assert.equal(await page.locator('.di-selection-frame--selected:not(.di-selection-frame--record-only)').count(),1);
 assert.equal(await page.locator('.di-label').count(),0);
 await page.locator('.di-selection-tag').waitFor();assert.equal(await page.locator('.di-selection-tag').innerText(),'主操作');
 assert.equal(await levels.getAttribute('aria-label'),'选区层级：主操作');
 // Single outer frame: the round send button and icon buttons have no own border.
 const sendLook=await bar.getByRole('button',{name:'生成候选',exact:true}).evaluate(el=>{const s=getComputedStyle(el);return {radius:s.borderTopLeftRadius,width:el.getBoundingClientRect().width};});
 assert.equal(sendLook.radius,'50%');assert.ok(sendLook.width<=32);
 assert.equal(await bar.getByRole('button',{name:'已选中 主操作，打开属性面板'}).evaluate(el=>getComputedStyle(el).borderTopColor),'rgba(0, 0, 0, 0)');

 // Blank space never selects html/body/#app: it returns to whole-page mode.
 await page.mouse.click(1250,700);
 await chip.waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>document.querySelectorAll('html.di-selected,body.di-selected,#app.di-selected').length),0);
 assert.match(await input.getAttribute('aria-description'),/当前范围：当前整页/);
 await page.waitForFunction(()=>document.activeElement?.classList.contains('di-design-prompt'));

 // Double-click drills into a cell; record-only objects get a dashed frame and tag.
 await page.getByText('青禾商贸',{exact:true}).dblclick();await label('客户名称').waitFor();
 await page.locator('.di-selection-frame--selected.di-selection-frame--record-only').waitFor();
 assert.match(await levels.getAttribute('aria-label'),/仅记录/);assert.equal(await chip.getAttribute('data-record-only'),'true');
 await page.locator('#neighbor').hover();
 await hoverLabel.waitFor();assert.match(await hoverLabel.innerText(),/次操作/);assert.match(await hoverLabel.innerText(),/仅记录/);
 // The follow input must leave the whole row pickable.
 await page.waitForFunction(()=>{
   const bar=document.querySelector('.di-design-toolbar')?.getBoundingClientRect();
   const row=document.querySelector('#customers tbody tr')?.getBoundingClientRect();
   return bar&&row&&(bar.right<=row.left||bar.left>=row.right||bar.bottom<=row.top||bar.top>=row.bottom);
 });

 // Alt+ArrowUp walks parents even while the prompt has focus; bare ArrowUp works outside inputs.
 await page.keyboard.press('Alt+ArrowUp');await label('第 1 行').waitFor();
 await page.keyboard.press('Alt+ArrowUp');await label('客户表格').waitFor();
 await page.keyboard.press('Alt+ArrowUp');await label('容器').waitFor();
 await page.keyboard.press('Alt+ArrowUp');await label('页面主体').waitFor();
 // The level menu previews a level on hover and selects it on click.
 await page.getByText('青禾商贸',{exact:true}).dblclick();await label('客户名称').waitFor();
 await openLevels();
 await menu.getByRole('menuitemradio',{name:/客户表格/}).hover();
 await page.locator('.di-selection-frame--preview').waitFor();
 await menu.getByRole('menuitemradio',{name:/客户表格/}).click();await label('客户表格').waitFor();
 await page.locator('.di-selection-frame--preview').waitFor({state:'detached'});
 // Selection changes auto-focus the prompt; bare ArrowUp applies outside text inputs.
 await page.evaluate(()=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur()});
 await page.keyboard.press('ArrowUp');await label('容器').waitFor();

 // The menu's parent item and the chip's × mirror Alt+↑ and Esc.
 await page.getByText('青禾商贸',{exact:true}).dblclick();await label('客户名称').waitFor();
 await openLevels();await menu.getByRole('menuitem',{name:/选择上一层/}).click();await label('第 1 行').waitFor();
 await openLevels();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});await label('第 1 行').waitFor();
 await chip.getByRole('button',{name:'清除选区，返回整页',exact:true}).click();
 await chip.waitFor({state:'hidden'});
 await page.waitForFunction(()=>document.activeElement?.classList.contains('di-design-prompt'));

 // Host overflow cannot clip the frame: the second column extends past #clip.
 await page.getByText('合作中',{exact:true}).dblclick();await label('状态').waitFor();
 await page.locator('.di-selection-frame--selected.di-selection-frame--record-only').waitFor();
 const geometry=await page.evaluate(()=>{
   const frame=document.querySelector('.di-selection-frame--selected')?.getBoundingClientRect();
   const clip=document.getElementById('clip')?.getBoundingClientRect();
   const overlay=document.querySelector('.di-selection-overlay');
   return {frame:frame&&{left:frame.left,right:frame.right,top:frame.top,bottom:frame.bottom},clip:clip&&{right:clip.right},overlayOnBody:overlay?.parentElement===document.body};
 });
 assert.ok(geometry.frame&&geometry.clip);assert.ok(geometry.overlayOnBody);
 assert.ok(geometry.frame.right>geometry.clip.right,'frame must extend past the overflow-hidden wrapper');
 assert.ok(geometry.frame.left>=0&&geometry.frame.top>=0&&geometry.frame.right<=1280&&geometry.frame.bottom<=800);

 // Objects taller than the viewport clamp to the screen with a dashed open edge.
 await page.locator('#tall').click({position:{x:50,y:300}});await label('超长区块').waitFor();
 await page.waitForFunction(()=>{const frame=document.querySelector('.di-selection-frame--selected');return frame&&frame.getBoundingClientRect().height>600});
 const tall=await page.evaluate(()=>{
   const frame=document.querySelector('.di-selection-frame--selected');
   const rect=frame?.getBoundingClientRect();
   return rect&&{top:rect.top,bottom:rect.bottom,height:rect.height,topStyle:getComputedStyle(frame).borderTopStyle,bottomStyle:getComputedStyle(frame).borderBottomStyle};
 });
 assert.ok(tall);assert.ok(tall.top>=0&&tall.bottom>=798&&tall.height>=600);
 assert.equal(tall.bottomStyle,'dashed');assert.equal(tall.topStyle,'solid');
 // Once the selection scrolls away, the toolbar docks and offers to locate it.
 await page.locator('#first').click();await label('主操作').waitFor();
 await page.mouse.wheel(0,1200);
 const locate=bar.getByRole('button',{name:'定位 主操作',exact:true});await locate.waitFor();
 const docked=await bar.boundingBox();assert.ok(docked.y+docked.height>=700,'offscreen selection docks the toolbar at the bottom');
 await locate.click();
 await page.waitForFunction(()=>{const r=document.getElementById('first').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});
 await levels.waitFor();
 assert.deepEqual(errors,[]);
});
