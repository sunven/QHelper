import {
  AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY,
  AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY,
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

export function sanitizeEnabledSites(value: unknown): string[] {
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

/** 只有显式启用的站点才会注入 hook/bridge，规则不会进入其他页面。 */
export async function getEnabledSites(): Promise<string[]> {
  const result = await chrome.storage.local.get(
    AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY,
  )
  return sanitizeEnabledSites(result[AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY])
}

export async function setEnabledSites(
  sites: readonly string[],
): Promise<void> {
  await chrome.storage.local.set({
    [AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY]: sanitizeEnabledSites(sites),
  })
}
