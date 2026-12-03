export type HttpMethod =
  | 'GET'
  | 'POST'
  | 'PUT'
  | 'DELETE'
  | 'PATCH'
  | 'HEAD'
  | 'OPTIONS'

export const AJAX_INTERCEPTOR_HTTP_METHODS: readonly HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'DELETE',
  'PATCH',
  'HEAD',
  'OPTIONS',
]

export type MatchMode = 'wildcard' | 'regex'

export type HeaderOperationAction = 'set' | 'remove'

export type HeaderOperation = {
  action: HeaderOperationAction
  name: string
  value: string
}

export type RequestOverride = {
  enabled: boolean
  url: string
  headers: HeaderOperation[]
  body: string | null
}

export type ResponseMode = 'direct' | 'passthrough'

export type ResponseMock = {
  enabled: boolean
  mode: ResponseMode
  status: number
  headers: HeaderOperation[]
  body: string
}

export type InterceptionRule = {
  id: string
  name: string
  enabled: boolean
  match: {
    url: string
    mode: MatchMode
    methods: HttpMethod[]
  }
  requestOverride: RequestOverride
  responseMock: ResponseMock
  createdAt: number
  updatedAt: number
}

export const AJAX_INTERCEPTOR_TOOL_ID = 'ajax-interceptor'

export const AJAX_INTERCEPTOR_RULES_STORAGE_KEY = 'tool_ajax-interceptor_rules'
export const AJAX_INTERCEPTOR_ENABLED_STORAGE_KEY =
  'tool_ajax-interceptor_enabled'
export const AJAX_INTERCEPTOR_PAUSED_SITES_STORAGE_KEY =
  'tool_ajax-interceptor_paused_sites'

export const AJAX_INTERCEPTOR_BRIDGE_CHANNEL = 'qhelper-ajax-interceptor'

export const AJAX_INTERCEPTOR_STATUS_MIN = 200
export const AJAX_INTERCEPTOR_STATUS_MAX = 599
export const AJAX_INTERCEPTOR_DEFAULT_STATUS = 200
export const AJAX_INTERCEPTOR_NAME_MAX_LENGTH = 120

/** 规则未就绪时页面请求的排队上限，超时后放行。 */
export const AJAX_INTERCEPTOR_CONFIG_WAIT_MS = 500

export const AJAX_INTERCEPTOR_EXPORT_SCHEMA_VERSION = 1

export type AjaxInterceptorExportPayload = {
  schemaVersion: number
  exportedAt: number
  rules: InterceptionRule[]
}

export type AjaxInterceptorState = {
  enabled: boolean
  pausedSites: string[]
}

export type AjaxInterceptorResponse<T> =
  | { ok: true; data: T }
  | { ok: false; error: string }

export type AjaxInterceptorMessage =
  | { type: 'AJAX_INTERCEPTOR_GET_STATE' }
  | { type: 'AJAX_INTERCEPTOR_SET_ENABLED'; enabled: boolean }
  | { type: 'AJAX_INTERCEPTOR_PAUSE_SITE'; origin: string }
  | { type: 'AJAX_INTERCEPTOR_RESUME_SITE'; origin: string }

export type BridgeRulePayload = {
  id: string
  name: string
  match: {
    url: string
    mode: MatchMode
    methods: HttpMethod[]
  }
  requestOverride: RequestOverride
  responseMock: ResponseMock
}

export type BridgeConfigPayload = {
  enabled: boolean
  rules: BridgeRulePayload[]
}

export type AjaxInterceptorPageMessage =
  | {
      channel: typeof AJAX_INTERCEPTOR_BRIDGE_CHANNEL
      source: 'qhelper-ajax-interceptor-bridge'
      type: 'config'
      payload: BridgeConfigPayload
    }
  | {
      channel: typeof AJAX_INTERCEPTOR_BRIDGE_CHANNEL
      source: 'qhelper-ajax-interceptor-hook'
      type: 'ready'
    }
