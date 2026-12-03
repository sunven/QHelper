import { defineContentScript } from 'wxt/utils/define-content-script'
import type {
  CompiledRequestOverride,
  CompiledResponseMock,
  CompiledRule,
} from '@/lib/ajax-interceptor/runtime-rules'
import {
  compileBridgeRules,
  findCompiledRule,
  getEffectiveRequestOverride,
} from '@/lib/ajax-interceptor/runtime-rules'
import {
  AJAX_INTERCEPTOR_BRIDGE_CHANNEL,
  AJAX_INTERCEPTOR_CONFIG_WAIT_MS,
  type AjaxInterceptorPageMessage,
  type BridgeConfigPayload,
  type HeaderOperation,
} from '@/types/ajax-interceptor'

const INSTALL_KEY = '__qhelperAjaxInterceptorHookInstalled'

const XHR_EVENT_TYPES = new Set<string>([
  'readystatechange',
  'loadstart',
  'progress',
  'load',
  'loadend',
  'error',
  'abort',
  'timeout',
])

const HANDLER_EVENTS: Record<string, string> = {
  onreadystatechange: 'readystatechange',
  onloadstart: 'loadstart',
  onprogress: 'progress',
  onload: 'load',
  onloadend: 'loadend',
  onerror: 'error',
  onabort: 'abort',
  ontimeout: 'timeout',
}

const STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  204: 'No Content',
  206: 'Partial Content',
  301: 'Moved Permanently',
  302: 'Found',
  304: 'Not Modified',
  307: 'Temporary Redirect',
  308: 'Permanent Redirect',
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  405: 'Method Not Allowed',
  408: 'Request Timeout',
  409: 'Conflict',
  410: 'Gone',
  422: 'Unprocessable Entity',
  429: 'Too Many Requests',
  500: 'Internal Server Error',
  501: 'Not Implemented',
  502: 'Bad Gateway',
  503: 'Service Unavailable',
  504: 'Gateway Timeout',
}

type RuntimeConfig = {
  enabled: boolean
  rules: CompiledRule[]
}

type MockSnapshot = {
  status: number
  statusText: string
  headers: readonly HeaderOperation[]
  body: string
}

type XhrListenerEntry = {
  listener: EventListenerOrEventListenerObject
  once: boolean
}

type XhrState = {
  method: string
  url: string
  async: boolean
  userHeaders: Array<[string, string]>
  rule: CompiledRule | null
  mock: MockSnapshot | null
  displayReadyState: number | null
  direct: boolean
  listeners: Map<string, Set<XhrListenerEntry>>
  handlers: Map<string, EventListener>
}

const nativeCall = (fn: unknown, self: unknown, ...args: unknown[]): unknown =>
  (fn as (...callArgs: unknown[]) => unknown).apply(self, args)

function resolveUrl(url: string): string {
  try {
    return new URL(url, window.location.href).href
  } catch {
    return url
  }
}

function getStatusText(status: number): string {
  return STATUS_TEXT[status] ?? ''
}

function findResponseHeader(
  headers: readonly HeaderOperation[],
  name: string,
): string | null {
  const lower = name.toLowerCase()
  for (const header of headers) {
    if (header.action === 'set' && header.name.toLowerCase() === lower) {
      return header.value
    }
  }

  return null
}

function formatResponseHeaders(headers: readonly HeaderOperation[]): string {
  return headers
    .filter((header) => header.action === 'set')
    .map((header) => `${header.name}: ${header.value}\r\n`)
    .join('')
}

function applyHeaderOperations(
  base: ReadonlyArray<[string, string]>,
  operations: readonly HeaderOperation[],
): Array<[string, string]> {
  if (operations.length === 0) {
    return base.map(([name, value]) => [name, value])
  }

  const removed = new Set(
    operations
      .filter((operation) => operation.action === 'remove')
      .map((operation) => operation.name.toLowerCase()),
  )
  const sets = operations.filter((operation) => operation.action === 'set')
  const setNames = new Set(
    sets.map((operation) => operation.name.toLowerCase()),
  )

  const result = base.filter(([name]) => {
    const lower = name.toLowerCase()
    return !removed.has(lower) && !setNames.has(lower)
  })

  for (const operation of sets) {
    result.push([operation.name, operation.value])
  }

  return result
}

