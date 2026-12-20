/**
 * 会话模式切换（Client 半）。
 *
 * 入口有两个：
 *   - 会话行悬停时的动作条按钮（sidebar.workspaces.session.row.action）；
 *   - 会话右键菜单里的“切换模式…”（sidebar.workspaces.session.menu.item）。
 * 点开后弹出模式列表，选中即调用 Host 的 /session-preset/switch。
 */
window.__ModuleLoader__.load({
  id: 'dsh-session-preset-switch',
  factory: require => {
    const module = { exports: {} }
    const exports = module.exports

    const React = require('react')
    const inject = ['slots', 'sessions']
    const name = 'session-preset-switch'

    const STYLE_ID = 'dsh-sps-style'
    const PRESET_LABELS = {
      standard: '标准模式',
      chat: '对话模式',
      ptc: 'PTC 模式',
      minimal: '极简模式',
      cordis: 'Cordis 模式',
      liangshen: '梁神模式',
    }

    function presetLabel(preset) {
      return PRESET_LABELS[preset.id] ?? preset.name ?? preset.id
    }

    function ensureStyle() {
      const css = `
.dsh-sps-trigger{display:inline-flex;align-items:center;justify-content:center;gap:2px;height:22px;min-width:22px;padding:0 5px;border:0;border-radius:6px;background:transparent;color:inherit;font-size:11px;line-height:1;cursor:pointer;opacity:.72}
.dsh-sps-trigger:hover{background:rgba(127,127,127,.16);opacity:1}
.dsh-sps-header-chip{display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 9px;border:1px solid rgba(255,255,255,.22)!important;border-radius:999px!important;background:transparent!important;color:inherit!important;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap;box-shadow:none!important;appearance:none!important;-webkit-appearance:none!important}
.dsh-sps-header-chip:hover{background:rgba(255,255,255,.06)!important;border-color:rgba(255,255,255,.38)!important}
.dsh-sps-header-caret{font-size:9px;opacity:.55}
.dsh-sps-menu-item{display:flex;align-items:center;width:100%;padding:6px 10px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer;white-space:nowrap}
.dsh-sps-menu-item:hover{background:rgba(127,127,127,.14)}
.dsh-sps-overlay{position:fixed;inset:0;z-index:100000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.42);backdrop-filter:blur(2px)}
.dsh-sps-panel{width:min(460px,calc(100vw - 48px));max-height:min(620px,calc(100vh - 96px));display:flex;flex-direction:column;border-radius:14px;background:#1f2125;color:#f2f3f5;box-shadow:0 24px 80px rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.08);overflow:hidden;font-family:inherit}
@media (prefers-color-scheme:light){.dsh-sps-panel{background:#fff;color:#1f2329;border-color:rgba(0,0,0,.08)}}
.dsh-sps-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:18px 20px 12px}
.dsh-sps-title{font-size:16px;font-weight:600}
.dsh-sps-sub{margin-top:4px;font-size:12px;opacity:.62;line-height:1.5;max-width:340px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-sps-close{flex:none;width:26px;height:26px;border:0;border-radius:7px;background:transparent;color:inherit;font-size:18px;line-height:1;cursor:pointer;opacity:.6}
.dsh-sps-close:hover{background:rgba(127,127,127,.16);opacity:1}
.dsh-sps-body{padding:4px 12px 12px;overflow:auto}
.dsh-sps-note{padding:0 8px 10px;font-size:12px;opacity:.55;line-height:1.5}
.dsh-sps-empty{padding:18px 10px;font-size:13px;opacity:.6;text-align:center}
.dsh-sps-item{display:flex;align-items:flex-start;gap:10px;width:100%;padding:10px;border:0;border-radius:10px;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dsh-sps-item:hover:not(:disabled){background:rgba(127,127,127,.14)}
.dsh-sps-item:disabled{opacity:.45;cursor:not-allowed}
.dsh-sps-item[data-current="1"]{background:rgba(64,128,255,.14)}
.dsh-sps-check{flex:none;width:18px;height:18px;margin-top:1px;display:flex;align-items:center;justify-content:center;font-size:13px;color:#4c8dff}
.dsh-sps-item-main{min-width:0;flex:1}
.dsh-sps-item-name{font-size:13px;font-weight:600;display:flex;align-items:center;gap:6px}
.dsh-sps-badge{font-size:10px;font-weight:500;padding:1px 6px;border-radius:999px;background:rgba(64,128,255,.2);color:#6aa2ff}
.dsh-sps-item-desc{margin-top:3px;font-size:12px;opacity:.62;line-height:1.45;word-break:break-word}
.dsh-sps-error{margin:8px;padding:8px 10px;border-radius:8px;background:rgba(255,80,80,.14);color:#ff9a9a;font-size:12px;line-height:1.5}
.dsh-sps-toast{position:fixed;left:50%;bottom:48px;z-index:100001;transform:translateX(-50%);padding:9px 14px;border-radius:9px;background:rgba(20,22,26,.92);color:#fff;font-size:13px;box-shadow:0 10px 30px rgba(0,0,0,.35);opacity:0;transition:opacity .18s ease;pointer-events:none}
.dsh-sps-toast[data-show="1"]{opacity:1}
`
      const existing = document.getElementById(STYLE_ID)
      if (existing) {
        existing.textContent = css
        return
      }
      const style = document.createElement('style')
      style.id = STYLE_ID
      style.textContent = css
      document.head.appendChild(style)
    }

    function showToast(text) {
      const toast = document.createElement('div')
      toast.className = 'dsh-sps-toast'
      toast.textContent = text
      document.body.appendChild(toast)
      requestAnimationFrame(() => { toast.dataset.show = '1' })
      setTimeout(() => {
        toast.dataset.show = '0'
        setTimeout(() => toast.remove(), 250)
      }, 2200)
    }

    async function callJson(url, options) {
      const response = await fetch(url, {
        credentials: 'same-origin',
        headers: { accept: 'application/json', ...(options?.body === undefined ? {} : { 'content-type': 'application/json' }) },
        ...options,
      })
      let payload
      try {
        payload = await response.json()
      } catch {
        throw new Error(`接口返回了非 JSON 内容（HTTP ${response.status}）`)
      }
      if (!response.ok || payload?.ok !== true) {
        throw new Error(payload?.error ?? `请求失败（HTTP ${response.status}）`)
      }
      return payload
    }

    function closeOverlay(overlay) {
      overlay?.remove()
      document.removeEventListener('keydown', overlay?.__dshSpsKeydown ?? (() => {}))
    }

    function openPicker(ctx, sessionId, sessionTitle) {
      ensureStyle()
      document.querySelectorAll('.dsh-sps-overlay').forEach(node => node.remove())

      const overlay = document.createElement('div')
      overlay.className = 'dsh-sps-overlay'
      overlay.innerHTML = ''

      const panel = document.createElement('div')
      panel.className = 'dsh-sps-panel'
      panel.setAttribute('role', 'dialog')
      panel.setAttribute('aria-modal', 'true')
      panel.setAttribute('aria-label', '切换会话模式')

      const head = document.createElement('div')
      head.className = 'dsh-sps-head'
      const headText = document.createElement('div')
      const title = document.createElement('div')
      title.className = 'dsh-sps-title'
      title.textContent = '切换模式'
      const sub = document.createElement('div')
      sub.className = 'dsh-sps-sub'
      sub.textContent = sessionTitle || sessionId
      headText.append(title, sub)
      const close = document.createElement('button')
      close.type = 'button'
      close.className = 'dsh-sps-close'
      close.setAttribute('aria-label', '关闭')
      close.textContent = '×'
      close.addEventListener('click', () => closeOverlay(overlay))
      head.append(headText, close)

      const body = document.createElement('div')
      body.className = 'dsh-sps-body'
      const loading = document.createElement('div')
      loading.className = 'dsh-sps-empty'
      loading.textContent = '正在读取可用模式…'
      body.append(loading)

      panel.append(head, body)
      overlay.append(panel)
      overlay.addEventListener('click', event => { if (event.target === overlay) closeOverlay(overlay) })
      const onKeydown = event => { if (event.key === 'Escape') closeOverlay(overlay) }
      overlay.__dshSpsKeydown = onKeydown
      document.addEventListener('keydown', onKeydown)
      document.body.append(overlay)

      const render = payload => {
        body.textContent = ''
        const note = document.createElement('div')
        note.className = 'dsh-sps-note'
        note.textContent = '切换后从下一条消息开始生效；正在生成的会话需等回合结束后再切换。'
        body.append(note)

        const presets = Array.isArray(payload.presets) ? payload.presets : []
        if (presets.length === 0) {
          const empty = document.createElement('div')
          empty.className = 'dsh-sps-empty'
          empty.textContent = '没有可用的模式'
          body.append(empty)
          return
        }

        for (const preset of presets) {
          const item = document.createElement('button')
          item.type = 'button'
          item.className = 'dsh-sps-item'
          item.dataset.current = preset.id === payload.current ? '1' : '0'
          if (preset.broken === true) item.disabled = true

          const check = document.createElement('span')
          check.className = 'dsh-sps-check'
          check.textContent = preset.id === payload.current ? '✓' : ''
          const main = document.createElement('span')
          main.className = 'dsh-sps-item-main'
          const nameRow = document.createElement('span')
          nameRow.className = 'dsh-sps-item-name'
          nameRow.textContent = presetLabel(preset)
          if (preset.id === payload.current) {
            const badge = document.createElement('span')
            badge.className = 'dsh-sps-badge'
            badge.textContent = '当前'
            nameRow.append(badge)
          }
          const desc = document.createElement('span')
          desc.className = 'dsh-sps-item-desc'
          desc.textContent = preset.broken === true ? `不可用：${preset.brokenReason || '预设加载失败'}` : (preset.description || preset.id)
          main.append(nameRow, desc)
          item.append(check, main)

          item.addEventListener('click', async () => {
            if (preset.id === payload.current) { closeOverlay(overlay); return }
            const buttons = [...body.querySelectorAll('.dsh-sps-item')]
            buttons.forEach(button => { button.disabled = true })
            let errorBox = body.querySelector('.dsh-sps-error')
            errorBox?.remove()
            try {
              const result = await callJson('/session-preset/switch', {
                method: 'POST',
                body: JSON.stringify({ sessionId, agentPreset: preset.id }),
              })
              closeOverlay(overlay)
              showToast(`已切换到「${presetLabel(preset)}」`)
              try { await ctx.sessions.refreshProjections(sessionId) } catch {}
              try { await ctx.sessions.refresh() } catch {}
            } catch (error) {
              buttons.forEach(button => { if (button.dataset.current !== '1') button.disabled = false })
              errorBox = document.createElement('div')
              errorBox.className = 'dsh-sps-error'
              errorBox.textContent = error instanceof Error ? error.message : String(error)
              body.append(errorBox)
            }
          })
          body.append(item)
        }
      }

      callJson(`/session-preset/list?sessionId=${encodeURIComponent(sessionId)}`)
        .then(render)
        .catch(error => {
          body.textContent = ''
          const box = document.createElement('div')
          box.className = 'dsh-sps-error'
          box.textContent = error instanceof Error ? error.message : String(error)
          body.append(box)
        })
    }

    function RowActionButton(props) {
      return React.createElement(
        'button',
        {
          type: 'button',
          className: 'dsh-sps-trigger',
          title: '切换模式',
          'aria-label': '切换模式',
          onClick: event => {
            event.preventDefault()
            event.stopPropagation()
            openPicker(props.ctx, props.sessionId, props.displayTitle)
          },
        },
        '⇄',
      )
    }

    function MenuItem(props) {
      const [, setMenuOpen] = props.useMenuOpenState()
      return React.createElement(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          className: 'dsh-sps-menu-item',
          onClick: () => {
            setMenuOpen(false)
            openPicker(props.ctx, props.sessionId, props.displayTitle)
          },
        },
        '切换模式…',
      )
    }

    function HeaderChip(props) {
      const preset = props.useSessions(state => {
        const value = state.byId[props.sessionId]?.projectionValues?.agentPreset
        return typeof value === 'string' && value !== '' ? value : 'standard'
      })
      return React.createElement(
        'span',
        {
          role: 'button',
          tabIndex: 0,
          className: 'dsh-sps-header-chip',
          style: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '5px',
            height: '22px',
            padding: '0 9px',
            border: '1px solid rgba(255,255,255,.22)',
            borderRadius: '999px',
            background: 'transparent',
            color: 'inherit',
            fontSize: '12px',
            lineHeight: 1,
            cursor: 'pointer',
            whiteSpace: 'nowrap',
            boxShadow: 'none',
            appearance: 'none',
            WebkitAppearance: 'none',
          },
          title: '点击切换会话模式',
          onClick: event => {
            event.preventDefault()
            event.stopPropagation()
            openPicker(props.ctx, props.sessionId, '')
          },
          onKeyDown: event => {
            if (event.key !== 'Enter' && event.key !== ' ') return
            event.preventDefault()
            event.stopPropagation()
            openPicker(props.ctx, props.sessionId, '')
          },
        },
        presetLabel({ id: preset }),
        React.createElement('span', { className: 'dsh-sps-header-caret' }, '▾'),
      )
    }

    function apply(ctx) {
      ensureStyle()
      void fetch('/session-preset/client-ready', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          module: 'dsh-session-preset-switch',
          slots: [
            'sidebar.workspaces.session.row.action',
            'sidebar.workspaces.session.menu.item',
            'conversation.session.header.actions',
          ],
        }),
      }).catch(() => {})

      ctx.slots.inject('sidebar.workspaces.session.row.action', () =>
        ctx.slots.register(
          {
            name: 'sidebar.workspaces.session.row.action',
            id: 'session-preset-switch-row-action',
            order: 550,
          },
          props => React.createElement(RowActionButton, { ...props, ctx }),
        ),
      )

      ctx.slots.inject('sidebar.workspaces.session.menu.item', () =>
        ctx.slots.register(
          {
            name: 'sidebar.workspaces.session.menu.item',
            id: 'session-preset-switch-menu-item',
            order: 550,
          },
          props => React.createElement(MenuItem, { ...props, ctx }),
        ),
      )

      // 顶栏模式徽章：点一下即可切换当前会话（替换原生只读徽章）
      ctx.slots.inject('conversation.session.header.actions', () =>
        ctx.slots.register(
          {
            name: 'conversation.session.header.actions',
            id: 'agent-preset',
            order: -10,
            priority: -1,
          },
          props => React.createElement(HeaderChip, { ...props, ctx }),
        ),
      )
    }

    exports.apply = apply
    exports.inject = inject
    exports.name = name
    return module.exports
  },
})
