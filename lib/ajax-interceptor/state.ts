import {
  AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY,
  AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY,
} from '@/types/ajax-interceptor'

const SUPPORTED_PROTOCOLS = new Set(['http:', 'https:'])

export function normalizeSiteOrigin(value: unknown): string | null {
  if (typeof value !== 'string' || !value) {
    return null
  }

  try {
    const parsed = new URL(value)
    return SUPPORTED_PROTOCOLS.has(parsed.protocol) ? parsed.origin : null
  } catch {
    return null
  }
}

export function sanitizePausedSites(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }

  const sites: string[] = []
  for (const item of value) {
    const origin = normalizeSiteOrigin(item)
    if (origin && !sites.includes(origin)) {
      sites.push(origin)
    }
  }

  return sites
}

/** 总开关默认关闭：用户显式开启后才注入拦截脚本。 */
export async function getInterceptionEnabled(): Promise<boolean> {
  const result = await chrome.storage.local.get(
    AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY,
  )
  return result[AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY] === true
}

export async function setInterceptionEnabled(enabled: boolean): Promise<void> {
  await chrome.storage.local.set({
    [AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY]: enabled,
  })
}

export async function getPausedSites(): Promise<string[]> {
  const result = await chrome.storage.local.get(
    AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY,
  )
  return sanitizePausedSites(result[AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY])
}

export async function setPausedSites(sites: readonly string[]): Promise<void> {
  await chrome.storage.local.set({
    [AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY]: sanitizePausedSites(sites),
  })
}
