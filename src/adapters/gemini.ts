import type { ChatAdapter, ChatMessage, CodeBlock, ChatTurn, AttachmentType } from './interface'

/**
 * Gemini 适配器
 * 
 * 注意：Gemini 的 DOM 结构经常变化，且使用随机类名。
 * 优先使用 data-* / aria-* 属性选择器。
 * 
 * 已知的选择器（可能需要根据实际情况调整）：
 * - 用户消息容器：待确认
 * - AI 回复容器：待确认
 * - 代码块：pre code
 */

// Gemini 选择器
// user-query 是 Gemini 的自定义元素，包含用户提问
const USER_QUERY_SELECTOR = 'user-query'
// model-response 是 Gemini 的 AI 回复容器
const MODEL_RESPONSE_SELECTOR = 'model-response'
const CODE_SELECTOR = 'pre code'
const LANGUAGE_REGEX = /(?:language|lang)-([a-z0-9-]+)/i
const FILE_CARD_SELECTOR = '.new-file-preview-file'
const FILE_TYPE_SELECTOR = '.new-file-type'
const FILE_NAME_SELECTOR = '.new-file-name'
const VIDEO_THUMBNAIL_SELECTOR = 'img[data-test-id="video-thumbnail"]'

export const geminiAdapter: ChatAdapter = {
  extractMessages: extractGeminiMessages,
  extractCodeBlocks: extractGeminiCodeBlocks,
  extractTurns: extractGeminiTurns,
  getScrollPosition: () => window.scrollY,
}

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

/**
 * 从文本中检测文件类型
 * 支持多种格式：
 * 1. 带点的扩展名：file.pdf, audio.m4a
 * 2. 独立的类型标签：PDF, M4A（Gemini 常用这种格式）
 * 3. 中文描述：excel, markdown 等
 */
function detectFileTypeFromText(text: string): AttachmentType[] {
  const textLower = text.toLowerCase()
  const found: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()
  const ignoredExts = new Set([
    'com',
    'net',
    'org',
    'cn',
    'io',
    'ai',
    'app',
    'gg',
  ])

  const addType = (type: AttachmentType) => {
    if (!addedTypes.has(type)) {
      addedTypes.add(type)
      found.push(type)
    }
  }
  
  // 方法1：匹配带点的文件扩展名（如 .pdf, .m4a）
  const extMatch = text.match(/\.([a-z0-9]{2,5})\b/gi)
  if (extMatch) {
    for (const match of extMatch) {
      const ext = match.slice(1).toLowerCase()
      if (ignoredExts.has(ext)) {
        continue
      }
      if (FILE_TYPE_MAP[ext]) {
        addType(FILE_TYPE_MAP[ext])
      }
    }
  }

  // 方法2：匹配文件类型标签（更宽松，不严格要求 word boundary）
  // 按扩展名长度降序排列，避免短的先匹配（如 "doc" 不应该匹配 "docx"）
  const sortedExts = Object.keys(FILE_TYPE_MAP).sort((a, b) => b.length - a.length)
  for (const ext of sortedExts) {
    // 使用更宽松的匹配：前后可以是空格、标点、行首行尾
    const pattern = new RegExp(`(?:^|[\\s,.;:()\\[\\]{}])${ext}(?:$|[\\s,.;:()\\[\\]{}])`, 'i')
    if (pattern.test(textLower) || pattern.test(text)) {
      addType(FILE_TYPE_MAP[ext])
    }
  }

  return found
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
}

/**
 * 从中文关键词检测文件类型
 */
