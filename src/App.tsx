import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChatMessage, ChatTurn, CodeBlock, AttachmentType } from './adapters/interface'
import {
  CODE_EVENT,
  COLLAPSE_EVENT,
  MESSAGE_EVENT,
  NAV_EVENT,
  TURN_EVENT,
} from './bridge/events'
import { t } from './i18n'

// 附件类型对应的 emoji 图标
const ATTACHMENT_ICONS: Record<AttachmentType, string> = {
  image: '📷',
  video: '🎬',
  audio: '🎵',
  pdf: '📄',
  document: '📝',
  spreadsheet: '📊',
  presentation: '📽️',
  archive: '📦',
  code: '💻',
  link: '🔗',
  file: '📎',
}

function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [codeBlocks, setCodeBlocks] = useState<CodeBlock[]>([])
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [activeTab, setActiveTab] = useState<'messages' | 'code'>('messages')
  const [query, setQuery] = useState('')
  const [collapsed, setCollapsed] = useState(false)
  const [activeMessageId, setActiveMessageId] = useState<string | null>(null)
  const minimapRef = useRef<HTMLDivElement | null>(null)
  const [scrollContainer, setScrollContainer] = useState<HTMLElement | null>(null)
  const [scrollInfo, setScrollInfo] = useState({
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
  })

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ChatMessage[]>).detail
      if (Array.isArray(detail)) {
        setMessages(detail)
      }
    }

    window.addEventListener(MESSAGE_EVENT, handler)
    return () => window.removeEventListener(MESSAGE_EVENT, handler)
  }, [])

  useEffect(() => {
    const handler = () => {
      setActiveTab('messages')
      setQuery('')
    }

    window.addEventListener(NAV_EVENT, handler)
    return () => window.removeEventListener(NAV_EVENT, handler)
  }, [])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<CodeBlock[]>).detail
      if (Array.isArray(detail)) {
        setCodeBlocks(detail)
      }
    }

    window.addEventListener(CODE_EVENT, handler)
    return () => window.removeEventListener(CODE_EVENT, handler)
  }, [])

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<ChatTurn[]>).detail
      if (Array.isArray(detail)) {
        setTurns(detail)
      }
    }

    window.addEventListener(TURN_EVENT, handler)
    return () => window.removeEventListener(TURN_EVENT, handler)
  }, [])

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent(COLLAPSE_EVENT, { detail: { collapsed } }),
    )
  }, [collapsed])

  useEffect(() => {
    const findScrollContainer = (element?: HTMLElement | null) => {
      let current = element ?? null
      while (current) {
        const style = window.getComputedStyle(current)
        const overflowY = style.overflowY
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          current.scrollHeight > current.clientHeight
        ) {
          return current
        }
        current = current.parentElement
      }

      const fallback = document.scrollingElement
      return fallback instanceof HTMLElement ? fallback : null
    }

    const baseElement =
      turns[0]?.element ?? messages[0]?.element ?? codeBlocks[0]?.element
    setScrollContainer(findScrollContainer(baseElement))
  }, [turns, messages, codeBlocks])

  useEffect(() => {
    const target = scrollContainer ?? document.scrollingElement
    if (!(target instanceof HTMLElement)) return

    const update = () => {
      setScrollInfo({
        scrollTop: target.scrollTop,
        scrollHeight: target.scrollHeight,
        clientHeight: target.clientHeight,
      })
    }

    update()
    target.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      target.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [scrollContainer])

  useEffect(() => {
    if (messages.length === 0) {
      setActiveMessageId(null)
      return
    }

    const container = scrollContainer
    const containerRect = container?.getBoundingClientRect()
    const centerLine = containerRect
      ? containerRect.height / 2
      : window.innerHeight / 2
    const bandDistance = 80
    const bandTop = centerLine - bandDistance
    const bandBottom = centerLine + bandDistance
    let candidateId: string | null = null
    let candidateDistance = Infinity
    let bestOverallId: string | null = null
    let bestOverallDistance = Infinity
    let fallbackId: string | null = null

    messages.forEach((message) => {
      if (!fallbackId) {
        fallbackId = message.id
      }
      if (!message.element) return
      const rect = message.element.getBoundingClientRect()
      const top = containerRect ? rect.top - containerRect.top : rect.top
      const bottom = containerRect ? rect.bottom - containerRect.top : rect.bottom
      const center = (top + bottom) / 2
      const distance = Math.abs(center - centerLine)
      if (distance < bestOverallDistance) {
        bestOverallDistance = distance
        bestOverallId = message.id
      }
      if (center >= bandTop && center <= bandBottom) {
        if (distance < candidateDistance) {
          candidateDistance = distance
          candidateId = message.id
        }
      }
    })

    setActiveMessageId(() => {
      if (candidateId) {
        return candidateId
      }
      return bestOverallId ?? fallbackId
    })
  }, [messages, scrollContainer, scrollInfo.scrollTop, scrollInfo.clientHeight])

  const normalizedQuery = query.trim().toLowerCase()

  const filteredMessages = useMemo(() => {
    if (!normalizedQuery) return messages
    return messages.filter((message) =>
      message.content.toLowerCase().includes(normalizedQuery),
    )
  }, [messages, normalizedQuery])

  const items = useMemo(
    () =>
      filteredMessages.map((message) => {
        const normalized = message.content.replace(/\s+/g, ' ').trim()
        const label =
          normalized.length > 15 ? `${normalized.slice(0, 15)}...` : normalized
        const icons =
          message.attachments?.map((type) => ({
            type,
            emoji: ATTACHMENT_ICONS[type],
            url: message.attachmentIconUrls?.[type],
          })) ?? []
        return { ...message, label, icons }
      }),
    [filteredMessages],
  )

  const filteredCodeBlocks = useMemo(() => {
    if (!normalizedQuery) return codeBlocks
    return codeBlocks.filter((block) => {
      const haystack = `${block.language} ${block.preview}`.toLowerCase()
      return haystack.includes(normalizedQuery)
    })
  }, [codeBlocks, normalizedQuery])

  const codeItems = useMemo(
    () =>
      filteredCodeBlocks.map((block) => {
        const label =
          block.preview.length > 20
            ? `${block.preview.slice(0, 20)}...`
            : block.preview
        return { ...block, label }
      }),
    [filteredCodeBlocks],
  )

  const minimapSegments = useMemo(() => {
    if (turns.length === 0) return []
    const weights = turns.map((turn) =>
      Math.min(400, Math.max(40, turn.content.length)),
    )
    const total = weights.reduce((sum, value) => sum + value, 0) || 1
    return turns.map((turn, index) => ({
      id: `${turn.id}-${index}`,
      role: turn.role,
      heightPct: (weights[index] / total) * 100,
    }))
  }, [turns])

  const viewportStyle = useMemo(() => {
    const { scrollTop, scrollHeight, clientHeight } = scrollInfo
    if (!scrollHeight || scrollHeight <= clientHeight) {
      return { top: '0%', height: '100%' }
    }
    const maxScroll = scrollHeight - clientHeight
    const heightPct = (clientHeight / scrollHeight) * 100
    const topPct = Math.min(100 - heightPct, (scrollTop / maxScroll) * 100)
    return { top: `${topPct}%`, height: `${heightPct}%` }
  }, [scrollInfo])

  const scrollToRatio = (ratio: number) => {
    const target = scrollContainer ?? document.scrollingElement
    if (!(target instanceof HTMLElement)) return
    const maxScroll = Math.max(0, target.scrollHeight - target.clientHeight)
    const clamped = Math.min(1, Math.max(0, ratio))
    target.scrollTop = Math.round(maxScroll * clamped)
  }

  const handleMinimapPointer = (clientY: number) => {
    const rect = minimapRef.current?.getBoundingClientRect()
    if (!rect) return
    const ratio = (clientY - rect.top) / rect.height
    scrollToRatio(ratio)
  }

  useEffect(() => {
    const handleMove = (event: PointerEvent) => {
      if (event.buttons !== 1) return
      handleMinimapPointer(event.clientY)
    }

    window.addEventListener('pointermove', handleMove)
    return () => window.removeEventListener('pointermove', handleMove)
  }, [scrollContainer])

  if (collapsed) {
    return (
      <div className="flex h-full w-full items-start justify-center bg-white/90 pt-3 text-slate-900 shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
        <button
          className="flex h-10 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-xs font-semibold text-slate-500 shadow-sm transition hover:border-slate-300 hover:text-slate-900"
          onClick={() => setCollapsed(false)}
          aria-label={t('expandAriaLabel')}
          title={t('expand')}
        >
          {'<'}
        </button>
      </div>
    )
  }

  return (
    <div className="relative flex h-full w-full flex-col gap-3 bg-white/95 p-4 text-slate-900 shadow-[0_10px_30px_rgba(0,0,0,0.12)]">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-500">
          {t('title')}
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">
            {activeTab === 'messages' ? items.length : codeItems.length}
          </span>
          <button
            className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-[10px] font-semibold text-slate-500 shadow-sm transition hover:border-slate-300 hover:text-slate-900"
            onClick={() => setCollapsed(true)}
            aria-label={t('collapseAriaLabel')}
            title={t('collapse')}
          >
            {'>'}
          </button>
        </div>
      </div>

      <input
        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm outline-none ring-0 transition focus:border-slate-300 focus:shadow"
        placeholder={t('search')}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />

      <div className="grid grid-cols-2 gap-2 text-xs font-semibold text-slate-500">
        <button
          className={`rounded-lg border px-2 py-1 ${
            activeTab === 'messages'
              ? 'border-slate-300 bg-white text-slate-900 shadow-sm'
              : 'border-transparent bg-slate-100 hover:bg-slate-200'
          }`}
          onClick={() => setActiveTab('messages')}
        >
          {t('tabConversation')}
        </button>
        <button
          className={`rounded-lg border px-2 py-1 ${
            activeTab === 'code'
              ? 'border-slate-300 bg-white text-slate-900 shadow-sm'
              : 'border-transparent bg-slate-100 hover:bg-slate-200'
          }`}
          onClick={() => setActiveTab('code')}
        >
          {t('tabCode')}
        </button>
      </div>

      <div className="flex flex-1 gap-2 overflow-hidden">
        <div className="flex-1 space-y-2 overflow-y-auto pr-1 text-sm">
          {activeTab === 'messages' && items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              {normalizedQuery ? t('noMatches') : t('noMessages')}
            </div>
          ) : activeTab === 'code' && codeItems.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
              {normalizedQuery ? t('noMatches') : t('noCodeBlocks')}
            </div>
          ) : activeTab === 'messages' ? (
            items.map((item) => (
              <button
                key={item.id}
                className={`w-full rounded-lg border px-3 py-2 text-left text-sm leading-snug shadow-sm transition hover:-translate-y-0.5 hover:shadow ${
                  item.id === activeMessageId
                    ? 'border-blue-300 bg-blue-50 shadow-md ring-1 ring-blue-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
                onClick={() => {
                  if (item.element) {
                    item.element.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    })
                    return
                  }
                  window.scrollTo({ top: item.top, behavior: 'smooth' })
                }}
              >
                {item.icons.length > 0 && (
                  <span className="mr-1 inline-flex items-center gap-1">
                    {item.icons.map((icon) =>
                      icon.url ? (
                        <img
                          key={`${item.id}-${icon.type}`}
                          src={icon.url}
                          alt=""
                          className="h-4 w-4 rounded-sm"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span key={`${item.id}-${icon.type}`}>{icon.emoji}</span>
                      ),
                    )}
                  </span>
                )}
                {item.label}
              </button>
            ))
          ) : (
            codeItems.map((block) => (
              <button
                key={block.id}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-left text-sm shadow-sm transition hover:-translate-y-0.5 hover:border-slate-300 hover:shadow"
                onClick={() => {
                  if (block.element) {
                    block.element.scrollIntoView({
                      behavior: 'smooth',
                      block: 'start',
                    })
                    return
                  }
                  window.scrollTo({ top: block.top, behavior: 'smooth' })
                }}
              >
                <div className="flex items-start justify-between gap-2 text-xs text-slate-500">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] uppercase">
                    {block.language}
                  </span>
                  <span className="flex-1 text-right text-[11px] text-slate-400">
                    {t('code')}
                  </span>
                </div>
                <div className="mt-2 text-sm leading-snug text-slate-900">
                  {block.label}
                </div>
              </button>
            ))
          )}
        </div>

        <div
          ref={minimapRef}
          className="relative w-3 flex-shrink-0 overflow-hidden rounded-full bg-slate-100"
          onPointerDown={(event) => handleMinimapPointer(event.clientY)}
        >
          <div className="absolute inset-0 flex flex-col">
            {minimapSegments.map((segment) => (
              <div
                key={segment.id}
                className={segment.role === 'user' ? 'bg-emerald-400/80' : 'bg-slate-300'}
                style={{ height: `${segment.heightPct}%` }}
              />
            ))}
          </div>
          <div
            className="absolute left-0 right-0 rounded-full border border-slate-400/60 bg-white/40"
            style={viewportStyle}
          />
        </div>
      </div>
    </div>
  )
}

export default App
