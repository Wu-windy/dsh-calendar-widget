# 市场发布备注 · dsh-calendar-widget

面向 DeepSeek Harness 插件市场（dshmarket / Plugin Market）的上架文案与审核备注。
版本 **1.0.0** · 已验证 **DSH 0.2.2-rc.5**。

---

## 一、上传表单字段建议

| 字段 | 建议填写 |
| --- | --- |
| 名称（中文） | 日历事项 |
| 名称（英文） | Calendar widget |
| 包名 | `dsh-calendar-widget` |
| 版本 | `1.0.0` |
| 一句话简介 | 会话标题栏里的常驻日历：一眼看到今天最重要的事，点开管理未来 7 天。 |
| 标签 | `calendar` `productivity` `widget` `ui` `header` |
| 兼容版本 | DSH `0.2.2-rc.5`（槽位 API） |
| 许可证 | MIT（建议补 `license` 字段并附 `LICENSE`） |
| 官网 / 仓库 | `https://github.com/Wu-windy/dsh-calendar-widget` |
| 作者署名 | `Wu_windy`（仓库 owner 为 `Wu-windy`；公共目录按 owner 展示） |
| 图标 | 已包含原创 `icon.svg` |

> 上架前请先看文末「六、上传前检查清单」。

---

## 二、短描述（约 130 字，可直接粘贴）

在 DSH 会话标题栏右侧常驻一个日历入口：显示今天或未来 7 天内最近一条重要事项的标题与时间，多条时带数量角标。点击展开浮层，按天查看未来 7 天事项，可直接添加、勾选完成或删除。数据以 JSON 文档保存在浏览器 `localStorage`，同一来源的多个标签页自动同步；不写入会话日志、不发起网络请求、不消耗模型 token。

### English (short)

A resident calendar in the DSH session header: it shows today's or the next important event with its time, plus a count badge. Open it for the next seven days, add an event, tick it off, or delete it. Everything is one JSON document in the browser's `localStorage`, synced across tabs of the same origin — no session-log writes, no network requests, no model tokens.

---

## 三、详细描述（可直接粘贴）

### 它解决什么

DSH 的会话界面很适合长时间工作，但"今天还有什么没做"通常要切到别的应用去看。这个插件把一个小日历放回标题栏右侧——就在子代理、定时任务这些工具旁边，不打断当前会话。

### 主要功能

- **常驻摘要**：显示今天或未来 7 天内最近一条未完成事项的标题与时间；今天优先、重要优先，其次按最近。非今天的事项显示「明天 / 12/17 + 时间」，全天事项显示「全天」。
- **数量角标**：未来 7 天未完成事项多于 1 条时显示数量（`9+` 封顶）；存储异常时触发器右上出现提示点。
- **七日浮层**：点击展开，按天分组列出未来 7 天（含今天）的事项，显示时间、重要标记与完成状态。
- **快速添加**：标题（必填）、日期（今天到第 7 天）、时间（可选，24 小时制）、重要开关；校验错误会关联到对应字段并聚焦。
- **完成与删除**：勾选即完成、取消勾选恢复；删除即时生效。操作通过视觉隐藏的 `role="status"` 区域播报。
- **键盘与焦点**：打开后焦点进入浮层，Tab 在浮层内循环，Escape 关闭并把焦点交还触发器；删除后焦点留在浮层。
- **主题与语言**：只用 `--dsw-alias-*` 主题 token，深浅色一致；中文/英文文案，其他基线语言回退英文。
- **窄窗口适配**：标题栏容器宽度 ≤560px 时只保留图标与角标，避免挤压会话标题。

### 怎么用

1. 打开任意会话，标题栏右侧出现「日历」入口。
2. 点击入口，在浮层底部输入标题、选择日期（可加时间、勾选重要），点「添加」。
3. 在列表里勾选完成或点删除；刷新页面后数据仍在。

插件没有设置项，也不需要配置。

### 数据与隐私

