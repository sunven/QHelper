import type {
  WebSummaryConversation,
  WebSummaryPageContent,
} from '@/types/web-summary'

const PREFIX = 'webSummaryConversation:'
const PAGE_PREFIX = 'webSummaryPage:'
const writes = new Map<number, Promise<void>>()
// 页面快照在一次对话中不变：记录已落盘的快照对象，后续只重写消息。
const savedPages = new Map<number, WebSummaryPageContent>()

type StoredConversation = Omit<WebSummaryConversation, 'page'> & {
  /** 旧版把 page 和消息放在同一条记录里，读取时仍兼容。 */
  page?: WebSummaryPageContent
}

function getKeys(windowId: number) {
  return {
    conversationKey: `${PREFIX}${windowId}`,
    pageKey: `${PAGE_PREFIX}${windowId}`,
  }
}

export async function loadConversation(
  windowId: number,
): Promise<WebSummaryConversation | null> {
  await writes.get(windowId)?.catch(() => undefined)
  const { conversationKey, pageKey } = getKeys(windowId)
  const stored = (await chrome.storage.session.get([
    conversationKey,
    pageKey,
  ])) as Record<string, unknown>
  const record = stored[conversationKey] as StoredConversation | undefined
  if (!record) {
    return null
  }

  const inlinePage = record.page
  const page = inlinePage ?? (stored[pageKey] as WebSummaryPageContent | undefined)
  if (
    record.windowId !== windowId ||
    !page?.content ||
    !Array.isArray(record.messages)
  ) {
    throw new Error('无法恢复此窗口的对话，请清除对话后重新开始。')
  }

  // 旧格式没有独立的 page key，下次保存时需要补写。
  if (!inlinePage) {
    savedPages.set(windowId, page)
  }

  const rest = { ...record }
  delete rest.page
  return {
    ...rest,
    page,
    messages: record.messages.map((message) =>
      message.status === 'streaming'
        ? { ...message, status: 'stopped' }
        : message,
    ),
  }
}

export function saveConversation(
  windowId: number,
  conversation: WebSummaryConversation | null,
): Promise<void> {
  const { conversationKey, pageKey } = getKeys(windowId)
  const write = (writes.get(windowId) ?? Promise.resolve())
    .catch(() => undefined)
    .then(async () => {
      // Never fall back to local storage: page content must not survive a restart.
      if (!conversation) {
        await chrome.storage.session.remove([conversationKey, pageKey])
        savedPages.delete(windowId)
        return
      }

      if (savedPages.get(windowId) !== conversation.page) {
        await chrome.storage.session.set({
          [pageKey]: conversation.page,
        })
        savedPages.set(windowId, conversation.page)
      }

      const stored: StoredConversation = { ...conversation }
      delete stored.page
      await chrome.storage.session.set({ [conversationKey]: stored })

      try {
        await chrome.windows.get(windowId)
      } catch {
        await chrome.storage.session.remove([conversationKey, pageKey])
        savedPages.delete(windowId)
      }
    })
  writes.set(windowId, write)
  void write
    .finally(() => {
      if (writes.get(windowId) === write) writes.delete(windowId)
    })
    .catch(() => undefined)
  return write
}

export function clearWindowConversation(windowId: number): Promise<void> {
  return saveConversation(windowId, null)
}
