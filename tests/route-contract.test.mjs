import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';

const agents = fs.readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');

test('the documented v1 routes survive the product/governance boundary correction', () => {
  const routes = new Map(Array.from(agents.matchAll(/^\| ([^|]+?) \| `([^`]+)` \|$/gm), match => [match[1], match[2]]));
  const expected = {
    '我想做一个产品': 'project-setup / CLARIFICATION',
    '我想做一个后台管理系统': 'project-setup / INIT',
    '我想快速做一个后台管理系统原型': 'project-setup / INIT / Prototype-first',
    '帮我看看这个项目架构怎么样': 'project-setup / AUDIT',
    '这个项目有点乱，帮我整理一下继续做': 'project-setup / HYBRID',
    '帮我设计 tokens 规范': 'design-system',
    '帮我写一个登录页': 'frontend',
  };
  for (const [input, route] of Object.entries(expected)) assert.equal(routes.get(input), route, input);
  assert.match(agents, /第一行：INSTALL \/ INIT/);
  assert.match(agents, /第一行：Skill: frontend/);
});

test('Inspector integration is distinguished from installing the collaboration runtime', () => {
  assert.match(agents, /本仓库开发 DevInspector；Project OS 是本仓库采用的 AI 协作与文档规范/);
  assert.match(agents, /dev-inspector init\/doctor.*不执行 Project OS 安装流程/);
  assert.match(agents, /Project OS 安装 \/ 接入 \/ 检查请求进入 `INSTALL FLOW`/);
});
