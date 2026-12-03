import { defineContentScript } from 'wxt/utils/define-content-script'
import {
  getEnabledSites,
  getInterceptionEnabled,
} from '@/lib/ajax-interceptor/state'
import { getInterceptionRules } from '@/lib/ajax-interceptor/rules'
import {
  AJAX_INTERCEPTOR_BRIDGE_CHANNEL,
  AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY,
  AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY,
  AJAX_INTERCEPTOR_RULES_STORAGE_KEY,
  type AjaxInterceptorPageMessage,
  type BridgeConfigPayload,
  type BridgeRulePayload,
  type InterceptionRule,
} from '@/types/ajax-interceptor'

const INSTALL_KEY = '__qhelperAjaxInterceptorBridgeInstalled'

type BridgeWindow = Window & {
  [INSTALL_KEY]?: boolean
}

function toBridgeRule(rule: InterceptionRule): BridgeRulePayload {
  return {
    id: rule.id,
    name: rule.name,
    match: rule.match,
    requestOverride: rule.requestOverride,
    responseMock: rule.responseMock,
  }
}

function startBridge(): void {
  let latest: BridgeConfigPayload | null = null
  let buildToken = 0

  const postConfig = (payload: BridgeConfigPayload) => {
    window.postMessage(
      {
        channel: AJAX_INTERCEPTOR_BRIDGE_CHANNEL,
        source: 'qhelper-ajax-interceptor-bridge',
        type: 'config',
        payload,
      } satisfies AjaxInterceptorPageMessage,
      window.location.origin,
    )
  }

  const refresh = async () => {
    const token = ++buildToken

    let payload: BridgeConfigPayload
    try {
      const [enabled, enabledSites, rules] = await Promise.all([
        getInterceptionEnabled(),
        getEnabledSites(),
        getInterceptionRules(),
      ])

      const siteEnabled = enabledSites.includes(window.location.origin)
      payload =
        enabled && siteEnabled
          ? { enabled: true, rules: rules.map(toBridgeRule) }
          : { enabled: false, rules: [] }
    } catch (error) {
      console.warn('[QHelper 接口拦截] 读取规则失败', error)
      payload = { enabled: false, rules: [] }
    }

    if (token !== buildToken) {
      return
    }

    latest = payload
    postConfig(payload)
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) {
      return
    }

    const data = event.data as { channel?: unknown; type?: unknown } | null
    if (
      !data ||
      data.channel !== AJAX_INTERCEPTOR_BRIDGE_CHANNEL ||
      data.type !== 'ready'
    ) {
      return
    }

    if (latest) {
      postConfig(latest)
    } else {
      void refresh()
    }
  })

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') {
      return
    }

    if (
      AJAX_INTERCEPTOR_RULES_STORAGE_KEY in changes ||
      AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY in changes ||
      AJAX_INTERCEPTOR_ENABLED_SITES_STORAGE_KEY in changes
    ) {
      void refresh()
    }
  })

  void refresh()
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  allFrames: true,
  registration: 'runtime',
  main() {
    const bridgeWindow = window as BridgeWindow
    if (bridgeWindow[INSTALL_KEY]) {
      return
    }
    bridgeWindow[INSTALL_KEY] = true

    startBridge()
  },
})
