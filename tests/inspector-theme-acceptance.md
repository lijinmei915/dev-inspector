# Inspector 主题整理第一轮验收

> 用途：保留本轮视觉基准、对比结果与复测边界。
> 什么时候更新：主题迁移或组件替换需要与该基准比较时。
> 不要写什么：长期路线、未完成能力或其他项目的测试结论。

## 范围

2026-10-22，用户授权保留当前外观，先整理主题来源与项目9角色参考。基线源码为 `8ba6dde` 的七份 Inspector CSS；页面为已有 demo `http://127.0.0.1:8766/`，选中 `demo-block`，保留原有两条草稿（边框粗细与另一按钮的变体）。过程未刷新页面。

本轮提取 96 个局部主题变量，包含颜色、常用圆角、字体栈及面板阴影；四个文字色继续引用 `typography.json`。16 项 Arcloom 公开角色参考按实际 `1.0.0-draft.55` 合同核验，保留 experimental 标记，仅作参考，不是运行时绑定。未替换 Button / Input，未改项目9源码或本地安装副本。

## 截图证据

- [改动前原始截图](evidence/inspector-theme-round1/before.jpg)
- [改动后同状态截图](evidence/inspector-theme-round1/after.jpg)
- [对比指标与图片 SHA-256](evidence/inspector-theme-round1/audit.json)

两张图片均为截图工具原生返回的 JPEG，1826 × 1281，来自同一浏览器、页面滚动位置、面板位置、焦点和草稿状态；直接比较解码后的 RGB，最终复拍有 **3,863 个像素差异，约 0.17%**，集中在选中标签及少量文字区域。不将中途出现过的零差异截图比较作为最终结论。未裁剪、拼接、重新编码或修图；不因计算样式一致就宣称像素完全一致。颜色弹层另外完成前后检查；不把焦点/悬停状态不同的截图算作同状态像素比较。

## 验证结果

| 检查 | 结果 |
|------|------|
| 页面及 Inspector 360 个元素的文字、class、位置尺寸与 16 项计算样式 | 同状态差异 0，包含宿主元素 |
| 七份 CSS 的 selector、规则/声明顺序、important 与展开局部变量后的声明值 | 872 条规则、4,126 条声明一致；包含 hover / focus / disabled 规则 |
| 主题作用域 | 仅 Inspector 边界声明 96 个变量；宿主根节点的 `--di-color-action-primary` 为空，面板内为原紫色 |
| 宿主 token 扫描 | 运行时仅扫描 `:root`；本主题不进入该列表 |
| 原有草稿 | 两条均保留，未重置或改写 |
| 生成同步与项目9公开角色合同检查 | 通过 |
| `npm run typecheck`、`npm test` | 通过，37 项测试通过 |
| `npm run build` | workspace / demo / 双包构建通过 |
| `npm run test:consumer` | 真实 tgz 安装、开发入口、CSS 与生产隔离通过 |
| 文档运行时检查 | `bash scripts/check-runtime.sh .` 通过 |

## 复测方法与边界

1. 使用当前 demo 选择普通容器，固定浏览器尺寸、页面与面板滚动位置、草稿、焦点及鼠标位置；先截图再改动。
2. 运行 `npm run check:theme`；更新 JSON 时先运行 `node scripts/build-inspector-theme.mjs`，再检查 CSS 构建，不直接手改派生 CSS。
3. 对照实际项目9合同执行 `node scripts/build-inspector-theme.mjs --check --arcloom-contract <合同JSON路径>`。普通构建不要求同级项目9存在。
4. 比较前后截图及布局、颜色、字体、边框、阴影、间距等计算样式；检查色板弹层、主按钮状态及宿主页面。悬停或焦点不一致时先统一状态，不能直接归因于视觉回归。

原始 CSS、前后完整计算样式和额外弹层截图保留在本次聊天的 `theme-round1` 可视化目录；仓库保留主截图与摘要指标。本轮结果只证明当前视觉整理的等价性，不能据此宣称项目9组件兼容、全部主题槽已映射或所有交互场景已通过视觉验收。
