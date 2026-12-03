import type { HttpMethod, MatchMode } from '@/types/ajax-interceptor'

const patternCache = new Map<string, RegExp | null>()
const PATTERN_CACHE_LIMIT = 200

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * 通配符模式按整串匹配，`*` 匹配任意字符；正则模式原样编译。
 * 编译失败返回 null（该规则永不命中）。
 */
export function compileUrlPattern(
  pattern: string,
  mode: MatchMode,
): RegExp | null {
  const trimmed = pattern.trim()
  if (!trimmed) {
    return null
  }

  const cacheKey = `${mode}:${trimmed}`
  const cached = patternCache.get(cacheKey)
  if (cached !== undefined) {
    return cached
  }

  let compiled: RegExp | null
  if (mode === 'regex') {
    try {
      compiled = new RegExp(trimmed)
    } catch {
      compiled = null
    }
  } else {
    const source = trimmed.split('*').map(escapeRegExp).join('.*')
    try {
      compiled = new RegExp(`^${source}$`)
    } catch {
      compiled = null
    }
  }

  if (patternCache.size >= PATTERN_CACHE_LIMIT) {
    patternCache.clear()
  }
  patternCache.set(cacheKey, compiled)

  return compiled
}

export function matchMethod(
  methods: readonly HttpMethod[],
  method: string,
): boolean {
  if (methods.length === 0) {
    return true
  }

  return methods.includes(method.trim().toUpperCase() as HttpMethod)
}

type MatchableRule = {
  match: {
    url: string
    mode: MatchMode
    methods: HttpMethod[]
  }
}

export function findMatchingRule<T extends MatchableRule>(
  rules: readonly T[],
  request: { url: string; method: string },
): T | null {
  for (const rule of rules) {
    if (!matchMethod(rule.match.methods, request.method)) {
      continue
    }

    const urlRegex = compileUrlPattern(rule.match.url, rule.match.mode)
    if (!urlRegex?.test(request.url)) {
      continue
    }

    return rule
  }

  return null
}
