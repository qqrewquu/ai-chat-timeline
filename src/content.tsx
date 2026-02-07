import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import type { ChatAdapter } from './adapters/interface'
import { chatgptAdapter } from './adapters/chatgpt'
import { geminiAdapter } from './adapters/gemini'
import {
  CODE_EVENT,
  COLLAPSE_EVENT,
  MESSAGE_EVENT,
  NAV_EVENT,
  TURN_EVENT,
} from './bridge/events'
import cssText from './index.css?inline'

/** 根据当前域名选择对应的适配器 */
const getAdapter = (): ChatAdapter => {
  const hostname = window.location.hostname
  if (hostname.includes('gemini.google.com') || hostname.includes('bard.google.com')) {
    console.log('[Chat Navigator] Using Gemini adapter')
    return geminiAdapter
  }
  return chatgptAdapter
}

const adapter = getAdapter()

const HOST_ID = 'chat-nav-host'
const ROOT_ID = 'chat-nav-root'
const STYLE_ID = 'chat-nav-style'
const MESSAGE_RETRY_MS = 500
const MESSAGE_MAX_ATTEMPTS = 12
const OBSERVER_DEBOUNCE_MS = 200
const NAVIGATION_POLL_MS = 400
const EXPANDED_WIDTH = '280px'
const COLLAPSED_WIDTH = '24px'

const mount = () => {
  console.log('[Chat Navigator] content script loaded')
  let host = document.getElementById(HOST_ID)
  if (!host) {
    host = document.createElement('div')
    host.id = HOST_ID
    host.style.position = 'fixed'
    host.style.top = '0'
    host.style.right = '0'
    host.style.width = EXPANDED_WIDTH
    host.style.height = '100vh'
    host.style.zIndex = '2147483647'
    host.style.display = 'block'
    ;(document.body ?? document.documentElement).appendChild(host)
  }

  host.style.transition = 'width 180ms ease'

  const applyCollapsed = (collapsed: boolean) => {
    host.style.width = collapsed ? COLLAPSED_WIDTH : EXPANDED_WIDTH
  }

  applyCollapsed(false)

  const shadowRoot = host.shadowRoot ?? host.attachShadow({ mode: 'open' })

  if (!shadowRoot.getElementById(STYLE_ID)) {
    const style = document.createElement('style')
    style.id = STYLE_ID
    style.textContent = cssText
    shadowRoot.appendChild(style)
  }

  let root = shadowRoot.getElementById(ROOT_ID) as HTMLDivElement | null
  if (!root) {
    root = document.createElement('div')
    root.id = ROOT_ID
    root.style.height = '100%'
    root.style.width = '100%'
    shadowRoot.appendChild(root)
  }

  if (!root.dataset.reactRoot) {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    )
    root.dataset.reactRoot = 'true'
    console.log('[Chat Navigator] UI mounted')
  }

  let lastMessageCount = -1
  let lastCodeCount = -1
  let lastTurnCount = -1
  let updateTimer: number | undefined
  let observer: MutationObserver | null = null
  let navTimer: number | undefined
  let lastPath = window.location.pathname
  const handleCollapse = (event: Event) => {
    const detail = (event as CustomEvent<{ collapsed?: boolean }>).detail
    applyCollapsed(Boolean(detail?.collapsed))
  }

  const dispatchData = () => {
    const messages = adapter.extractMessages()
    const codeBlocks = adapter.extractCodeBlocks?.() ?? []
    const turns = adapter.extractTurns?.() ?? []
    if (
      messages.length !== lastMessageCount ||
      codeBlocks.length !== lastCodeCount ||
      turns.length !== lastTurnCount
    ) {
      console.log(
        `[Chat Navigator] found ${messages.length} user messages, ${codeBlocks.length} code blocks, ${turns.length} turns`,
      )
      lastMessageCount = messages.length
      lastCodeCount = codeBlocks.length
      lastTurnCount = turns.length
    }
    window.dispatchEvent(new CustomEvent(MESSAGE_EVENT, { detail: messages }))
    window.dispatchEvent(new CustomEvent(CODE_EVENT, { detail: codeBlocks }))
    window.dispatchEvent(new CustomEvent(TURN_EVENT, { detail: turns }))
    return {
      messageCount: messages.length,
      codeCount: codeBlocks.length,
      turnCount: turns.length,
    }
  }

  const scheduleUpdate = () => {
    if (updateTimer) {
      window.clearTimeout(updateTimer)
    }
    updateTimer = window.setTimeout(dispatchData, OBSERVER_DEBOUNCE_MS)
  }

  const startObserver = () => {
    if (observer) return
    observer = new MutationObserver(() => scheduleUpdate())
    observer.observe(document.body, { childList: true, subtree: true })
  }

  const startNavigationWatcher = () => {
    if (navTimer) return
    navTimer = window.setInterval(() => {
      if (window.location.pathname !== lastPath) {
        lastPath = window.location.pathname
        window.dispatchEvent(new CustomEvent(NAV_EVENT))
      }
    }, NAVIGATION_POLL_MS)
  }

  const logMessages = (attempt: number) => {
    const { messageCount, codeCount, turnCount } = dispatchData()
    if (messageCount > 0 || codeCount > 0 || turnCount > 0) {
      return
    }
    if (attempt < MESSAGE_MAX_ATTEMPTS) {
      window.setTimeout(() => logMessages(attempt + 1), MESSAGE_RETRY_MS)
      return
    }
  }

  startObserver()
  startNavigationWatcher()
  window.addEventListener(COLLAPSE_EVENT, handleCollapse)
  logMessages(1)
}

try {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, { once: true })
  } else {
    mount()
  }
} catch (error) {
  console.error('[Chat Navigator] mount failed', error)
}
