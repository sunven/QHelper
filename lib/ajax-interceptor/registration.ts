import {
  getInterceptionEnabled,
  getPausedSites,
  setPausedSites,
  setInterceptionEnabled,
} from './state'

const BRIDGE_SCRIPT_ID = 'qhelper_ajax_interceptor_bridge'
const HOOK_SCRIPT_ID = 'qhelper_ajax_interceptor_hook'

const BRIDGE_SCRIPT_FILE = 'content-scripts/ajax-interceptor-bridge.js'
const HOOK_SCRIPT_FILE = 'content-scripts/ajax-interceptor-hook.js'

const MATCHES = ['http://*/*', 'https://*/*']

function getExcludeMatches(pausedSites: readonly string[]): string[] {
  return pausedSites.map((site) => `${site}/*`)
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
  pausedSites: readonly string[],
): Promise<boolean> {
  const registered = await getRegisteredScripts()
  const bridge = registered.find((script) => script.id === BRIDGE_SCRIPT_ID)
  const hook = registered.find((script) => script.id === HOOK_SCRIPT_ID)

  if (!enabled) {
    return Boolean(bridge || hook)
  }

  if (!bridge || !hook) {
    return true
  }

  const expected = serializeMatches(getExcludeMatches(pausedSites))
  return (
    serializeMatches(bridge.excludeMatches) !== expected ||
    serializeMatches(hook.excludeMatches) !== expected
  )
}

async function registerInterceptionScripts(
  pausedSites: readonly string[],
): Promise<void> {
  const excludeMatches = getExcludeMatches(pausedSites)

  await chrome.scripting.registerContentScripts([
    {
      id: BRIDGE_SCRIPT_ID,
      js: [BRIDGE_SCRIPT_FILE],
      matches: MATCHES,
      excludeMatches,
      runAt: 'document_start',
      allFrames: true,
      persistAcrossSessions: true,
    },
    {
      id: HOOK_SCRIPT_ID,
      js: [HOOK_SCRIPT_FILE],
      matches: MATCHES,
      excludeMatches,
      runAt: 'document_start',
      allFrames: true,
      persistAcrossSessions: true,
      world: 'MAIN',
    },
  ])
}

async function injectIntoOpenTabs(): Promise<void> {
  let tabs: chrome.tabs.Tab[] = []
  try {
    tabs = await chrome.tabs.query({ url: MATCHES })
  } catch {
    return
  }

  for (const tab of tabs) {
    if (tab.id === undefined) {
      continue
    }

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: [BRIDGE_SCRIPT_FILE],
      })
      await chrome.scripting.executeScript({
        target: { tabId: tab.id, allFrames: true },
        files: [HOOK_SCRIPT_FILE],
        world: 'MAIN',
      })
    } catch {
      // 受限页面（商店、内部页等）无法注入，忽略
    }
  }
}

/**
 * 让动态注册状态与存储中的开关/暂停站点保持一致。
 * Service Worker 启动、扩展安装/更新后都需要对账。
 */
export async function syncInterceptionRegistration(): Promise<void> {
  const [enabled, pausedSites] = await Promise.all([
    getInterceptionEnabled(),
    getPausedSites(),
  ])

  if (!(await needsRegistrationSync(enabled, pausedSites))) {
    return
  }

  await unregisterInterceptionScripts()

  if (!enabled) {
    return
  }

  await registerInterceptionScripts(pausedSites)
}

export async function applyInterceptionEnabled(
  enabled: boolean,
): Promise<void> {
  await setInterceptionEnabled(enabled)
  await syncInterceptionRegistration()

  if (enabled) {
    await injectIntoOpenTabs()
  }
}

export async function applySitePause(
  origin: string,
  paused: boolean,
): Promise<void> {
  const sites = new Set(await getPausedSites())
  if (paused) {
    sites.add(origin)
  } else {
    sites.delete(origin)
  }

  await setPausedSites([...sites])
  await syncInterceptionRegistration()
}
