# dsh-calendar-widget

DSH Web UI 会话标题栏右上角的常驻日历小部件。适配 **DeepSeek Harness 0.2.2-rc.5**（本机 `desktop` profile 已验证）。

> 仓库：<https://github.com/Wu-windy/dsh-calendar-widget> · 作者：Wu_windy · 许可证：MIT

## 功能

- **常驻位**：`conversation.session.header.utilities`（标题栏右对齐工具区，`order: -4`，紧挨内置的定时任务入口 `schedule-catalog`，位于「更多」菜单左侧、子代理相关控件旁边）。该槽位由 `@deepseek-ai/dsh-client-ui-conversation` 声明，`replaceRisk: none`。
- **触发器**：显示今天或未来 7 天内最近一条未完成事项的标题与时间（今天优先、重要优先，其次最近）；未来 7 天未完成事项多于 1 条时显示数量角标（`9+` 封顶）。非今天的事项显示「明天 / 12/17 + 时间」，全天事项显示「全天」。无事项时显示「日历」。触发器和浮层使用同一个 7 天集合，不会出现「按钮显示某条、浮层里找不到」。
- **浮层**（portal 到 `document.body`，`position: fixed`，不再被标题栏裁剪）：
  - 未来 7 天（含今天）按天分组，显示时间、重要标记、完成状态；
  - 勾选完成 / 取消完成，删除单条事项；操作通过视觉隐藏的 `role="status"` 区域播报；
  - 底部快速添加：标题（必填）、日期（默认今天，限制在 `[今天, 今天+6]`）、时间（可选，`HH:mm`）、重要开关；校验错误与对应字段关联（`aria-invalid` / `aria-describedby`），并聚焦到出错字段。
  - 打开时焦点进入浮层容器，Tab 在浮层内循环，Escape 关闭并把焦点还给触发器；删除后焦点回到浮层。
- **本地持久化**：一个 JSON 文档写入 `localStorage`，key 为 `dsh-calendar-widget:items:v1`：
  ```json
  { "version": 1, "items": [{ "id": "…", "title": "评审", "date": "2026-12-14", "time": "09:30", "important": true, "done": false }] }
  ```
  读取时逐条校验（日期必须真实、时间必须 `HH:mm`、重复 id 丢弃、最多 500 条）。写入前重新读取存储文档并按 id 合并，避免两个标签页互相覆盖；同一 origin 的其他标签页通过 `storage` 事件同步（包括整库清空）。损坏或部分无法解析时，浮层给出提示，并在第一次覆盖前把原始文本备份到 `dsh-calendar-widget:items:v1:corrupt-backup`；写失败（配额、隐私模式）时触发器右上出现提示点、浮层顶部显示原因。
- **主题与语言**：只用 `--dsw-alias-*` 主题 token；界面文案经 `ctx.locale` 注册（`en` / `zh`，其余基线语言回退英文），跟随 DSH 语言切换。

## 安装

### 方式 A：插件管理器（推荐）

1. 把本目录放在任意位置（例如 `E:\AI Space\个人资料\dsh-calendar-widget`）。
2. **Settings → Plugins → Add plugin** 选择该目录；或由代理调用 `plugin_manager` 的 `install_bundle`，`target` 传本目录绝对路径。
3. `package.json` 里的 `dsh.bundle.patch` 会把 `calendar-widget` 行自动插入 profile，不需要手工改 profile 的 `cordis.patch.yml`。
4. 打开或刷新一次 Web UI；`dsh.client.immediately` 使 Client bundle 在启动时加载，打开任意会话即可在标题栏右侧看到入口。

本机已按此方式安装成功（`application: applied`，槽位占用者中可见 `dsh-calendar-widget`）。

### 方式 B：`--patch` 层

```powershell
dsh web --patch "E:\AI Space\个人资料\dsh-calendar-widget\cordis.yml"
```

`cordis.yml` 只插入一行；`name` 是包名，因此**该 profile 必须已经安装本包**（方式 A 的 `dsh plugin add` 或插件管理器）。它适合"包已装、但需要在另一个 Web profile 里显式启用"的场景。Desktop 应用运行的 profile 是 `desktop`，与 `dsh web` 的 `web` profile 分开安装。

### 关闭 / 卸载

- 关闭：**Settings → Plugins** 里关闭 `dsh-calendar-widget`；`ctx.effect` 会移除标题栏入口、跨标签页监听和样式，`localStorage` 数据保留。
- 卸载：同一页面的 **Remove**（或 `plugin_manager remove_bundle`）；数据仍留在浏览器里，如需清除可在 DevTools 删除该 key。

## 测试与验证

本机已执行：

| 检查 | 结果 |
| --- | --- |
| `tsc -p tsconfig.host.json` / `tsc -p tsconfig.client.json`（strict） | 0 错误 |
| `node --check index.js` / `node --check client.js` | 通过 |
| `node test/model.test.mjs`（日期、窗口、排序、触发器选择、校验、持久化、损坏备份、跨标签页合并、上限、失败路径、订阅） | 15 项通过 |
| `plugin_manager install_bundle` | `application: applied` |
| 关闭 → 重新开启 `calendar-widget` 行（强制加载新一代 Client 模块） | 槽位重新出现，`active: true`，组件未在渲染时崩溃 |
| Client 槽位查询 `conversation.session.header.utilities` | `calendar-widget`，order `-4`，active `true`，紧邻 `schedule-catalog` |
| 独立 UI/UX 评审（子代理，对照本机 0.2.2-rc.5 主题与标题栏 CSS） | 13 条建议；P0/P1 全部修复（表单溢出、深色对比度、窗口外静默保存、焦点/键盘闭环、存储异常反馈），P2/P3 的可用性项已修复 |
| 浏览器内视觉、点击流程、深浅色 | **未验证**：本会话没有页面截图/浏览器控制能力 |

