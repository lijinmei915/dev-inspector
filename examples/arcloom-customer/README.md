# Arcloom 客户列表设计试点

> 用途：验证项目9作为设计依据，DevInspector 收集意图，AI 修改页面调用处并重载验收。
> 什么时候更新：运行方式、来源、试点范围或验收边界变化时。
> 不要写什么：第二份组件 API、Token 值清单或项目9规则正文。

从仓库根目录运行：

```bash
npm run dev:pilot
npm run check:pilot
npm run build:pilot
node scripts/check-arcloom-pilot.mjs --artifact
```

开发地址：`http://127.0.0.1:8773/`。默认读取同级 `项目9-fx-ui组件库`，需要其已有依赖；位置不同时用 `ARCLOOM_SOURCE=/绝对路径` 指定。该示例是本地源码联合验证，不是独立发布包；普通 demo、默认构建和核心测试不依赖项目9目录。

页面由项目9 `scripts/gen-list-page.mjs` 生成，只填业务数据和调用配置。`@/components/*` 直接解析到项目9真实源码，主题直接使用唯一公开装配入口，品牌通过其 `deriveThemeSeedVariables` 选择既有 demo 的 `#6d5dfc`。不复制组件 JSX、CSS 或 Manifest。

`vite.config.mts` 读取 ready 列表页 Build Kit、Agent 组件目录、原生成器 imports 和 Theme Contract，派生来源路径、版本指纹及任务约束；页面 Blocks 不冒充组件目录条目。源头变更后重启试点，重新建立基线与任务。`designGuidance` 只传递来源和约束，不授予修改来源的权限。

体验方式：点击“编辑”，选中表格或按钮，打开“标注”写设计目标，点击“发送给AI”保存任务并打开“设计任务”。任务包含对象、范围、项目9依据、源码位置、提交时页面数值和源码基线；刷新后可从右下角“设计任务”找回。该配置仅在试点显式启用，原 demo 仍走复制链路。

## 本地 AI 接力

任务保存到本示例 `.dev-inspector/tasks/`（已忽略），开发服务器提供同源本地接口。当前编程助手从仓库根目录直接读取、领取，再修改任务指定的调用处；该手动通道不启动模型，不使用自动生成通道的模型配置。

```bash
node scripts/design-task.mjs list
node scripts/design-task.mjs read <任务ID>
# 先读取要求、来源和约束；用浏览器原生截图保留修改前凭证，再领取。
node scripts/design-task.mjs attach <任务ID> before /绝对路径/before.png
node scripts/design-task.mjs start <任务ID>
# AI 完成修改和检查后回传；结果文件由 AI 根据实际检查填写。
node scripts/design-task.mjs report <任务ID> /绝对路径/result.json
node scripts/design-task.mjs attach <任务ID> after /绝对路径/after.png
```

结果格式：

```json
{
  "status": "review",
  "summary": "说明实际修改了什么及范围",
  "checks": [
    { "name": "检查名称", "status": "passed", "detail": "实际命令或浏览器结果" },
    { "name": "尚未执行的检查", "status": "not_run", "detail": "未执行原因" }
  ],
  "limitations": "说明未验证事项或写无"
}
```

`status` 为 `review` 或 `failed`；检查状态为 `passed / failed / not_run`。执行中断时同样通过 `report` 回传 `failed` 和实际原因，释放执行锁；不要删除锁后并发修改。同一时间只领取一个任务。源码或设计来源变化会拦截领取；来源在执行期间变化会被强制标为失败，不会自动回滚其他人的改动。

结果回传后，刷新原页面、检查真实效果，在任务面板“记录当前页面对比”，再“确认本次结果”或填写反馈退回。未检查项明确保留供人判断；失败检查禁止确认。退回会保留原基线与反馈、清空旧的执行后凭证，AI 可再次领取。同一任务不能自动覆盖已变化的源码，需要重新建立任务。

截图由 AI 使用浏览器原生能力获取并通过 CLI 附入，页面本身不自动截屏；未附时显示“尚未附原生截图”。截图对比、页面数值、源码对比各自标注，提交时 DOM 可能含预览，不冒充原始源码效果。只读 / 修改范围是任务约束与完整性检查，并非执行 AI 的文件系统沙箱。

页面数据全部为合成示例；“新增客户”只在本次浏览会话插入示例记录，重载恢复。不接数据库。搜索、顶部“全部 / 启用 / 停用客户”、分页和选中可交互；外壳导航来自项目9范例，不是已接通的业务路由。本轮只做桌面试点，不宣称完整移动端、权限、加载 / 错误状态或业务流程已验收。

第一轮两次任务的源码差异、截图、来源哈希，以及第二轮验收状态见 `../../tests/arcloom-customer-pilot.md`。

## 单页自动生成（v2，显式启用）

`AI 设计` 是新的候选执行入口，原来的 `设计任务` 手动接力仍独立保留。仅此试点登记 `generation` 服务端配置与 `generationEndpoint`；默认 demo、CLI init 和历史宿主不会自动开启。服务仅监听本机。

在**仓库根目录** `.env.local` 配置后重启 `npm run dev:pilot`：

```dotenv
DEV_INSPECTOR_AI_BASE_URL=https://your-provider.example/v1
DEV_INSPECTOR_AI_MODEL=your-model
DEV_INSPECTOR_AI_API_KEY=your-local-secret
```

地址应指向 Chat Completions 兼容服务的基础路径，执行器追加 `/chat/completions`。使用非流式文本消息协议；先点“测试模型连接”，再按真实模型验收矩阵测试。不要提交该文件或把密钥填到浏览器；未配置时明确显示待配置。默认请求超时 120 秒；候选检查失败最多自动修正两次，不自动装依赖或执行模型返回的命令。

使用步骤：

1. 在页面底部悬浮 `AI 设计` 工具条选择项目9 Arcloom 或不选；选择修改方式并直接填写要求。描述修改可收起，不必先开详情。
2. 局部修改点工具条“选择元素”，选中支持的按钮 / 表格 / 页面容器；工具条显示具体对象，原属性面板仍可用。点“改整页”清除选区；无法唯一定位或版本过期会阻止生成。候选详情可勾选“选择候选区域”点选。
3. 点“生成候选”后留在宿主视图，期间可取消。候选在独立端口运行，正式源码不变；结果到达后打开右侧“预览与记录”，平时也可手动打开。生成设置与任务历史默认折叠。
4. 所有必测检查通过后，点击“应用到源码并复测”。外部修改或来源变化会拒绝覆盖；应用后实际浏览器和构建失败会恢复本次写入。
5. 可继续基于当前已应用页面或正在查看的候选修改。应用后可撤销；若源码存在后续改动则拒绝撤销覆盖。

首版只写 `src/pages/customer-list.tsx` 和可选 `customer-list.css`。项目9模式复用 ready 骨架完整用法与真实组件 API，不接受局部视觉覆盖；不选模式可生成原生 React 页面。局部补充只在选中成对标签容器末尾追加，原有子项、事件和图标保留；共享声明、重复实例、组件内部未登记节点不自动扩大范围。

任务版本为 2，保存在 `.dev-inspector/generation-v2/`，与历史人工任务分开。刷新保留任务，服务重启后可恢复已通过候选的预览；执行期间重启会记录中断，事务仅恢复仍匹配本次写入的文件。最多保留三个运行中的候选预览，其余可按需恢复。

工程固定响应复测：`npm run check:generation`；它建立隔离消费副本，不覆盖本示例源码。**固定响应不证明真实模型生成质量或兼容性。** 验收矩阵和当前结果见 [单页生成验收](../../tests/generation-acceptance.md)。
