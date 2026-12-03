import type {
  AjaxInterceptorExportPayload,
  HeaderOperation,
  HttpMethod,
  InterceptionRule,
  MatchMode,
  RequestOverride,
  ResponseMock,
} from '@/types/ajax-interceptor'
import {
  AJAX_INTERCEPTOR_DEFAULT_STATUS,
  AJAX_INTERCEPTOR_EXPORT_SCHEMA_VERSION,
  AJAX_INTERCEPTOR_HTTP_METHODS,
  AJAX_INTERCEPTOR_NAME_MAX_LENGTH,
  AJAX_INTERCEPTOR_RULES_STORAGE_KEY,
  AJAX_INTERCEPTOR_STATUS_MAX,
  AJAX_INTERCEPTOR_STATUS_MIN,
} from '@/types/ajax-interceptor'

const METHOD_SET = new Set<string>(AJAX_INTERCEPTOR_HTTP_METHODS)
const HEADER_NAME_REGEX = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/

function sanitizeString(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function sanitizeMethods(value: unknown): HttpMethod[] {
  if (!Array.isArray(value)) {
    return []
  }

  const methods: HttpMethod[] = []
  for (const item of value) {
    if (typeof item !== 'string') {
      continue
    }

    const method = item.trim().toUpperCase()
    if (METHOD_SET.has(method) && !methods.includes(method as HttpMethod)) {
      methods.push(method as HttpMethod)
    }
  }

  return methods
}

export function sanitizeHeaderOperations(value: unknown): HeaderOperation[] {
  if (!Array.isArray(value)) {
    return []
  }

  const operations: HeaderOperation[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue
    }

    const candidate = item as Partial<HeaderOperation>
    const name = sanitizeString(candidate.name).trim()
    if (!name || !HEADER_NAME_REGEX.test(name)) {
      continue
    }

    const action = candidate.action === 'remove' ? 'remove' : 'set'
    operations.push({
      action,
      name,
      value: action === 'set' ? sanitizeString(candidate.value) : '',
    })
  }

  return operations
}

function sanitizeRequestOverride(value: unknown): RequestOverride {
  const candidate =
    value && typeof value === 'object'
      ? (value as Partial<RequestOverride>)
      : {}

  return {
    enabled: candidate.enabled === true,
    url: sanitizeString(candidate.url).trim(),
    headers: sanitizeHeaderOperations(candidate.headers),
    body: typeof candidate.body === 'string' ? candidate.body : null,
  }
}

function sanitizeResponseMock(value: unknown): ResponseMock {
  const candidate =
    value && typeof value === 'object' ? (value as Partial<ResponseMock>) : {}

  const rawStatus =
    typeof candidate.status === 'number' && Number.isFinite(candidate.status)
      ? Math.round(candidate.status)
      : AJAX_INTERCEPTOR_DEFAULT_STATUS
  const status = Math.min(
    AJAX_INTERCEPTOR_STATUS_MAX,
    Math.max(AJAX_INTERCEPTOR_STATUS_MIN, rawStatus),
  )

  return {
    enabled: candidate.enabled === true,
    mode: candidate.mode === 'passthrough' ? 'passthrough' : 'direct',
    status,
    headers: sanitizeHeaderOperations(candidate.headers),
    body: sanitizeString(candidate.body),
  }
}

export function sanitizeInterceptionRule(
  value: unknown,
): InterceptionRule | null {
  if (!value || typeof value !== 'object') {
    return null
  }

  const candidate = value as Partial<InterceptionRule>
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
    return null
  }

  const matchCandidate =
    candidate.match && typeof candidate.match === 'object'
      ? candidate.match
      : null
  const pattern = sanitizeString(matchCandidate?.url).trim()
  if (!pattern) {
    return null
  }

  const mode: MatchMode =
    matchCandidate?.mode === 'regex' ? 'regex' : 'wildcard'
  const name =
    sanitizeString(candidate.name)
      .trim()
      .slice(0, AJAX_INTERCEPTOR_NAME_MAX_LENGTH) || '未命名规则'

  return {
    id: candidate.id.trim(),
    name,
    enabled: candidate.enabled !== false,
    match: {
      url: pattern,
      mode,
      methods: sanitizeMethods(matchCandidate?.methods),
    },
    requestOverride: sanitizeRequestOverride(candidate.requestOverride),
    responseMock: sanitizeResponseMock(candidate.responseMock),
    createdAt:
      typeof candidate.createdAt === 'number' ? candidate.createdAt : 0,
    updatedAt:
      typeof candidate.updatedAt === 'number' ? candidate.updatedAt : 0,
  }
}

