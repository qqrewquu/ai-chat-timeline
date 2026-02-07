import type { ChatAdapter, ChatMessage, CodeBlock, ChatTurn, AttachmentType } from './interface'

const USER_SELECTOR = '[data-message-author-role="user"]'
const TURN_SELECTOR = '[data-message-author-role]'
const CODE_SELECTOR = 'pre code'
const LANGUAGE_REGEX = /(?:language|lang)-([a-z0-9-]+)/i
const FILE_CARD_SELECTOR =
  '[data-testid*="file"], [data-testid*="attachment"], .file-attachment, .file-preview, .file-card, .text-token-text-secondary, .p-2.w-80'
const FILE_NAME_SELECTOR = '[data-testid="file-name"], .file-name, .font-semibold'
const FILE_TYPE_SELECTOR = '[data-testid="file-type"], .file-type, .text-token-text-secondary'
const ATLAS_BUBBLE_SELECTOR = '.user-message-bubble-color'
const ATLAS_ICON_SELECTOR = 'img.h-4.w-4'
const ATLAS_TITLE_SELECTOR = 'span.truncate.select-none'

// 文件扩展名/类型标签到类型的映射（支持带点和不带点的格式）
const FILE_TYPE_MAP: Record<string, AttachmentType> = {
  // 图片
  jpg: 'image', jpeg: 'image', png: 'image', gif: 'image',
  webp: 'image', svg: 'image', bmp: 'image', ico: 'image',
  // 视频
  mp4: 'video', mov: 'video', avi: 'video', mkv: 'video',
  webm: 'video', flv: 'video', wmv: 'video',
  // 音频
  mp3: 'audio', m4a: 'audio', wav: 'audio', flac: 'audio',
  ogg: 'audio', aac: 'audio', wma: 'audio',
  // PDF
  pdf: 'pdf',
  // 文档
  doc: 'document', docx: 'document', txt: 'document', rtf: 'document',
  // 表格
  xls: 'spreadsheet', xlsx: 'spreadsheet', csv: 'spreadsheet',
  // 演示
  ppt: 'presentation', pptx: 'presentation',
  // 压缩包
  zip: 'archive', rar: 'archive', '7z': 'archive', tar: 'archive', gz: 'archive',
  // 代码
  js: 'code', ts: 'code', py: 'code', java: 'code', html: 'code',
  css: 'code', json: 'code', xml: 'code', md: 'document',
}

// 中文/英文关键词到文件类型的映射
const KEYWORD_TYPE_MAP: Record<string, AttachmentType> = {
  '图片': 'image',
  '照片': 'image',
  '截图': 'image',
  '视频': 'video',
  '音频': 'audio',
  '音乐': 'audio',
  '录音': 'audio',
  '文档': 'document',
  '表格': 'spreadsheet',
  '压缩包': 'archive',
  '压缩文件': 'archive',
  'markdown': 'document',
  'excel': 'spreadsheet',
  'txt': 'document',
  'zip': 'archive',
  'zip archive': 'archive',
}

const IGNORED_EXTS = new Set([
  'com',
  'net',
  'org',
  'cn',
  'io',
  'ai',
  'app',
  'gg',
])

const detectFileTypeFromText = (text: string): AttachmentType[] => {
  const textLower = text.toLowerCase()
  const found: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()

  const addType = (type: AttachmentType) => {
    if (!addedTypes.has(type)) {
      addedTypes.add(type)
      found.push(type)
    }
  }

  const extMatch = text.match(/\.([a-z0-9]{2,5})\b/gi)
  if (extMatch) {
    for (const match of extMatch) {
      const ext = match.slice(1).toLowerCase()
      if (IGNORED_EXTS.has(ext)) continue
      if (FILE_TYPE_MAP[ext]) {
        addType(FILE_TYPE_MAP[ext])
      }
    }
  }

  const sortedExts = Object.keys(FILE_TYPE_MAP).sort((a, b) => b.length - a.length)
  for (const ext of sortedExts) {
    const pattern = new RegExp(`(?:^|[\\s,.;:()\\[\\]{}])${ext}(?:$|[\\s,.;:()\\[\\]{}])`, 'i')
    if (pattern.test(textLower) || pattern.test(text)) {
      addType(FILE_TYPE_MAP[ext])
    }
  }

  return found
}