- 数据是**一个 JSON 文档**，保存在当前浏览器 origin 的 `localStorage`，key 为 `dsh-calendar-widget:items:v1`，格式 `{ version, items }`。
- 每条事项包含 `id`、`title`、`date`（`YYYY-MM-DD`）、`time`（可选 `HH:mm`）、`important`、`done`。
- 读取时逐条校验；损坏或部分无法解析时会提示，并在第一次覆盖前把原始文本备份到 `dsh-calendar-widget:items:v1:corrupt-backup`。
- 写入前重新读取并按 id 合并，避免多个标签页互相覆盖；同源其他标签页通过 `storage` 事件同步。
- **不写入会话日志、不发起网络请求、不读取文件、不使用凭据、不消耗模型 token、无遥测。**
- 最多保存 500 条；卸载插件后数据仍留在浏览器，可在 DevTools 中删除该 key。

### 兼容性与依赖

- 已在 **DeepSeek Harness 0.2.2-rc.5** 验证，挂载点为 `conversation.session.header.utilities`（由 `@deepseek-ai/dsh-client-ui-conversation` 声明），`order: -4`。
- 运行时不 `require` 任何 Harness Client 包；只从浏览器模块表取 `react` 与 `react-dom`。
- 无 npm 运行时依赖；Host 半为空实现，仅用于让 Loader 挂载该行并提供 `./client`。

### 已知限制

- 槽位是 session 作用域，**打开会话时**才显示（没有会话时标题栏不渲染工具区）。
- 触发器与添加表单都限定未来 7 天，更远期的事项需要等它进入窗口。
- 数据按浏览器 origin 隔离，不跨设备、不跨浏览器；换端口或换 host 会得到新的存储空间。
- 日期与时间按浏览器本地时区解释，24 小时制；不提供重复提醒或系统通知。
- 删除即时生效，没有二次确认或撤销。

### 安装

- 市场一键安装，或 **Settings → Plugins → Add plugin** 选择插件目录。
- `dsh web --patch` 方式需要该 profile 先安装本包（`cordis.yml` 里的 `name` 是包名）。

---

## 四、更新说明（v1.0.0，2026-12-13）

首个公开版本：

- 会话标题栏常驻日历入口，显示今天或最近一条重要事项，带数量角标。
- 未来 7 天浮层：按天分组、添加、完成、删除。
- 浏览器 `localStorage` 单文档持久化，同源多标签页同步；损坏数据备份与保存失败提示。
- 完整键盘操作与焦点管理，深浅色主题适配，中英文文案。
- 无网络请求、无工具/提示词注册、无遥测。

---

## 五、审核备注（给市场审核/维护者）

- **扩展点**：只注册一个 Client 槽位 `conversation.session.header.utilities`（`id: calendar-widget`，`order: -4`），不替换任何内置 UI，不操作宿主 DOM，不向 `document.body` 追加应用（仅用 React portal 渲染自己的浮层）。
- **Host 半**：`export function apply(ctx)` 只注册一个空的 `ctx.effect` 生命周期锚点；没有 Host 服务、工具、提示词、文件系统或网络访问。
- **Client 半**：仅从浏览器模块表加载 `react` 与 `react-dom`；所有注册（字典、`storage` 监听、槽位）都在 `ctx.effect` 内，禁用插件即清理。
- **数据面**：仅 `localStorage` 两个 key（正式数据 + 损坏备份），无外发。
- **构建产物**：`index.js`（Host，ESM）与 `client.js`（`window.__ModuleLoader__.load` 信封），源码在 `src/`。
- **测试**：`node test/model.test.mjs` 15 项通过（日期、窗口、排序、触发器选择、校验、持久化、损坏备份、跨标签页合并、上限、失败路径、订阅）。
- **已验证**：`plugin_manager install_bundle` → `application: applied`；关闭/重新开启插件后槽位重新出现且 `active: true`。
- **未验证**：像素级视觉、真实深浅色对比度、真实点击流程（提交环境无浏览器截图能力）。审核时建议实际打开一次会话确认。

---

## 六、收录到 awesome-dsh-plugin（市场公共目录）

市场应用本身不接收插件条目；公共列表来自 [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)，提交一个 YAML 文件即可。

1. 准备**公开仓库** `https://github.com/Wu-windy/dsh-calendar-widget`，根目录有 `package.json`、`README.md`、`LICENSE`，并给仓库加上 `dsh-plugin` topic。
2. Fork `awesome-dsh-plugin/awesome-dsh-plugin`，只新增一个文件 `data/plugins/<owner>__<repo>.yml`：