function buildXhrResponseValue(
  responseType: XMLHttpRequestResponseType,
  body: string,
): unknown {
  switch (responseType) {
    case '':
    case 'text':
      return body
    case 'json':
      try {
        return JSON.parse(body) as unknown
      } catch {
        return null
      }
    case 'arraybuffer':
      return new TextEncoder().encode(body).buffer
    case 'blob':
      return new Blob([body], { type: 'text/plain' })
    default:
      return null
  }
}

type HookableWindow = Window & {
  [INSTALL_KEY]?: boolean
}

export default defineContentScript({
  matches: ['http://*/*', 'https://*/*'],
  runAt: 'document_start',
  allFrames: true,
  world: 'MAIN',
  registration: 'runtime',
  main() {
    const hookWindow = window as HookableWindow
    if (hookWindow[INSTALL_KEY]) {
      return
    }
    hookWindow[INSTALL_KEY] = true

    installBridge()
    installFetchHook()
    installXhrHook()

    window.postMessage(
      {
        channel: AJAX_INTERCEPTOR_BRIDGE_CHANNEL,
        source: 'qhelper-ajax-interceptor-hook',
        type: 'ready',
      } satisfies AjaxInterceptorPageMessage,
      window.location.origin,
    )
  },
})

let config: RuntimeConfig | null = null
let configTimedOut = false
let waiters: Array<() => void> = []
let waitTimer: number | null = null

function getActiveRules(): CompiledRule[] {
  return config?.enabled ? config.rules : []
}

function flushWaiters(): void {
  const pending = waiters
  waiters = []
  for (const resolve of pending) {
    resolve()
  }
}

function waitForConfig(): Promise<void> {
  if (config !== null || configTimedOut) {
    return Promise.resolve()
  }

  return new Promise((resolve) => {
    waiters.push(resolve)
    if (waitTimer === null) {
      waitTimer = window.setTimeout(() => {
        waitTimer = null
        configTimedOut = true
        console.warn(
          '[QHelper 接口拦截] 规则配置加载超时，早期请求已放行；后续请求在配置到达后生效',
        )
        flushWaiters()
      }, AJAX_INTERCEPTOR_CONFIG_WAIT_MS)
    }
  })
}

function applyConfig(payload: BridgeConfigPayload): void {
  config = {
    enabled: payload.enabled === true,
    rules: payload.enabled ? compileBridgeRules(payload.rules) : [],
  }

  if (waitTimer !== null) {
    clearTimeout(waitTimer)
    waitTimer = null
  }
  flushWaiters()
}

function installBridge(): void {
  window.addEventListener('message', (event) => {
    if (event.source !== window) {
      return
    }

    const data = event.data as Partial<AjaxInterceptorPageMessage> | null
    if (
      !data ||
      data.channel !== AJAX_INTERCEPTOR_BRIDGE_CHANNEL ||
      data.type !== 'config'
    ) {
      return
    }

    const payload = (data as { payload?: unknown }).payload
    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof (payload as BridgeConfigPayload).enabled !== 'boolean' ||
      !Array.isArray((payload as BridgeConfigPayload).rules)
    ) {
      return
    }

    applyConfig(payload as BridgeConfigPayload)
  })
}

function logHit(rule: CompiledRule, url: string, modeLabel: string): void {
  console.info(
    `[QHelper 接口拦截] 命中「${rule.name}」${window.location.origin} → ${url}（${modeLabel}）`,
  )
}

