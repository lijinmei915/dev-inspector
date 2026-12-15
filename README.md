# DevInspector

> 用途：告诉使用者这是什么项目、怎么启动、怎么接入别的项目。
> 什么时候更新：项目定位、安装方式、入口说明或对外使用方式变化时。
> 不要写什么：AI 运行细则、当前交接、详细历史、内部路由实现。

DevInspector 是一个面向本地页面的组件语义检查与 AI 任务生成工具。

它的目标是让你在页面上直接看到：

- 当前选中的组件或元素
- 组件的变体、状态、尺寸和 token
- 当前修改会被整理成什么 AI 任务
- 外部项目如何接入自己的组件和 token 说明

---

## 怎么开始

本仓库用于本地开发和验证。

```bash
npm install
npm run dev
```

启动后访问 `http://127.0.0.1:8765/`，用来调试 Inspector 和设计库能力；`npm run dev:demo` 是同一启动入口的兼容命令。

如果默认端口已被占用，可以指定其他端口：

```bash
npm run dev -- --port 8766
```

开发和接入只需本项目的 npm 命令与插件配置，无需安装额外的工程治理框架。

本地有同级项目9 Arcloom 时，可运行 `npm run dev:pilot` 打开 `http://127.0.0.1:8773/` 客户列表设计试点。它直接消费项目9真实组件与列表页骨架，验证点选、口述设计任务及源码修改；现已提供显式启用的“AI 设计”候选预览 / 检查 / 应用 / 撤销入口，模型需在本机配置；真实模型验收仍待执行。启动要求和当前边界见 [试点说明](examples/arcloom-customer/README.md)。默认 demo 和构建不依赖该目录。

---

## 怎么安装到别的项目

只接入 Dev Inspector 到 Vite + React 项目：

```bash
npm i @lijinmei-810/dev-inspector
npm i -D @lijinmei-810/dev-inspector-vite
npx dev-inspector init
npx dev-inspector doctor
```

`init` 会生成项目侧配置入口 `src/dev-inspector.config.ts`，并使用开发态动态导入，生产构建不包含 Inspector。

---

## 协作文档

- AI 运行规则：`AGENTS.md`
- 当前项目状态：`PROJECT.md`
- 当前交接上下文：`HANDOFF.md`
- 产品文档入口：`docs/product/README.md`
- 组件与交互规则：`docs/design/component-index.md`
- Token 规则：`docs/design/tokens.md`
