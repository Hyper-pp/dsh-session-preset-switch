/**
 * 会话模式切换（Host 半）。
 *
 * 为什么不用官方 `agentPresets.select`：它只允许“从未开始过回合”的会话改模式
 * （`agentPresetSelectable` 一旦遇到 turn/start 就永久变成 started，见
 * dsh-agent-preset-registry/src/index.ts:403-422），而已有会话几乎都跑过回合。
 * 本插件因此自己实现：
 *   - 会话已加载且空闲：recompose 换装 + 向活日志追加 agent-preset/selected；
 *   - 会话未加载：用 sessionData 打开存储、追加同一事件并 flush。
 * 两条路径写的都是官方认可的事件类型，恢复/继续对话会按最后一条事件选预设。
 *
 * 对外提供两个本地 HTTP 路由（客户端插件调用）：
 *   GET  /session-preset/list?sessionId=...  → 预设目录 + 该会话当前模式
 *   POST /session-preset/switch              → { sessionId, agentPreset }
 */
const MAX_BODY_BYTES = 64 * 1024
const ROUTE_PREFIX = '/session-preset'
const CLIENT_ENTRY_ID = 'dsh-session-preset-switch'

export const name = 'session-preset-switch'
export const inject = ['webServer', 'sessionData', 'agents', 'agentPresets']

function httpError(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  response.end(body)
}

async function readJsonBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw httpError(413, 'body-too-large', '请求体超过 64KB')
    chunks.push(chunk)
  }
  if (size === 0) return {}
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw httpError(400, 'bad-json', '请求体不是合法 JSON')
  }
}

function presetRows(presets) {
  return presets
    .map(preset => ({
      id: preset.id,
      name: preset.name ?? preset.id,
      description: preset.description ?? '',
      order: preset.order ?? 0,
      broken: preset.broken !== undefined,
      brokenReason: preset.broken === undefined ? undefined : String(preset.broken?.message ?? preset.broken ?? '不可用'),
    }))
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'zh-CN'))
}

async function readCurrentPreset(ctx, sessionId) {
  const agent = ctx.agents.get(sessionId)
  if (agent !== undefined) {
    return { current: ctx.agentPresets.composedPreset(agent.ctx) ?? null, live: true }
  }
  let data
  try {
    data = await ctx.sessionData.open(sessionId, { mode: 'read' })
  } catch (error) {
    throw httpError(404, 'session-not-found', `找不到会话 ${sessionId}：${error instanceof Error ? error.message : String(error)}`)
  }
  const entry = data.getState('agentPreset')
  return { current: entry !== undefined && entry.meta.error !== true ? entry.value : null, live: false }
}

/**
 * 把刚写入的 agentPreset 同步进投影缓存。
 * 冷会话的侧栏徽章只读 session_projcache 的快照（api-session/list.ts 的
 * summarizeCold → getProjectionsFromCache），日志改了但缓存没改，界面就一直是旧值。
 * 这里沿用缓存里原有的 identity，只替换 agentPreset 一行。
 */
async function syncProjectionCache(ctx, sessionId, presetId, seq) {
  const cache = ctx.get('sessionProjectionCache')
  if (cache === undefined) return false
  const table = cache.table
  if (table === undefined) return false
  const record = table.get(sessionId)
  if (record === undefined) return false
  const rows = structuredClone(record.rows)
  const previous = rows.agentPreset
  rows.agentPreset = { ver: Number(previous?.ver ?? 1), seq: Number(seq), val: presetId }
  await table.put(sessionId, { identity: record.identity, rows })
  return true
}

async function switchPreset(ctx, sessionId, presetId) {
  const presets = await ctx.agentPresets.list()
  if (!presets.some(preset => preset.id === presetId)) {
    throw httpError(400, 'unknown-preset', `未知模式：${presetId}`)
  }

  const agent = ctx.agents.get(sessionId)
  if (agent !== undefined) {
    const boundary = ctx.agents.turnBoundaryOf(agent.session)
    if (boundary.openTurnStartSeq !== null) {
      throw httpError(409, 'session-busy', '这个会话正在跑回合，等它结束后再切换')
    }
    if (ctx.agentPresets.composedPreset(agent.ctx) !== presetId) {
      await ctx.agentPresets.recompose(agent.ctx, presetId)
    }
    const event = agent.session.append('agent-preset/selected', { agentPreset: presetId })
    const cacheSynced = await syncProjectionCache(ctx, sessionId, presetId, event.seq)
    return { mode: 'live', current: presetId, cacheSynced }
  }

  let data
  try {
    data = await ctx.sessionData.open(sessionId, { mode: 'write' })
  } catch (error) {
    throw httpError(404, 'session-not-found', `找不到会话 ${sessionId}：${error instanceof Error ? error.message : String(error)}`)
  }
  let seq
  try {
    seq = Number(data.seq)
    data.append([
      { type: 'agent-preset/selected', seq, time: Date.now(), data: { agentPreset: presetId } },
    ])
    await data.flush()
  } finally {
    await data.close()
  }
  const cacheSynced = await syncProjectionCache(ctx, sessionId, presetId, seq)
  return { mode: 'stored', current: presetId, cacheSynced }
}