function createXhrEvent(type: string, target: XMLHttpRequest): Event {
  const event =
    type === 'readystatechange' ||
    type === 'error' ||
    type === 'abort' ||
    type === 'timeout'
      ? new Event(type)
      : new ProgressEvent(type, {
          lengthComputable: false,
          loaded: 0,
          total: 0,
        })

  try {
    Object.defineProperty(event, 'target', {
      configurable: true,
      value: target,
    })
    Object.defineProperty(event, 'currentTarget', {
      configurable: true,
      value: target,
    })
  } catch {
    // target 影子属性失败不影响监听器调用
  }

  return event
}

function emitToUsers(
  xhr: XMLHttpRequest,
  state: XhrState,
  type: string,
  event: Event,
): void {
  const handler = state.handlers.get(type)
  if (handler) {
    try {
      handler.call(xhr, event)
    } catch (error) {
      console.error(error)
    }
  }

  const listeners = state.listeners.get(type)
  if (!listeners || listeners.size === 0) {
    return
  }

  for (const entry of [...listeners]) {
    try {
      if (typeof entry.listener === 'function') {
        entry.listener.call(xhr, event)
      } else {
        entry.listener.handleEvent(event)
      }
    } catch (error) {
      console.error(error)
    }

    if (entry.once) {
      listeners.delete(entry)
    }
  }
}

function createMockResponse(mock: CompiledResponseMock): Response {
  const headers = new Headers()
  for (const operation of mock.headers) {
    if (operation.action === 'set') {
      headers.set(operation.name, operation.value)
    } else {
      headers.delete(operation.name)
    }
  }

  const nullBodyStatus =
    mock.status === 204 || mock.status === 205 || mock.status === 304

  return new Response(nullBodyStatus ? null : mock.body, {
    status: mock.status,
    statusText: getStatusText(mock.status),
    headers,
  })
}

function applyFetchRequestOverride(
  request: Request,
  override: CompiledRequestOverride,
): Request {
  let next = request

  if (override.url) {
    next = new Request(resolveUrl(override.url), next)
  }

  if (override.headers.length > 0) {
    const headers = new Headers(next.headers)
    for (const operation of override.headers) {
      if (operation.action === 'set') {
        headers.set(operation.name, operation.value)
      } else {
        headers.delete(operation.name)
      }
    }
    next = new Request(next, { headers })
  }

  if (override.body !== null) {
    const method = next.method.toUpperCase()
    if (method !== 'GET' && method !== 'HEAD') {
      next = new Request(next, { body: override.body })
    }
  }

  return next
}

function installFetchHook(): void {
  if (typeof window.fetch !== 'function') {
    return
  }

  const originalFetch = window.fetch

  const hookedFetch = async function fetch(
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    await waitForConfig()

    const rules = getActiveRules()
    if (rules.length === 0) {
      return originalFetch.call(window, input, init)
    }

    let request: Request
    try {
      request = new Request(input, init)
    } catch {
      return originalFetch.call(window, input, init)
    }

    const method = (init?.method ?? request.method ?? 'GET').toUpperCase()
    const rule = findCompiledRule(rules, { url: request.url, method })
    if (!rule) {
      return originalFetch.call(window, input, init)
    }

    const signal = init?.signal ?? request.signal
    if (signal?.aborted) {
      return Promise.reject(
        new DOMException('The operation was aborted.', 'AbortError'),
      )
    }

    const override = getEffectiveRequestOverride(rule)
    const responseMock = rule.responseMock

    if (responseMock?.mode === 'direct') {
      logHit(rule, request.url, '直返')
      return createMockResponse(responseMock)
    }

    if (!override && !responseMock) {
      return originalFetch.call(window, input, init)
    }

    logHit(
      rule,
      request.url,
      responseMock?.mode === 'passthrough' ? '透传改写' : '请求改写',
    )

    const nextRequest = override
      ? applyFetchRequestOverride(request, override)
      : request
    const response = await originalFetch.call(window, nextRequest)

    if (responseMock?.mode === 'passthrough') {
      return createMockResponse(responseMock)
    }

    return response
  }

  window.fetch = hookedFetch as typeof window.fetch
}

