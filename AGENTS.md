# DevInspector 协作规则

本仓库开发页面设计检查与 AI 修改工具 DevInspector。按用户当前需求直接开展工作，不输出流程路由标签，也不要求先安装治理框架。

## 开始工作

- 先查看工作区状态，保护用户已有改动；已有授权不重复确认。
- 项目现状看 `PROJECT.md`，当前交接看 `HANDOFF.md`；按任务需要查阅文档，不要求每次通读。
- 产品规则看 `docs/product/README.md`，组件交互看 `docs/design/component-index.md`，token 规则看 `docs/design/tokens.md`。
- 用户明确要求只探讨或只检查时，不改文件；实现任务先简述方案，按已确认范围执行。
- 用中文直接说明结果、验证和限制，不把内部调度术语作为回复前缀。

## 实现边界

- runtime 位于 `packages/dev-inspector`；Vite 服务端与 CLI 位于 `packages/dev-inspector-vite`；demo 位于 `packages/demo`。
- 沿用现有组件、布局和设计 tokens。修改交互时覆盖 hover、focus-visible、禁用、加载、失败和恢复状态。
- 保持当前配色，除非用户明确要求改变。项目9等外部来源保持只读，不顺带修改宿主或共享组件。
- 候选通过检查并由用户应用前，不覆盖正式源码。应用与撤销校验基线，不覆盖外部改动。
- 模型密钥只留在服务端私有配置，不进入前端、日志或提交；生产构建不得包含 Inspector、任务接口或模型配置。
- 固定响应、人工回传和真实模型结果分别标记；未执行或失败的验收不能写成通过。
- `.ai/`、`.project-os/`、`docs/data/` 是保留的历史提案、备份和图谱，不是当前规则来源，也不自动采纳或提交。

## 常用命令与验证

- `npm run dev`：demo；`npm run dev:pilot`：依赖本机项目9的客户列表试点。
- `npm run typecheck`：类型检查；`npm test`：自动回归；`npm run build`：workspace 构建。
- 改选择、草稿或预览时，运行对应核心测试和浏览器用例，参见 `docs/TESTING.md`。
- 改发布、CLI 或服务端边界时，运行 `npm run test:consumer`，验证真实打包消费与生产隔离。
- 改试点时按需运行 `npm run check:pilot`、`npm run build:pilot`。
- 改文档后运行 `bash scripts/check-runtime.sh .`；它只检查本项目文档入口与本地链接。
- 验证范围应匹配改动；报告实际执行的检查，不用旧证据冒充本轮结果。

## 文档与提交

- 文档边界见 `docs/DOCUMENTATION.md`。小任务更新交接；状态变化更新 PROJECT；结构变化记 CHANGELOG；决策原因记 DECISIONS。
- 因误操作引入问题时，在 `docs/LESSONS.md` 记录原因和避免复发的措施。
- 不擅自删除已有工作，不执行破坏性 Git 操作。只提交用户授权的范围；未经明确要求不提交、不推送。
- 本地提交后说明提交号，并询问是否推送；用户已授权推送时直接按授权执行。
