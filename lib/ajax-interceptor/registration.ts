import {
  getEnabledSites,
  getInterceptionEnabled,
  setEnabledSites,
  setInterceptionEnabled,
} from './state'

const BRIDGE_SCRIPT_ID = 'qhelper_ajax_interceptor_bridge'
const HOOK_SCRIPT_ID = 'qhelper_ajax_interceptor_hook'

const BRIDGE_SCRIPT_FILE = 'content-scripts/ajax-interceptor-bridge.js'
const HOOK_SCRIPT_FILE = 'content-scripts/ajax-interceptor-hook.js'

/**
 * Chrome match patterns cannot carry a port, so patterns are host-wide.
 * The exact origin is still checked before injecting and by the bridge,
 * which keeps rules out of other ports and other hosts.
 */
function getSiteMatchPattern(origin: string): string {
  try {
    const url = new URL(origin)
    return `${url.protocol}//${url.hostname}/*`
  } catch {
    return ''
  }
}

function getSiteMatchPatterns(sites: readonly string[]): string[] {
  const patterns: string[] = []
  for (const site of sites) {
    const pattern = getSiteMatchPattern(site)
    if (pattern && !patterns.includes(pattern)) {
      patterns.push(pattern)
    }
  }
  return patterns
}

function serializeMatches(matches: readonly string[] | undefined): string {
  return [...(matches ?? [])].sort().join('|')
}

async function getRegisteredScripts(): Promise<
  chrome.scripting.RegisteredContentScript[]
> {
  try {
    return await chrome.scripting.getRegisteredContentScripts()
  } catch {
    return []
  }
}

async function unregisterInterceptionScripts(): Promise<void> {
  const registered = await getRegisteredScripts()
  const ids = registered
    .map((script) => script.id)
    .filter((id) => id === BRIDGE_SCRIPT_ID || id === HOOK_SCRIPT_ID)

  if (ids.length === 0) {
    return
  }

  try {
    await chrome.scripting.unregisterContentScripts({ ids })
  } catch (error) {
    console.warn('[QHelper 接口拦截] 注销注入脚本失败', error)
  }
}

async function needsRegistrationSync(
  enabled: boolean,
  sites: readonly string[],
): Promise<boolean> {
  const registered = await getRegisteredScripts()
  const bridge = registered.find((script) => script.id === BRIDGE_SCRIPT_ID)
  const hook = registered.find((script) => script.id === HOOK_SCRIPT_ID)
  const patterns = getSiteMatchPatterns(sites)

  if (!enabled || patterns.length === 0) {
    return Boolean(bridge || hook)
  }

  if (!bridge || !hook) {
    return true
  }

  const expected = serializeMatches(patterns)
  return (
    serializeMatches(bridge.matches) !== expected ||
    serializeMatches(hook.matches) !== expected
  )
}

async function registerInterceptionScripts(
  sites: readonly string[],
): Promise<void> {
  const matches = getSiteMatchPatterns(sites)
  if (matches.length === 0) {
    return
  }

  await chrome.scripting.registerContentScripts([
    {
      id: BRIDGE_SCRIPT_ID,
      js: [BRIDGE_SCRIPT_FILE],
      matches,
      runAt: 'document_start',
      allFrames: true,
      persistAcrossSessions: true,
    },
    {
      id: HOOK_SCRIPT_ID,
      js: [HOOK_SCRIPT_FILE],
      matches,
      runAt: 'document_start',
      allFrames: true,
      persistAcrossSessions: true,
      world: 'MAIN',
    },
  ])
}

function isTabOnEnabledSite(
  url: string | undefined,
  sites: ReadonlySet<string>,
): boolean {
  if (!url) {
    return false
  }

  try {
    return sites.has(new URL(url).origin)
  } catch {
    return false
  }
}

/**
 * 只为指定站点的已打开页面补注入。只注入主框架：
 * 跨域子框架不在启用列表内，不能拿到规则。
 */
async function injectIntoOpenTabs(sites: readonly string[]): Promise<void> {
  const patterns = getSiteMatchPatterns(sites)
  if (patterns.length === 0) {
    return
  }

  const siteSet = new Set(sites)
  let tabs: chrome.tabs.Tab[] = []
  try {
    tabs = await chrome.tabs.query({ url: patterns })
  } catch {
    return
  }

  for (const tab of tabs) {
    if (tab.id === undefined || !isTabOnEnabledSite(tab.url, siteSet)) {
      continue
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: [BRIDGE_SCRIPT_FILE],
      })
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: [HOOK_SCRIPT_FILE],
        world: 'MAIN',
      })
    } catch {
      // 受限页面（商店、内部页等）无法注入，忽略
    }
  }
}

/**
 * 让动态注册状态与存储中的开关/启用站点保持一致。
 * Service Worker 启动、扩展安装/更新后都需要对账。
 */
export async function syncInterceptionRegistration(): Promise<void> {
  const [enabled, sites] = await Promise.all([
    getInterceptionEnabled(),
    getEnabledSites(),
  ])

  if (!(await needsRegistrationSync(enabled, sites))) {
    return
  }

  await unregisterInterceptionScripts()

  if (!enabled) {
    return
  }

  await registerInterceptionScripts(sites)
}

export async function applyInterceptionEnabled(
  enabled: boolean,
): Promise<void> {
  await setInterceptionEnabled(enabled)
  await syncInterceptionRegistration()

  if (enabled) {
    await injectIntoOpenTabs(await getEnabledSites())
  }
}

export async function applySiteEnabled(
  origin: string,
  enabled: boolean,
): Promise<void> {
  const sites = new Set(await getEnabledSites())
  if (enabled) {
    sites.add(origin)
  } else {
    sites.delete(origin)
  }

  await setEnabledSites([...sites])
  await syncInterceptionRegistration()

  if (enabled && (await getInterceptionEnabled())) {
    await injectIntoOpenTabs([origin])
  }
}