export function sanitizeInterceptionRules(
  rawValue: unknown,
): InterceptionRule[] {
  if (!Array.isArray(rawValue)) {
    return []
  }

  const rules: InterceptionRule[] = []
  const seenIds = new Set<string>()

  for (const item of rawValue) {
    const rule = sanitizeInterceptionRule(item)
    if (!rule || seenIds.has(rule.id)) {
      continue
    }

    seenIds.add(rule.id)
    rules.push(rule)
  }

  return rules
}

export async function getInterceptionRules(): Promise<InterceptionRule[]> {
  const result = await chrome.storage.local.get(
    AJAX_INTERCEPTOR_RULES_STORAGE_KEY,
  )
  return sanitizeInterceptionRules(result[AJAX_INTERCEPTOR_RULES_STORAGE_KEY])
}

export async function writeInterceptionRules(
  rules: readonly InterceptionRule[],
): Promise<void> {
  await chrome.storage.local.set({
    [AJAX_INTERCEPTOR_RULES_STORAGE_KEY]: rules,
  })
}

function generateRuleId(): string {
  const cryptoApi = globalThis.crypto
  if (cryptoApi?.randomUUID) {
    return cryptoApi.randomUUID()
  }

  return `rule-${Date.now().toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`
}

export type RuleDraft = Omit<InterceptionRule, 'id' | 'createdAt' | 'updatedAt'>

export function createRule(
  draft: RuleDraft,
  now = Date.now(),
): InterceptionRule {
  const sanitized = sanitizeInterceptionRule({
    ...draft,
    id: generateRuleId(),
    createdAt: now,
    updatedAt: now,
  })

  if (!sanitized) {
    throw new Error('规则内容不完整，无法保存')
  }

  return sanitized
}

export function updateRule(
  existing: InterceptionRule,
  draft: RuleDraft,
  now = Date.now(),
): InterceptionRule {
  const sanitized = sanitizeInterceptionRule({
    ...draft,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: now,
  })

  if (!sanitized) {
    throw new Error('规则内容不完整，无法保存')
  }

  return sanitized
}

export type ImportRulesResult = {
  rules: InterceptionRule[]
  importedCount: number
  skippedCount: number
}

function extractImportCandidates(rawValue: unknown): unknown[] {
  if (Array.isArray(rawValue)) {
    return rawValue
  }

  if (rawValue && typeof rawValue === 'object') {
    const rules = (rawValue as { rules?: unknown }).rules
    if (Array.isArray(rules)) {
      return rules
    }
  }

  throw new Error('导入文件缺少规则列表')
}

/**
 * 导入合并：为每条导入规则重新生成 id，永不覆盖现有规则。
 */
export function mergeImportedRules(
  rawValue: unknown,
  existing: readonly InterceptionRule[],
  now = Date.now(),
): ImportRulesResult {
  const candidates = extractImportCandidates(rawValue)
  const rules = [...existing]
  let importedCount = 0

  for (const candidate of candidates) {
    const sanitized = sanitizeInterceptionRule({
      ...(candidate && typeof candidate === 'object' ? candidate : {}),
      id: generateRuleId(),
      createdAt: now,
      updatedAt: now,
    })

    if (!sanitized) {
      continue
    }

    rules.push(sanitized)
    importedCount += 1
  }

  return {
    rules,
    importedCount,
    skippedCount: candidates.length - importedCount,
  }
}

export function parseRulesImportText(text: string): unknown {
  try {
    return JSON.parse(text) as unknown
  } catch {
    throw new Error('导入文件不是有效的 JSON')
  }
}

export function buildExportPayload(
  rules: readonly InterceptionRule[],
  now = Date.now(),
): AjaxInterceptorExportPayload {
  return {
    schemaVersion: AJAX_INTERCEPTOR_EXPORT_SCHEMA_VERSION,
    exportedAt: now,
    rules: [...rules],
  }
}

export function serializeExportPayload(
  payload: AjaxInterceptorExportPayload,
): string {
  return JSON.stringify(payload, null, 2)
}