function getOwnGetter(
  prototype: object,
  property: string,
): ((this: unknown) => unknown) | null {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, property)
  return (descriptor?.get as ((this: unknown) => unknown) | undefined) ?? null
}

function installXhrHook(): void {
  const NativeXHR = window.XMLHttpRequest
  if (!NativeXHR) {
    return
  }

  const nativeProto = NativeXHR.prototype
  const readyStateGetter = getOwnGetter(nativeProto, 'readyState')
  const statusGetter = getOwnGetter(nativeProto, 'status')
  const statusTextGetter = getOwnGetter(nativeProto, 'statusText')
  const responseGetter = getOwnGetter(nativeProto, 'response')
  const responseTextGetter = getOwnGetter(nativeProto, 'responseText')
  const nativeOpen = nativeProto.open
  const nativeSend = nativeProto.send
  const nativeSetRequestHeader = nativeProto.setRequestHeader
  const nativeGetAllResponseHeaders = nativeProto.getAllResponseHeaders
  const nativeGetResponseHeader = nativeProto.getResponseHeader
  const eventTargetAdd = EventTarget.prototype.addEventListener
  const xhrStates = new WeakMap<XMLHttpRequest, XhrState>()

  function getNativeReadyState(xhr: XMLHttpRequest): number {
    return readyStateGetter
      ? Number(readyStateGetter.call(xhr))
      : xhr.readyState
  }

  function getNativeStatus(xhr: XMLHttpRequest): number {
    return statusGetter ? Number(statusGetter.call(xhr)) : 0
  }

  function finalizePassthrough(xhr: XMLHttpRequest, state: XhrState): void {
    const mock = state.rule?.responseMock
    if (state.mock || !mock || mock.mode !== 'passthrough') {
      return
    }

    if (!getNativeStatus(xhr)) {
      return
    }

    state.mock = {
      status: mock.status,
      statusText: getStatusText(mock.status),
      headers: mock.headers,
      body: mock.body,
    }
  }

  function synthesizeDirectResponse(
    xhr: XMLHttpRequest,
    state: XhrState,
    mock: CompiledResponseMock,
  ): void {
    state.mock = {
      status: mock.status,
      statusText: getStatusText(mock.status),
      headers: mock.headers,
      body: mock.body,
    }
    state.displayReadyState = 1

    const emit = (type: string) => {
      emitToUsers(xhr, state, type, createXhrEvent(type, xhr))
    }

    window.setTimeout(() => {
      emit('loadstart')
      state.displayReadyState = 2
      emit('readystatechange')
      state.displayReadyState = 3
      emit('readystatechange')
      state.displayReadyState = 4
      emit('readystatechange')
      emit('load')
      emit('loadend')
    }, 0)
  }

  /** 同步 XHR 的 send 必须在返回前就填好响应；事件同步触发。 */
  function synthesizeSyncDirectResponse(
    xhr: XMLHttpRequest,
    state: XhrState,
    mock: CompiledResponseMock,
  ): void {
    state.mock = {
      status: mock.status,
      statusText: getStatusText(mock.status),
      headers: mock.headers,
      body: mock.body,
    }
    state.displayReadyState = 1

    const emit = (type: string) => {
      emitToUsers(xhr, state, type, createXhrEvent(type, xhr))
    }

    emit('loadstart')
    state.displayReadyState = 2
    emit('readystatechange')
    state.displayReadyState = 3
    emit('readystatechange')
    state.displayReadyState = 4
    emit('readystatechange')
    emit('load')
    emit('loadend')
  }

  function forwardRequestHeaders(
    xhr: XMLHttpRequest,
    state: XhrState,
    override: CompiledRequestOverride | null,
  ): void {
    const headers = applyHeaderOperations(
      state.userHeaders,
      override?.headers ?? [],
    )

    for (const [name, value] of headers) {
      nativeCall(nativeSetRequestHeader, xhr, name, value)
    }
  }

  function performSend(
    xhr: XMLHttpRequest,
    state: XhrState,
    body: Document | XMLHttpRequestBodyInit | null,
  ): void {
    const rules = getActiveRules()
    const rule =
      rules.length > 0
        ? findCompiledRule(rules, { url: state.url, method: state.method })
        : null
    state.rule = rule

    if (!rule) {
      forwardRequestHeaders(xhr, state, null)
      nativeCall(nativeSend, xhr, body)
      return
    }

    const override = getEffectiveRequestOverride(rule)
    const responseMock = rule.responseMock

    if (responseMock?.mode === 'direct') {
      state.direct = true
      logHit(rule, state.url, '直返')
      synthesizeDirectResponse(xhr, state, responseMock)
      return
    }

    logHit(
      rule,
      state.url,
      responseMock?.mode === 'passthrough' ? '透传改写' : '请求改写',
    )

    if (override?.url) {
      nativeCall(
        nativeOpen,
        xhr,
        state.method,
        resolveUrl(override.url),
        state.async,
      )
    }

    forwardRequestHeaders(xhr, state, override)
    const finalBody = override && override.body !== null ? override.body : body
    nativeCall(nativeSend, xhr, finalBody)
  }

  function handleAsyncSend(
    xhr: XMLHttpRequest,
    state: XhrState,
    body: Document | XMLHttpRequestBodyInit | null,
  ): void {
    if (config !== null || configTimedOut) {
      performSend(xhr, state, body)
      return
    }

    void waitForConfig().then(() => {
      performSend(xhr, state, body)
    })
  }

  class QHelperXMLHttpRequest extends NativeXHR {
    constructor() {
      super()

      const xhr = this
      const state: XhrState = {
        method: 'GET',
        url: '',
        async: true,
        userHeaders: [],
        rule: null,
        mock: null,
        displayReadyState: null,
        direct: false,
        listeners: new Map(),
        handlers: new Map(),
      }
      xhrStates.set(xhr, state)

      Object.defineProperty(xhr, 'readyState', {
        configurable: true,
        get: () => state.displayReadyState ?? getNativeReadyState(xhr),
      })
      Object.defineProperty(xhr, 'status', {
        configurable: true,
        get: () => (state.mock ? state.mock.status : getNativeStatus(xhr)),
      })
      Object.defineProperty(xhr, 'statusText', {
        configurable: true,
        get: () =>
          state.mock
            ? state.mock.statusText
            : statusTextGetter
              ? String(statusTextGetter.call(xhr))
              : '',
      })
      Object.defineProperty(xhr, 'responseText', {
        configurable: true,
        get: () =>
          state.mock
            ? state.mock.body
            : responseTextGetter
              ? String(responseTextGetter.call(xhr))
              : '',
      })
      Object.defineProperty(xhr, 'response', {
        configurable: true,
        get: () =>
          state.mock
            ? buildXhrResponseValue(xhr.responseType, state.mock.body)
            : responseGetter
              ? responseGetter.call(xhr)
              : null,
      })

      for (const [property, eventType] of Object.entries(HANDLER_EVENTS)) {
        Object.defineProperty(xhr, property, {
          configurable: true,
          get: () => state.handlers.get(eventType) ?? null,
          set: (value: unknown) => {
            if (typeof value === 'function') {
              state.handlers.set(eventType, value as EventListener)
            } else {
              state.handlers.delete(eventType)
            }
          },
        })
      }

      const addEventListenerOverride = (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | AddEventListenerOptions,
      ) => {
        if (!listener) {
          return
        }

        if (!XHR_EVENT_TYPES.has(type)) {
          eventTargetAdd.call(xhr, type, listener, options)
          return
        }

        let listeners = state.listeners.get(type)
        if (!listeners) {
          listeners = new Set()
          state.listeners.set(type, listeners)
        }
        listeners.add({
          listener,
          once:
            typeof options === 'object' && options !== null
              ? options.once === true
              : false,
        })
      }

      const removeEventListenerOverride = (
        type: string,
        listener: EventListenerOrEventListenerObject | null,
        options?: boolean | EventListenerOptions,
      ) => {
        if (!listener) {
          return
        }

        if (!XHR_EVENT_TYPES.has(type)) {
          EventTarget.prototype.removeEventListener.call(
            xhr,
            type,
            listener,
            options,
          )
          return
        }

        const listeners = state.listeners.get(type)
        if (!listeners) {
          return
        }

        for (const entry of listeners) {
          if (entry.listener === listener) {
            listeners.delete(entry)
          }
        }
      }

      xhr.addEventListener =
        addEventListenerOverride as unknown as XMLHttpRequest['addEventListener']
      xhr.removeEventListener =
        removeEventListenerOverride as unknown as XMLHttpRequest['removeEventListener']

      xhr.open = function open(...args: unknown[]): void {
        const [method, url, async = true] = args as [
          string,
          string | URL,
          boolean?,
        ]

        state.method = String(method)
        state.url = resolveUrl(String(url))
        state.async = async !== false
        state.userHeaders = []
        state.rule = null
        state.mock = null
        state.displayReadyState = null
        state.direct = false

        nativeCall(nativeOpen, xhr, ...args)
      } as XMLHttpRequest['open']

      xhr.setRequestHeader = function setRequestHeader(
        name: string,
        value: string,
      ): void {
        state.userHeaders.push([name, String(value)])
      }

      xhr.send = function send(
        body?: Document | XMLHttpRequestBodyInit | null,
      ): void {
        const requestBody = body ?? null

        if (!state.async) {
          const rule = config?.enabled
            ? findCompiledRule(config.rules, {
                url: state.url,
                method: state.method,
              })
            : null
          state.rule = rule
          const responseMock = rule?.responseMock

          if (rule && responseMock?.mode === 'direct') {
            state.direct = true
            logHit(rule, state.url, '直返')
            synthesizeSyncDirectResponse(xhr, state, responseMock)
            return
          }

          const override = rule ? getEffectiveRequestOverride(rule) : null

          if (override?.url) {
            nativeCall(
              nativeOpen,
              xhr,
              state.method,
              resolveUrl(override.url),
              state.async,
            )
          }

          forwardRequestHeaders(xhr, state, override)
          const finalBody =
            override && override.body !== null ? override.body : requestBody
          nativeCall(nativeSend, xhr, finalBody)
          return
        }

        handleAsyncSend(xhr, state, requestBody)
      }

      xhr.getAllResponseHeaders = function getAllResponseHeaders(): string {
        return state.mock
          ? formatResponseHeaders(state.mock.headers)
          : String(nativeCall(nativeGetAllResponseHeaders, xhr) ?? '')
      }

      xhr.getResponseHeader = function getResponseHeader(
        name: string,
      ): string | null {
        return state.mock
          ? findResponseHeader(state.mock.headers, name)
          : ((nativeCall(nativeGetResponseHeader, xhr, name) as
              | string
              | null) ?? null)
      }

      eventTargetAdd.call(xhr, 'readystatechange', () => {
        if (state.direct) {
          return
        }

        if (getNativeReadyState(xhr) === 4) {
          finalizePassthrough(xhr, state)
        }

        emitToUsers(
          xhr,
          state,
          'readystatechange',
          createXhrEvent('readystatechange', xhr),
        )
      })

      for (const type of XHR_EVENT_TYPES) {
        if (type === 'readystatechange') {
          continue
        }

        eventTargetAdd.call(xhr, type, (event: Event) => {
          if (state.direct) {
            return
          }

          emitToUsers(xhr, state, type, event)
        })
      }
    }
  }

  window.XMLHttpRequest =
    QHelperXMLHttpRequest as unknown as typeof XMLHttpRequest
}
