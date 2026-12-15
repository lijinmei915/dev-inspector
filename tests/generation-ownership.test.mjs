import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGeneration } from './helpers/load-generation.mjs';
const {validateShared}=await loadGeneration('ownership');

const config={id:'menu',label:'主导航',file:'menu.ts',selector:'#nav',mode:'config'};
const component={...config,file:'nav.tsx',mode:'component'};
const menu="import {MapPin} from './icons';\nexport const menu = [{ label: '客户地址', icon: MapPin, order: 1, visible: true }];\n";
const nav="import {menu} from './menu';\nexport function Nav(){return <nav>{menu.map(item=><a key={item.label}>{item.label}</a>)}</nav>}\n";

test('config mode: only literal data values change',()=>{
  validateShared(config,'menu.ts',menu,menu.replace('客户地址','收货地址').replace('order: 1','order: 3').replace('true','false'));
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu),/没有改动/);
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu.replace("}];","}, { label: '新增' }];")),/配置模式/);
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu.replace("'./icons'","'./other'")),/配置模式/);
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu.replace('icon: MapPin','icon: Other')),/配置模式/);
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu.replace('label:','title:')),/配置模式/);
  assert.throws(()=>validateShared(config,'menu.ts',menu,menu.replace('];','')),/语法错误/);
});

test('component mode: keeps exports, no new imports or risky capabilities',()=>{
  validateShared(component,'nav.tsx',nav,nav.replace('<nav>','<nav className="main-nav">'));
  assert.throws(()=>validateShared(component,'nav.tsx',nav,`import {x} from 'evil';\n${nav}`),/新增导入/);
  assert.throws(()=>validateShared(component,'nav.tsx',nav,nav.replace('export function Nav','function Nav')),/原有导出/);
  assert.throws(()=>validateShared(component,'nav.tsx',nav,nav.replace('<nav>','<nav>{String(window.name)}')),/不支持/);
  assert.throws(()=>validateShared(component,'nav.tsx',nav,nav.replace('<a key','<a dangerouslySetInnerHTML={{__html:""}} key')),/不支持/);
});
