import {
  AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY,
  AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY,
} from '@/types/ajax-interceptor'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getInterceptionEnabled,
  getPausedSites,
  normalizeSiteOrigin,
  sanitizePausedSites,
  setInterceptionEnabled,
  setPausedSites,
} from './state'

const localGet = chrome.storage.local.get as unknown as ReturnType<typeof vi.fn>
const localSet = chrome.storage.local.set as unknown as ReturnType<typeof vi.fn>

describe('ajax-interceptor/state', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localGet.mockResolvedValue({})
    localSet.mockResolvedValue(undefined)
  })

  it('normalizes http(s) origins and rejects other URLs', () => {
    expect(normalizeSiteOrigin('https://a.com/path?x=1')).toBe('https://a.com')
    expect(normalizeSiteOrigin('http://localhost:3000/app')).toBe(
      'http://localhost:3000',
    )
    expect(normalizeSiteOrigin('file:///tmp/page.html')).toBeNull()
    expect(normalizeSiteOrigin('chrome://extensions')).toBeNull()
    expect(normalizeSiteOrigin('not a url')).toBeNull()
    expect(normalizeSiteOrigin(null)).toBeNull()
  })

  it('sanitizes and dedupes paused sites', () => {
    expect(
      sanitizePausedSites([
        'https://a.com/path',
        'https://a.com/other',
        'chrome://extensions',
        'https://b.com',
      ]),
    ).toEqual(['https://a.com', 'https://b.com'])
  })

  it('defaults the master switch to off', async () => {
    await expect(getInterceptionEnabled()).resolves.toBe(false)

    localGet.mockResolvedValue({
      [AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY]: true,
    })
    await expect(getInterceptionEnabled()).resolves.toBe(true)
  })

  it('writes the master switch to the expected key', async () => {
    await setInterceptionEnabled(true)

    expect(localSet).toHaveBeenCalledWith({
      [AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY]: true,
    })
  })

  it('reads and writes paused sites through the sanitizer', async () => {
    localGet.mockResolvedValue({
      [AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY]: [
        'https://a.com/page',
        'invalid',
      ],
    })

    await expect(getPausedSites()).resolves.toEqual(['https://a.com'])

    await setPausedSites(['https://b.com/x', 'https://b.com'])

    expect(localSet).toHaveBeenCalledWith({
      [AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY]: ['https://b.com'],
    })
  })
})
