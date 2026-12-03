import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { WebSummaryConversation } from '@/types/web-summary'
import {
  clearWindowConversation,
  loadConversation,
  saveConversation,
} from './session'

const conversation: WebSummaryConversation = {
  id: 'c',
  windowId: 1,
  tabId: 2,
  createdAt: 1,
  memory: 'remember',
  memoryThrough: 0,
  page: {
    title: 'Page',
    url: 'https://example.com',
    content: 'Full body',
    charCount: 9,
    source: 'article',
    truncated: false,
  },
  messages: [
    { id: 'a', role: 'assistant', content: 'Partial', status: 'streaming' },
  ],
}

const CONVERSATION_KEY = 'webSummaryConversation:1'
const PAGE_KEY = 'webSummaryPage:1'

describe('session conversation storage', () => {
  let stored: Record<string, unknown>
  beforeEach(() => {
    stored = {}
    vi.clearAllMocks()
    vi.mocked(chrome.storage.session.get).mockImplementation(async (keys) => {
      const list = Array.isArray(keys) ? keys : [String(keys)]
      const result: Record<string, unknown> = {}
      for (const key of list) {
        if (key in stored) {
          result[key] = structuredClone(stored[key])
        }
      }
      return result
    })
    vi.mocked(chrome.storage.session.set).mockImplementation(async (items) => {
      Object.assign(stored, structuredClone(items))
    })
    vi.mocked(chrome.storage.session.remove).mockImplementation(async (keys) => {
      const list = Array.isArray(keys) ? keys : [String(keys)]
      for (const key of list) {
        delete stored[key]
      }
    })
    vi.mocked(chrome.windows.get).mockImplementation(
      async (id) => ({ id }) as chrome.windows.Window,
    )
    vi.mocked(chrome.storage.local.set).mockClear()
  })
  it('restores a snapshot without treating an interrupted answer as complete', async () => {
    await saveConversation(1, conversation)
    expect(await loadConversation(1)).toMatchObject({
      page: conversation.page,
      messages: [{ content: 'Partial', status: 'stopped' }],
    })
    expect(await loadConversation(2)).toBeNull()
  })
  it('writes the page snapshot once and only rewrites the messages', async () => {
    const set = vi.mocked(chrome.storage.session.set)
    await saveConversation(1, conversation)
    expect(set).toHaveBeenCalledTimes(2)
    expect(stored[PAGE_KEY]).toMatchObject({ content: 'Full body' })
    expect(stored[CONVERSATION_KEY]).not.toHaveProperty('page')

    await saveConversation(1, {
      ...conversation,
      messages: [
        ...conversation.messages,
        { id: 'b', role: 'user', content: 'next', status: 'complete' },
      ],
    })

    expect(set).toHaveBeenCalledTimes(3)
    expect(stored[PAGE_KEY]).toMatchObject({ content: 'Full body' })
  })
  it('loads a legacy record that still embeds the page', async () => {
    stored[CONVERSATION_KEY] = structuredClone(conversation)

    expect(await loadConversation(1)).toMatchObject({
      page: conversation.page,
    })
  })
  it('serializes a clear after an in-flight write', async () => {
    let release: () => void = () => {}
    vi.mocked(chrome.storage.session.set).mockImplementationOnce(
      async (items) => {
        await new Promise<void>((resolve) => {
          release = resolve
        })
        Object.assign(stored, items)
      },
    )
    const save = saveConversation(1, conversation)
    await vi.waitFor(() =>
      expect(chrome.storage.session.set).toHaveBeenCalled(),
    )
    const clear = clearWindowConversation(1)
    release()
    await Promise.all([save, clear])
    expect(await loadConversation(1)).toBeNull()
  })
  it('removes a late save when its browser window has closed', async () => {
    vi.mocked(chrome.windows.get).mockRejectedValueOnce(new Error('No window'))
    await saveConversation(1, conversation)
    expect(await loadConversation(1)).toBeNull()
  })
  it('surfaces storage quota failures and never falls back to persistent storage', async () => {
    vi.mocked(chrome.storage.session.set).mockRejectedValueOnce(
      new Error('quota'),
    )
    await expect(saveConversation(1, conversation)).rejects.toThrow('quota')
    expect(chrome.storage.local.set).not.toHaveBeenCalled()
  })
})