export function apply(ctx) {
  let clientReady = null
  const handle = async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost')
    if (url.pathname === `${ROUTE_PREFIX}/client-ready` && request.method === 'POST') {
      try {
        const body = await readJsonBody(request)
        clientReady = { at: new Date().toISOString(), ...body }
        sendJson(response, 200, { ok: true })
      } catch (error) {
        sendJson(response, error?.status ?? 400, {
          ok: false,
          code: error?.code ?? 'bad-request',
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }
    if (url.pathname === `${ROUTE_PREFIX}/status` && (request.method === 'GET' || request.method === 'HEAD')) {
      const modules = ctx.get('clientModules')
      const graph = modules === undefined ? undefined : modules.graph()
      const entry = graph === undefined ? undefined : graph.entries.find(candidate => candidate.id === CLIENT_ENTRY_ID)
      sendJson(response, 200, {
        ok: true,
        entry: entry ?? null,
        clientPath: modules === undefined ? null : modules.clientPath(CLIENT_ENTRY_ID) ?? null,
        clientReady,
      })
      return
    }
    if (url.pathname === `${ROUTE_PREFIX}/list` && (request.method === 'GET' || request.method === 'HEAD')) {
      const sessionId = url.searchParams.get('sessionId')
      if (sessionId === null || sessionId === '') {
        sendJson(response, 400, { ok: false, code: 'missing-session', error: '缺少 sessionId' })
        return
      }
      try {
        const presets = presetRows(await ctx.agentPresets.list())
        const state = await readCurrentPreset(ctx, sessionId)
        sendJson(response, 200, { ok: true, sessionId, presets, ...state })
      } catch (error) {
        sendJson(response, error?.status ?? 500, {
          ok: false,
          code: error?.code ?? 'internal',
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    if (url.pathname === `${ROUTE_PREFIX}/switch` && request.method === 'POST') {
      try {
        const body = await readJsonBody(request)
        if (typeof body.sessionId !== 'string' || body.sessionId === '') {
          throw httpError(400, 'missing-session', '缺少 sessionId')
        }
        if (typeof body.agentPreset !== 'string' || body.agentPreset === '') {
          throw httpError(400, 'missing-preset', '缺少 agentPreset')
        }
        const result = await switchPreset(ctx, body.sessionId, body.agentPreset)
        sendJson(response, 200, { ok: true, sessionId: body.sessionId, ...result })
      } catch (error) {
        sendJson(response, error?.status ?? 500, {
          ok: false,
          code: error?.code ?? 'internal',
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    if (url.pathname === `${ROUTE_PREFIX}/sync-cache` && request.method === 'POST') {
      try {
        const body = await readJsonBody(request)
        const ids = Array.isArray(body.sessionIds)
          ? body.sessionIds.filter(id => typeof id === 'string' && id !== '')
          : []
        if (ids.length === 0) throw httpError(400, 'missing-sessions', '缺少 sessionIds')
        let synced = 0
        const failures = []
        for (const sessionId of ids) {
          try {
            const data = await ctx.sessionData.open(sessionId, { mode: 'read' })
            const entry = data.getState('agentPreset')
            if (entry === undefined || entry.meta.error === true || typeof entry.value !== 'string') {
              failures.push({ sessionId, reason: 'no-preset-state' })
              continue
            }
            if (await syncProjectionCache(ctx, sessionId, entry.value, entry.meta.seq)) synced += 1
            else failures.push({ sessionId, reason: 'no-cache-record' })
          } catch (error) {
            failures.push({ sessionId, reason: error instanceof Error ? error.message : String(error) })
          }
        }
        sendJson(response, 200, { ok: true, requested: ids.length, synced, failures })
      } catch (error) {
        sendJson(response, error?.status ?? 500, {
          ok: false,
          code: error?.code ?? 'internal',
          error: error instanceof Error ? error.message : String(error),
        })
      }
      return
    }

    sendJson(response, 404, { ok: false, code: 'not-found', error: '没有这个接口' })
  }

  ctx.effect(
    () => {
      return ctx.webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, auth: 'anonymous', handler: handle })
    },
    'session-preset-switch: routes',
  )
}
