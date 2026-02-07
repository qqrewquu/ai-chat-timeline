/**
 * 轻量 i18n 模块
 * 根据浏览器语言自动切换中/英文，不支持的语言 fallback 到英文。
 */

interface Translations {
  title: string
  search: string
  tabConversation: string
  tabCode: string
  noMessages: string
  noCodeBlocks: string
  noMatches: string
  expand: string
  collapse: string
  expandAriaLabel: string
  collapseAriaLabel: string
  code: string
}

const en: Translations = {
  title: 'Chat Navigator',
  search: 'Search',
  tabConversation: 'Conversation',
  tabCode: 'Code',
  noMessages: 'No messages yet',
  noCodeBlocks: 'No code blocks yet',
  noMatches: 'No matches',
  expand: 'Expand',
  collapse: 'Collapse',
  expandAriaLabel: 'Expand Chat Navigator',
  collapseAriaLabel: 'Collapse Chat Navigator',
  code: 'code',
}

const zhCN: Translations = {
  title: '对话导航',
  search: '搜索',
  tabConversation: '对话',
  tabCode: '代码',
  noMessages: '暂无消息',
  noCodeBlocks: '暂无代码块',
  noMatches: '无匹配结果',
  expand: '展开',
  collapse: '收起',
  expandAriaLabel: '展开对话导航',
  collapseAriaLabel: '收起对话导航',
  code: '代码',
}

type TranslationKey = keyof Translations

const translations: Record<string, Translations> = {
  en,
  zh: zhCN,
}

/**
 * 检测用户浏览器语言，返回匹配的语言代码。
 * 优先匹配 navigator.language 的前缀（如 zh-CN → zh）。
 */
function detectLocale(): string {
  const lang = navigator.language ?? 'en'

  // 精确匹配（如 "en", "zh"）
  if (translations[lang]) return lang

  // 前缀匹配（如 "zh-CN" → "zh", "en-US" → "en"）
  const prefix = lang.split('-')[0]
  if (translations[prefix]) return prefix

  return 'en'
}

const currentLocale = detectLocale()
const currentTranslations = translations[currentLocale] ?? en

/**
 * 获取翻译文本
 * @example t('title') // => "Chat Navigator" 或 "对话导航"
 */
export function t(key: TranslationKey): string {
  return currentTranslations[key]
}

export type { TranslationKey }