手工验证步骤：

1. 打开一个会话，标题栏右侧应出现「日历」按钮；点击后浮层出现在按钮下方，窄窗口时向上翻转。
2. 添加「明天 09:30 评审」并勾选「重要」：触发器立即变成该条（「明天 09:30」+ 标题）。
3. 再添加两条未来 7 天内的事项：触发器右上出现数字角标；点开浮层可见按天分组。
4. 勾选完成后标题加删除线；删除按钮移除该行并把焦点留在浮层；空列表显示空态文案。
5. 日期选择器只允许今天到第 7 天；手动改成窗口外日期会提示「请选择未来 7 天内的日期」。
6. 刷新页面：数据仍在（DevTools → Application → Local Storage → 当前 origin → `dsh-calendar-widget:items:v1`）。
7. 打开第二个同 origin 标签页：在一边增删，另一边跟随更新。
8. 在 Settings 里临时关闭插件：入口消失、无残留样式；重新开启后入口回来。

数据检查（浏览器控制台）：

```js
JSON.parse(localStorage.getItem('dsh-calendar-widget:items:v1'))
```

## 源码与构建

```
dsh-calendar-widget/
├─ src/host.ts        # Host 半：apply(ctx)、生命周期锚点
├─ src/client.ts      # Client 半：模型 / 存储 / React 组件 / slot 注册
├─ src/ambient.d.ts   # 模块表里 react、react-dom 的最小声明
├─ scripts/emit.mjs   # 把 tsc 的 CommonJS 输出包进 __ModuleLoader__ 信封
├─ index.js           # 构建产物（Host 半）
├─ client.js          # 构建产物（Client 半，已提交，安装即用）
├─ cordis.patch.yml   # bundle patch（安装时自动生效）
├─ cordis.yml         # --patch 层
├─ locale/en.json     # 插件管理器标题/描述
├─ locale/zh.json
├─ icon.svg           # 原创日历图标
└─ test/model.test.mjs
```

重新构建（需要 TypeScript 5.6+）：

```powershell
pnpm install
pnpm run build          # tsc 两次 + scripts/emit.mjs
pnpm test
```

本仓库构建时用的是无全局 `node`/`tsc` 的环境，等价的执行方式：

```powershell
$env:PATH = "<node-bin>;$env:PATH"
node <pnpm.mjs> --package=typescript@5.6.3 dlx tsc -p tsconfig.host.json
node <pnpm.mjs> --package=typescript@5.6.3 dlx tsc -p tsconfig.client.json
node scripts/emit.mjs
```

## 设计说明

- **为什么状态在浏览器**：安装型 Client bundle 没有受支持的 Client → Host 通道。`ctx.remote.*` 只承载随发行版生成的 Typert Remote 命名空间，`host.call` 只属于动态 Cordis 包，`ctx.storage` / `ctx.storageDomain` 在 Host 侧无法被浏览器直接调用。同类第三方 UI 插件（例如 `dsh-cost-meter`）同样用 `localStorage` 保存页面状态。因此本插件把"本地 JSON 文档"落在浏览器，而不是伪造一条跨进程存储通道。
- **没有 DOM 注入**：通过 `ctx.slots.inject` + `ctx.slots.register` 占用已分配空间的槽位；浮层用 `react-dom` 的 `createPortal` 挂在 `document.body`，不改宿主节点、不追加第二个应用。
- **清理**：字典、跨标签页监听、槽位入口都注册在 `ctx.effect` 里；组件内的 30 秒换日计时器、`pointerdown`/`resize` 监听随组件卸载清理。
- **兼容性**：槽位名与 `order` 写在 `src/client.ts` 顶部区域；若未来 DSH 改动标题栏槽位，只需替换 `conversation.session.header.utilities`。`dsh.client.inject` 声明了 `@deepseek-ai/dsh-client-ui-conversation` 与 `@deepseek-ai/dsh-client-locale`，只用于激活排序，不 `require` 任何 Harness Client 包。

## 已知限制

- 槽位是 session 作用域：**打开会话时**才显示（没有会话时标题栏不渲染工具区，内置子代理/定时任务入口同样如此）。
- 触发器与添加表单都限定在未来 7 天（含今天）：更远期的事项需要等它进入窗口，或改用其它记录方式；这是为了不出现「保存了却看不见」的状态。
- 最多 500 条；达到上限时添加会提示先删除。
- 数据按浏览器 origin 隔离，不跨设备、不跨浏览器；换端口或换 host 会得到新的存储空间。
- 日期与时间按浏览器本地时区解释，时间为 24 小时制，不做时区换算或重复提醒。
- 删除即时生效，没有二次确认或撤销（删除后焦点与播报保留在浮层内）。
- 标题栏容器宽度 ≤560px 时只保留图标与角标，`aria-label` 仍带完整摘要；这是为了不挤压会话标题。
- 刚修改 `client.js` 后，HMR 通常会重载该 Client 模块；若页面仍显示旧版本，刷新一次即可。
