# dsh-session-preset-switch 🔀

**DeepSeek Harness（DSH）会话模式切换器**：在对话顶栏或会话右键菜单直接点选，把**任意会话**切换到另一个 agent 预设（模式）。

DSH 原生只允许“从未跑过回合”的会话改模式；只要聊过一轮，顶栏的模式徽章就是只读的，官方 `agentPresets.select` 会报 `agent-preset/locked`。这个插件补上了缺失的那一步：仍然写官方认可的 `agent-preset/selected` 事件，所以恢复会话、继续聊天、新建回合都会按新模式走。

English summary at the bottom.

## 功能

| 入口 | 位置 | 说明 |
| --- | --- | --- |
| 顶栏模式徽章 | 对话头部右侧 | 点“标准模式 / PTC 模式 ▾”弹出模式列表，选中即切换 |
| 右键菜单 | 会话行右键 → “切换模式…” | 不离开列表即可切换 |
| HTTP 接口 | `/session-preset/*` | 给脚本批量切换用，见下文 |

切换面板会显示预设名称、描述和当前模式；加载失败的预设会置灰并显示原因。

## 解决什么问题

DSH 的会话元数据里绑定了一个 agent preset。原生切换接口的可用性投影是：

- `unrecorded` / `recorded`：可以切换；
- 一旦出现 `turn/start` → 永久变成 `started`：**不能再切换**。

所以历史会话在 UI 里全都“锁死”。本插件绕过的是“能不能点”的限制，不是事件格式：

- **会话已加载且空闲**：`agentPresets.recompose(agent.ctx, preset)` 换装，然后向活日志追加 `agent-preset/selected`；
- **会话未加载（冷会话）**：`sessionData.open(sessionId, { mode: 'write' })` 打开存储，追加同一事件并 `flush`；
- 同时同步 `sessionProjectionCache`，让**侧栏徽章**立刻更新（否则只改日志时，列表仍显示旧模式）。

### 生效范围

- **从下一条消息开始生效**，不改写历史轮次，也不改聊天正文；
- 正在跑回合的会话会被拒绝（HTTP 409 `session-busy`），等回合结束再切；
- 只切换模式，不会创建、修复或安装预设本身。

## 安装

**方式一：插件市场（推荐）**

打开 DSH「插件市场」→「直接安装」，粘贴：

```
github:Hyper-pp/dsh-session-preset-switch
```

**方式二：CLI**

```bash
dsh plugin --profile desktop add github:Hyper-pp/dsh-session-preset-switch
```

装好后重启 DSH（或让 HMR 生效）。插件是 bundle 形式，入口由 `cordis.patch.yml` 自动注入，无需手工改配置。

> **如果之前装过本地开发版**（包名 `@dsh-local/session-preset-switch`）：先在插件管理里停用/移除旧的本地 bundle，再安装本仓库版本，避免两个同名功能插件同时注册插槽。

### 从本地目录安装（开发）

```bash
dsh plugin --profile desktop add file:C:/path/to/dsh-session-preset-switch
```

## 使用

1. 在左侧会话列表右键任意会话 → **切换模式…**；
2. 也可以直接点开某个会话，点顶栏右侧的模式徽章；
3. 在弹窗里选目标模式，看到“已切换到…”即可。下一条消息会用新模式。

> 如果目标会话正在生成回复，会提示“这个会话正在跑回合，等它结束后再切换”。

## HTTP 接口

插件在 DSH Web 服务上注册了本地路由（同源、仅监听本机回环地址）：

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/session-preset/list?sessionId=...` | 列出所有可用预设 + 该会话当前模式 |
| POST | `/session-preset/switch` | body `{ "sessionId": "...", "agentPreset": "ptc" }` |
| POST | `/session-preset/sync-cache` | body `{ "sessionIds": ["..."] }`，批量修投影缓存 |
| GET | `/session-preset/status` | 插件 / client bundle 状态，排查用 |

批量切换示例（PowerShell）：

```powershell
$body = @{ sessionId = 'session-xxxx'; agentPreset = 'ptc' } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:4101/session-preset/switch' `
  -ContentType 'application/json' -Body $body
```

> `agentPreset` 必须是当前 DSH 里真实存在的预设 id（`standard`、`ptc`、`chat` 等，取决于你安装的模式插件）。接口没有额外鉴权，依赖 DSH 只监听本机；不要把 DSH Web 端口暴露到公网。

## 安全设计

- **只追加一个事件**：`agent-preset/selected`，不重写会话正文，不改历史消息；
- **不碰归档**：只处理你点选或 API 指定的会话；
- **运行中拒绝**：检测 `turnBoundary.openTurnStartSeq`，避免在回合中途换装；
- **缓存同步**：切换后同时更新 `sessionProjectionCache`，避免“日志对了、界面没变”；
- **无外部请求**：不联网、不上传任何会话内容。

## 兼容性

- DSH `>=0.3.0-rc.3`（`0.3.0-rc.4` 历史实测；`0.4.0-rc.1` 已验证可加载并列出预设）；
- 纯 ESM，无第三方运行时依赖；Host 侧只用 DSH 注入的 `webServer`、`sessionData`、`agents`、`agentPresets` 服务；
- Client 侧使用 DSH 的 slot 机制，不修改 DSH 安装目录。

## 目录结构

```
.
├─ index.js            # Host：HTTP 路由、活/冷会话切换、投影缓存同步
├─ client.js           # Client：顶栏徽章、右键菜单、切换面板
├─ cordis.patch.yml    # bundle 入口声明
├─ package.json
├─ docs/icon.svg
└─ test/smoke.test.mjs
```

## 开发 / 验证

```bash
npm test          # 静态 smoke test
npm run check     # node --check index.js client.js
```

本插件在 DSH Desktop `0.3.0-rc.4`、Windows 上实测：顶栏徽章、右键菜单两个入口均可用；冷会话和活会话均能切换，侧栏徽章同步更新。2026-12-29 在 `0.4.0-rc.1` 上已确认放宽 `engines.dsh` 后可加载，状态/预设列表接口返回 200，客户端已注册两个入口插槽。

## License

MIT

---

## English

**dsh-session-preset-switch** is a DeepSeek Harness plugin that lets you switch **any** session to another agent preset from the sidebar or the conversation header. DSH's native selector locks a session once its first turn starts (`agent-preset/locked`); this plugin writes the same official `agent-preset/selected` event through the supported service paths, so resumed sessions and new turns use the new preset.

- Entry points: header badge, right-click menu.
- Live idle sessions: `agentPresets.recompose` + append event.
- Cold sessions: `sessionData.open({ mode: 'write' })` + append + flush.
- Also syncs `sessionProjectionCache`, so the sidebar badge updates immediately.
- Takes effect on the **next turn**; running sessions return HTTP 409 `session-busy`.
- Tested with DSH Desktop `0.3.0-rc.4` on Windows; verified loading and preset listing on `0.4.0-rc.1` after widening `engines.dsh`.

Install from the plugin market with `github:Hyper-pp/dsh-session-preset-switch`, or:

```bash
dsh plugin --profile desktop add github:Hyper-pp/dsh-session-preset-switch
```

MIT licensed.