function detectFileTypeFromKeywords(text: string): AttachmentType[] {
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

/**
 * 从文件卡片中识别文件类型（Gemini 新版附件 UI）
 */
function detectFileTypesFromCards(node: HTMLElement): AttachmentType[] {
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

  cards.forEach((card) => {
    const typeText = card.querySelector(FILE_TYPE_SELECTOR)?.textContent?.trim() ?? ''
    const nameText = card.querySelector(FILE_NAME_SELECTOR)?.textContent?.trim() ?? ''
    const ariaLabel = card.getAttribute('aria-label') ?? ''
    const combined = `${typeText} ${nameText} ${ariaLabel}`.trim()

    const types = detectFileTypeFromText(combined)
    for (const type of types) {
      addType(type)
    }

    const icon = card.querySelector<HTMLImageElement>('img.new-file-icon, [data-test-id="new-file-icon"]')
    const src = icon?.getAttribute('src') ?? ''
    const mimeType = src ? detectFromMimeUrl(src) : null
    if (mimeType) {
      addType(mimeType)
    }
  })

  return found
}

/**
 * 检测消息中的附件类型
 */
function detectAttachments(node: HTMLElement): AttachmentType[] {
  const attachments: AttachmentType[] = []
  const addedTypes = new Set<AttachmentType>()

  const addType = (type: AttachmentType) => {
    if (!addedTypes.has(type)) {
      addedTypes.add(type)
      attachments.push(type)
    }
  }

  // 优先从文件卡片中检测（避免误判）
  const cardTypes = detectFileTypesFromCards(node)
  const hasFileCard = cardTypes.length > 0
  for (const type of cardTypes) {
    addType(type)
  }

  // 检测视频：查找 video 元素
  const hasVideoElement = Boolean(node.querySelector('video'))
  const hasVideoThumbnail = Boolean(node.querySelector(VIDEO_THUMBNAIL_SELECTOR))
  if (hasVideoElement || hasVideoThumbnail) {
    addType('video')
  }

  const hasVideoAttachment =
    cardTypes.includes('video') || hasVideoElement || hasVideoThumbnail
  const hasImageFromCards = cardTypes.includes('image')

  // 检测图片：查找 img 元素（排除头像/图标/文件卡片内图片）
  const images = node.querySelectorAll('img')
  if (!hasVideoAttachment || hasImageFromCards) {
    for (const img of images) {
      if (img.closest(FILE_CARD_SELECTOR)) continue
      if (img.getAttribute('data-test-id') === 'video-thumbnail') continue
      // 跳过小图标（如头像、emoji 等）
      const width = img.naturalWidth || img.width || 0
      const height = img.naturalHeight || img.height || 0
      if (width > 50 || height > 50) {
        addType('image')
        break
      }
    }
  }

  // 基于文本内容检测文件类型
  const textContent = node.textContent ?? ''
  
  // 方法1：通过文件扩展名/类型标签检测
  // 仅在存在文件卡片或视频缩略图时启用，避免纯文本误判
  if (hasFileCard || hasVideoThumbnail) {
    const fileTypes = detectFileTypeFromText(textContent)
    for (const type of fileTypes) {
      addType(type)
    }
  }

  // 方法2：通过关键词检测（同样仅在附件存在时启用）
  if (hasFileCard || hasVideoThumbnail) {
    const keywordTypes = detectFileTypeFromKeywords(textContent)
    for (const type of keywordTypes) {
      addType(type)
    }
  }

  return attachments
}

/**
 * 提取用户消息（用于目录列表）
 */
function extractGeminiMessages(): ChatMessage[] {
  const nodes = document.querySelectorAll<HTMLElement>(USER_QUERY_SELECTOR)
  const messages: ChatMessage[] = []

  nodes.forEach((node, index) => {
    // 优先提取 .query-content 中的纯文字（跳过文件名）
    const queryContent = node.querySelector('.query-content')
    const content = (queryContent?.textContent ?? node.textContent)?.trim() ?? ''
    if (!content) return

    const top = node.getBoundingClientRect().top + window.scrollY
    const id = `user-${index}`
    const attachments = detectAttachments(node)

    messages.push({
      id,
      role: 'user',
      content,
      top,
      element: node,
      attachments: attachments.length > 0 ? attachments : undefined,
    })
  })

  console.log(`[Gemini Adapter] Found ${messages.length} user messages`)
  return messages
}

/**
 * 提取所有对话轮次（用于 Minimap）
 */
function extractGeminiTurns(): ChatTurn[] {
  const turns: ChatTurn[] = []

  // 获取用户提问
  const userNodes = document.querySelectorAll<HTMLElement>(USER_QUERY_SELECTOR)
  // 获取 AI 回复
  const modelNodes = document.querySelectorAll<HTMLElement>(MODEL_RESPONSE_SELECTOR)

  // 合并并按 DOM 顺序排序
  const allNodes: Array<{ node: HTMLElement; role: 'user' | 'assistant' }> = []
  
  userNodes.forEach(node => allNodes.push({ node, role: 'user' }))
  modelNodes.forEach(node => allNodes.push({ node, role: 'assistant' }))

  // 按照在页面中的位置排序
  allNodes.sort((a, b) => {
    const posA = a.node.getBoundingClientRect().top
    const posB = b.node.getBoundingClientRect().top
    return posA - posB
  })

  allNodes.forEach(({ node, role }, index) => {
    const content = node.textContent?.trim() ?? ''
    if (!content) return

    const top = node.getBoundingClientRect().top + window.scrollY
    const id = `${role}-${index}`

    turns.push({
      id,
      role,
      content,
      top,
      element: node,
    })
  })

  console.log(`[Gemini Adapter] Found ${turns.length} turns (${userNodes.length} user, ${modelNodes.length} model)`)
  return turns
}

/**
 * 提取代码块（用于代码导航）
 */
function extractGeminiCodeBlocks(): CodeBlock[] {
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

  console.log(`[Gemini Adapter] Found ${blocks.length} code blocks`)
  return blocks
}

/**
 * 识别代码语言
 */
function pickLanguage(codeEl: HTMLElement, preEl?: HTMLElement | null): string {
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
