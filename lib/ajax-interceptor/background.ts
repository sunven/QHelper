import { getErrorMessage } from '@/lib/utils'
import type {
  AjaxInterceptorResponse,
  AjaxInterceptorState,
} from '@/types/ajax-interceptor'
import {
  applyInterceptionEnabled,
  applySiteEnabled,
  syncInterceptionRegistration,
} from './registration'
import {
  getEnabledSites,
  getInterceptionEnabled,
  normalizeSiteOrigin,
} from './state'

function ok<T>(data: T): AjaxInterceptorResponse<T> {
  return { ok: true, data }
}

function fail(error: unknown): AjaxInterceptorResponse<never> {
  return { ok: false, error: getErrorMessage(error) }
}

async function getState(): Promise<AjaxInterceptorState> {
  const [enabled, enabledSites] = await Promise.all([
    getInterceptionEnabled(),
    getEnabledSites(),
  ])

  return { enabled, enabledSites }
}

export type AjaxInterceptorController = {
  reconcile: () => Promise<void>
  handleMessage: (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (response?: unknown) => void,
  ) => boolean
}

export function createAjaxInterceptorController(): AjaxInterceptorController {
  return {
    reconcile: async () => {
      try {
        await syncInterceptionRegistration()
      } catch (error) {
        console.warn('[QHelper 接口拦截] 同步注入状态失败', error)
      }
    },

    handleMessage(message, _sender, sendResponse) {
      const type = (message as { type?: unknown } | null)?.type

      if (type === 'AJAX_INTERCEPTOR_GET_STATE') {
        void getState()
          .then((state) => sendResponse(ok(state)))
          .catch((error) => sendResponse(fail(error)))
        return true
      }

      if (type === 'AJAX_INTERCEPTOR_SET_ENABLED') {
        const enabled = (message as { enabled?: unknown }).enabled
        if (typeof enabled !== 'boolean') {
          sendResponse(fail(new Error('参数无效')))
          return false
        }

        void applyInterceptionEnabled(enabled)
          .then(() => getState())
          .then((state) => sendResponse(ok(state)))
          .catch((error) => sendResponse(fail(error)))
        return true
      }

      if (type === 'AJAX_INTERCEPTOR_SET_SITE_ENABLED') {
        const origin = normalizeSiteOrigin(
          (message as { origin?: unknown }).origin,
        )
        const enabled = (message as { enabled?: unknown }).enabled
        if (!origin || typeof enabled !== 'boolean') {
          sendResponse(fail(new Error('参数无效')))
          return false
        }

        void applySiteEnabled(origin, enabled)
          .then(() => getState())
          .then((state) => sendResponse(ok(state)))
          .catch((error) => sendResponse(fail(error)))
        return true
      }

      return false
    },
  }
}