const detectFileTypeFromKeywords = (text: string): AttachmentType[] => {
  const found: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()
  const lower = text.toLowerCase()

  for (const [keyword, type] of Object.entries(KEYWORD_TYPE_MAP)) {
    if ((text.includes(keyword) || lower.includes(keyword)) && !addedTypes.has(type)) {
      addedTypes.add(type)
      found.push(type)
    }
  }

  return found
}

const detectFileTypesFromCards = (node: HTMLElement): AttachmentType[] => {
  const cards = node.querySelectorAll<HTMLElement>(FILE_CARD_SELECTOR)
  if (cards.length === 0) return []

  const found: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()

  const addType = (type: AttachmentType) => {
    if (!addedTypes.has(type)) {
      addedTypes.add(type)
      found.push(type)
    }
  }

  const detectFromMimeUrl = (src: string): AttachmentType | null => {
    const match = src.match(/\/type\/([^/?#]+)/i)
    if (!match?.[1]) return null
    const mime = match[1].toLowerCase()
    if (mime.startsWith('image/')) return 'image'
    if (mime.startsWith('video/')) return 'video'
    if (mime.startsWith('audio/')) return 'audio'
    if (mime.startsWith('text/plain')) return 'document'
    if (mime.startsWith('text/code')) return 'code'
    if (mime.startsWith('application/pdf')) return 'pdf'
    if (mime.startsWith('application/zip')) return 'archive'
    return null
  }

  const isTypeLabel = (text: string) => {
    const normalized = text.trim().toLowerCase()
    return (
      normalized === 'pdf' ||
      normalized === 'file' ||
      normalized === 'document' ||
      normalized === 'zip archive' ||
      normalized === 'text' ||
      normalized === 'image' ||
      normalized === 'video' ||
      normalized === 'audio'
    )
  }

  cards.forEach((card) => {
    let typeText = ''
    let nameText = ''
    let ariaLabel = ''

    const cardText = card.textContent?.trim() ?? ''
    if (card.classList.contains('text-token-text-secondary') && isTypeLabel(cardText)) {
      typeText = cardText
      const wrapper = card.parentElement
      const nameEl = wrapper?.querySelector(FILE_NAME_SELECTOR)
      nameText = nameEl?.textContent?.trim() ?? ''
      ariaLabel = wrapper?.getAttribute('aria-label') ?? ''
    } else {
      typeText = card.querySelector(FILE_TYPE_SELECTOR)?.textContent?.trim() ?? ''
      nameText = card.querySelector(FILE_NAME_SELECTOR)?.textContent?.trim() ?? ''
      ariaLabel = card.getAttribute('aria-label') ?? ''
    }

    const combined = `${typeText} ${nameText} ${ariaLabel}`.trim()

    const types = detectFileTypeFromText(combined)
    for (const type of types) {
      addType(type)
    }

    const icon = card.querySelector<HTMLImageElement>('img, [data-testid="file-icon"]')
    const src = icon?.getAttribute('src') ?? ''
    const mimeType = src ? detectFromMimeUrl(src) : null
    if (mimeType) {
      addType(mimeType)
    }
  })

  return found
}

const detectAttachments = (node: HTMLElement): {
  types: AttachmentType[]
  iconUrls: Partial<Record<AttachmentType, string>>
} => {
  const attachments: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()
  const iconUrls: Partial<Record<AttachmentType, string>> = {}

  const addType = (type: AttachmentType) => {
    if (!addedTypes.has(type)) {
      addedTypes.add(type)
      attachments.push(type)
    }
  }

  const detectAtlasPreview = () => {
    const bubble = node.querySelector<HTMLElement>(ATLAS_BUBBLE_SELECTOR)
    if (!bubble) return false
    const icon = bubble.querySelector<HTMLImageElement>(ATLAS_ICON_SELECTOR)
    const title = bubble.querySelector<HTMLElement>(ATLAS_TITLE_SELECTOR)
    if (!icon || !title) return false
    if (!title.textContent?.trim()) return false
    const src = icon.getAttribute('src') ?? ''
    return src.startsWith('data:image/') ? src : null
  }

  const atlasIconUrl = detectAtlasPreview()
  const isAtlasPreview = Boolean(atlasIconUrl)
  if (atlasIconUrl) {
    addType('link')
    iconUrls.link = atlasIconUrl
  }

  const cardTypes = detectFileTypesFromCards(node)
  const hasFileCard = cardTypes.length > 0
  for (const type of cardTypes) {
    addType(type)
  }

  const hasVideoElement = Boolean(node.querySelector('video'))
  if (hasVideoElement) {
    addType('video')
  }

  const images = node.querySelectorAll('img')
  if (!hasVideoElement) {
    for (const img of images) {
      if (img.closest(FILE_CARD_SELECTOR)) continue
      if (isAtlasPreview && img.closest(ATLAS_BUBBLE_SELECTOR)) continue
      const alt = (img.getAttribute('alt') ?? '').toLowerCase()
      if (alt.includes('image') || alt.includes('photo') || alt.includes('uploaded')) {
        addType('image')
        break
      }
      const width = img.naturalWidth || img.width || 0
      const height = img.naturalHeight || img.height || 0
      if (width > 80 || height > 80) {
        addType('image')
        break
      }
    }
  }

  const textContent = node.textContent ?? ''

  if (hasFileCard) {
    const fileTypes = detectFileTypeFromText(textContent)
    for (const type of fileTypes) {
      addType(type)
    }

    const keywordTypes = detectFileTypeFromKeywords(textContent)
    for (const type of keywordTypes) {
      addType(type)
    }
  }

  return { types: attachments, iconUrls }
}

export const chatgptAdapter: ChatAdapter = {
  extractMessages: extractChatGPTMessages,
  extractCodeBlocks: extractChatGPTCodeBlocks,
  extractTurns: extractChatGPTTurns,
  getScrollPosition: () => window.scrollY,
}

export function extractChatGPTMessages(): ChatMessage[] {
  const nodes = document.querySelectorAll<HTMLElement>(USER_SELECTOR)
  const messages: ChatMessage[] = []
  nodes.forEach((node, index) => {
    // 优先提取纯文字内容（跳过文件名等附件信息）
    const textEl = node.querySelector('.whitespace-pre-wrap')
    const content = (textEl?.textContent ?? node.textContent)?.trim() ?? ''
    if (!content) return

    const top = node.getBoundingClientRect().top + window.scrollY
    const id = node.getAttribute('data-message-id') ?? `user-${index}`

    const { types: attachments, iconUrls } = detectAttachments(node)

    messages.push({
      id,
      role: 'user',
      content,
      top,
      element: node,
      attachments: attachments.length > 0 ? attachments : undefined,
      attachmentIconUrls: Object.keys(iconUrls).length > 0 ? iconUrls : undefined,
    })
  })

  return messages
}

export function extractChatGPTTurns(): ChatTurn[] {
  const nodes = document.querySelectorAll<HTMLElement>(TURN_SELECTOR)
  const turns: ChatTurn[] = []

  nodes.forEach((node, index) => {
    const roleAttr = node.getAttribute('data-message-author-role')
    if (roleAttr !== 'user' && roleAttr !== 'assistant') return

    const content = node.textContent?.trim() ?? ''
    if (!content) return

    const top = node.getBoundingClientRect().top + window.scrollY
    const id = node.getAttribute('data-message-id') ?? `${roleAttr}-${index}`

    turns.push({
      id,
      role: roleAttr,
      content,
      top,
      element: node,
    })
  })

  return turns
}

const pickLanguage = (codeEl: HTMLElement, preEl?: HTMLElement | null) => {
  const attrLang =
    codeEl.getAttribute('data-language') ??
    preEl?.getAttribute('data-language') ??
    ''
  if (attrLang) return attrLang

  const classNames = [codeEl.className, preEl?.className ?? ''].join(' ')
  const match = classNames.match(LANGUAGE_REGEX)
  if (match?.[1]) return match[1]

  return 'plain'
}

export function extractChatGPTCodeBlocks(): CodeBlock[] {
  const nodes = document.querySelectorAll<HTMLElement>(CODE_SELECTOR)
  const blocks: CodeBlock[] = []

  nodes.forEach((codeEl, index) => {
    const preEl = codeEl.closest('pre')
    const element = (preEl ?? codeEl) as HTMLElement
    const text = codeEl.textContent ?? ''
    const preview = text.replace(/\s+/g, ' ').trim().slice(0, 20)
    if (!preview) return

    blocks.push({
      id: `code-${index}`,
      language: pickLanguage(codeEl, preEl),
      preview,
      top: element.getBoundingClientRect().top + window.scrollY,
      element,
    })
  })

  return blocks
}
