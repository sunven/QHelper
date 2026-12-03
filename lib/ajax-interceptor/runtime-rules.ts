import type {
  BridgeRulePayload,
  HeaderOperation,
  HttpMethod,
  ResponseMode,
} from '@/types/ajax-interceptor'
import { compileUrlPattern, matchMethod } from './matching'

export type CompiledRequestOverride = {
  url: string
  headers: readonly HeaderOperation[]
  body: string | null
}

export type CompiledResponseMock = {
  mode: ResponseMode
  status: number
  headers: readonly HeaderOperation[]
  body: string
}

export type CompiledRule = {
  id: string
  name: string
  urlRegex: RegExp
  methods: readonly HttpMethod[]
  requestOverride: CompiledRequestOverride | null
  responseMock: CompiledResponseMock | null
}

/**
 * 页面侧运行时规则索引：只保留可命中的规则（URL 可编译且至少有一个动作），
 * 顺序即优先级，第一条命中生效。
 */
export function compileBridgeRules(
  payload: readonly BridgeRulePayload[],
): CompiledRule[] {
  const rules: CompiledRule[] = []

  for (const rule of payload) {
    const urlRegex = compileUrlPattern(rule.match.url, rule.match.mode)
    if (!urlRegex) {
      continue
    }

    const requestOverride = rule.requestOverride?.enabled
      ? {
          url: rule.requestOverride.url.trim(),
          headers: rule.requestOverride.headers,
          body: rule.requestOverride.body,
        }
      : null

    const responseMock = rule.responseMock?.enabled
      ? {
          mode: rule.responseMock.mode,
          status: rule.responseMock.status,
          headers: rule.responseMock.headers,
          body: rule.responseMock.body,
        }
      : null

    if (!requestOverride && !responseMock) {
      continue
    }

    rules.push({
      id: rule.id,
      name: rule.name,
      urlRegex,
      methods: rule.match.methods,
      requestOverride,
      responseMock,
    })
  }

  return rules
}

export function findCompiledRule(
  rules: readonly CompiledRule[],
  request: { url: string; method: string },
): CompiledRule | null {
  for (const rule of rules) {
    if (!matchMethod(rule.methods, request.method)) {
      continue
    }

    if (!rule.urlRegex.test(request.url)) {
      continue
    }

    return rule
  }

  return null
}

/** 直返模式下请求不发出，请求改写随之失效。 */
export function getEffectiveRequestOverride(
  rule: CompiledRule,
): CompiledRequestOverride | null {
  if (!rule.requestOverride) {
    return null
  }

  if (rule.responseMock?.mode === 'direct') {
    return null
  }

  return rule.requestOverride
}
