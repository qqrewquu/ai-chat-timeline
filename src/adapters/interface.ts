export type ChatMessageRole = 'user' | 'assistant' | 'system' | 'unknown'

export type AttachmentType = 
  | 'image'    // 图片：jpg, png, gif, webp, svg, bmp
  | 'video'    // 视频：mp4, mov, avi, mkv, webm
  | 'audio'    // 音频：mp3, m4a, wav, flac, ogg, aac
  | 'pdf'      // PDF 文档
  | 'document' // 文档：doc, docx, txt, rtf
  | 'spreadsheet' // 表格：xls, xlsx, csv
  | 'presentation' // 演示：ppt, pptx
  | 'archive'  // 压缩包：zip, rar, 7z, tar, gz
  | 'code'     // 代码文件：js, ts, py, java, html, css, json
  | 'link'     // 链接/网页预览
  | 'file'     // 其他未知文件

export interface ChatMessage {
  id: string
  role: ChatMessageRole
  content: string
  top: number
  element?: HTMLElement
  attachments?: AttachmentType[]
  attachmentIconUrls?: Partial<Record<AttachmentType, string>>
}

export interface CodeBlock {
  id: string
  language: string
  preview: string
  top: number
  element?: HTMLElement
}

export interface ChatTurn {
  id: string
  role: 'user' | 'assistant'
  content: string
  top: number
  element?: HTMLElement
}

export interface ChatAdapter {
  extractMessages(): ChatMessage[]
  extractCodeBlocks?(): CodeBlock[]
  extractTurns?(): ChatTurn[]
  getScrollPosition(): number
  /** 返回滚动容器元素，默认为 window（Gemini 可能需要自定义容器） */
  getScrollContainer?(): HTMLElement | Window
}