```yaml
url: https://github.com/Wu-windy/dsh-calendar-widget
name: Wu-windy/dsh-calendar-widget
category: ui
description:
  en: "Resident calendar in the DSH session header: today's or the nearest important event, a seven-day agenda, and quick add, complete, and delete. State stays in the browser."
  zh: '在 DSH 会话标题栏常驻日历：显示今天或最近一条重要事项，展开管理未来 7 天，支持添加、完成与删除；数据仅保存在浏览器。'
```

3. 不要手改目录的 README（合并后 CI 自动生成），直接提 PR；通常一天内生效。
4. 建议同时创建 GitHub Release `v1.0.0`，附上 `dist/dsh-calendar-widget-1.0.0.tgz`。市场的安装顺序是「npm 包 → Release 预构建 tarball → 整仓源码」，有预构建包时用户安装更快、也不用跑构建脚本。
5. 截图可选：在**你自己的仓库**根目录放 `screenshots.json`，列 1–8 张图片路径；不声明时市场会尝试从 README 抽取。
6. 分类用 `ui`（界面扩展）；若 contributing.md 的分类表有更贴切的项，以它为准。

## 七、作者署名与仓库地址

- **公共目录没有独立的 `author` 字段**：`owner` 从 `url` 推导，列表里显示 `owner/repo`，头像来自 GitHub owner。所以"署名"就是你选择的 GitHub 账号（个人号或组织号都可以），不要求真实姓名，也不能指向别人的仓库。
- 通用市场索引格式里的 `author` 是**可选显示字符串**；npm 的 `author` 也是可选元数据（`名字 <邮箱> (网址)` 或对象）。两者都不要求实名，也不会覆盖 GitHub owner 这个身份。
- 本插件选择：仓库 `https://github.com/Wu-windy/dsh-calendar-widget`，`package.json` 的 `author` 为 `Wu_windy`。**GitHub 用户名不允许下划线**，所以仓库 owner 采用连字符形式 `Wu-windy`；如果实际账号不是这个，只需改 `package.json` 的 `repository` / `homepage` 与本节的 `url` / `name` 四处。
- 仓库需要带 `dsh-plugin` topic；描述要和代码一致、避免营销夸张；分类要匹配实际功能（审核会看）。
- 第三方代码/素材需要保留许可与署名；本插件图标为原创，无需额外署名。

## 八、English long description (condensed)

A resident calendar for the DSH session header. The trigger shows today's or the nearest important event with its time and a count badge; clicking it opens a seven-day agenda where you can add an event (title, date, optional time, important), tick items off, and delete them.

State is a single JSON document in the browser's `localStorage` (`dsh-calendar-widget:items:v1`), validated on read, merged on write so tabs do not clobber each other, and synced across tabs of the same origin. Unreadable data is reported and backed up before the first rewrite. The plugin writes no session events, makes no network requests, reads no files, uses no credentials, and registers no tools or prompt sections. Up to 500 events; the trigger and the add form cover the next seven days. The header entry only exists while a session is open.

Verified on DSH 0.2.2-rc.5 at `conversation.session.header.utilities` (order -4). No npm runtime dependencies; only `react` and `react-dom` from the browser module table.

---

## 九、上传前检查清单

- [x] `package.json` 已补 `repository` / `homepage` / `bugs` / `keywords`，`author` 为 `Wu_windy`，`license` 为 MIT。
- [x] 已附 `LICENSE`（MIT，2026 Wu_windy）；已移除 `private`（若永不发 npm 可加回）。
- [ ] 建好公开仓库 `https://github.com/Wu-windy/dsh-calendar-widget`（账号名若不同请改），加上 `dsh-plugin` topic；确认市场 YAML 里的 `url` / `name` 与实际 `owner/repo` 完全一致。
- [ ] 若发 npm：确认 `dsh-calendar-widget` 包名可用；被占用就改 `@你的scope/...` 并同步两个 patch 的 `name`（只走 GitHub 收录可跳过）。
- [ ] 市场 YAML 一条（`category: ui`，`en`/`zh` 描述），只改 `data/plugins/`，不要手改 README。
- [ ] 截图可选；若要，仓库根目录 `screenshots.json` + 图片，浅色/深色各一张。
- [ ] 复核 `meta.description` 与 README 对 7 天窗口、localStorage、500 条上限的描述一致。
- [ ] 合并后在新会话走一遍：添加 → 完成 → 删除 → 刷新 → 第二标签页同步。
