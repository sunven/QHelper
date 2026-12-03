import type { BridgeRulePayload } from '@/types/ajax-interceptor'
import { describe, expect, it } from 'vitest'
import {
  compileBridgeRules,
  findCompiledRule,
  getEffectiveRequestOverride,
} from './runtime-rules'

function buildPayload(
  overrides: Partial<BridgeRulePayload> & { id: string },
): BridgeRulePayload {
  return {
    name: overrides.id,
    match: { url: '*/api/*', mode: 'wildcard', methods: [] },
    requestOverride: {
      enabled: false,
      url: '',
      headers: [],
      body: null,
    },
    responseMock: {
      enabled: false,
      mode: 'direct',
      status: 200,
      headers: [],
      body: '',
    },
    ...overrides,
  }
}

describe('ajax-interceptor/runtime-rules', () => {
  it('skips rules without actions or with uncompilable patterns', () => {
    const rules = compileBridgeRules([
      buildPayload({ id: 'no-action' }),
      buildPayload({
        id: 'invalid-regex',
        match: { url: '([', mode: 'regex', methods: [] },
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 200,
          headers: [],
          body: 'ok',
        },
      }),
      buildPayload({
        id: 'direct',
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 200,
          headers: [],
          body: 'ok',
        },
      }),
    ])

    expect(rules.map((rule) => rule.id)).toEqual(['direct'])
  })

  it('finds the first matching compiled rule', () => {
    const rules = compileBridgeRules([
      buildPayload({
        id: 'users',
        match: { url: '*/api/users*', mode: 'wildcard', methods: [] },
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 200,
          headers: [],
          body: 'users',
        },
      }),
      buildPayload({
        id: 'api',
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 200,
          headers: [],
          body: 'api',
        },
      }),
    ])

    expect(
      findCompiledRule(rules, {
        url: 'https://a.com/api/users/1',
        method: 'GET',
      })?.id,
    ).toBe('users')
    expect(
      findCompiledRule(rules, {
        url: 'https://a.com/api/orders',
        method: 'GET',
      })?.id,
    ).toBe('api')
  })

  it('disables request overrides in direct response mode', () => {
    const [direct] = compileBridgeRules([
      buildPayload({
        id: 'direct',
        requestOverride: {
          enabled: true,
          url: 'https://b.com/api',
          headers: [],
          body: 'x',
        },
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 200,
          headers: [],
          body: 'ok',
        },
      }),
    ])

    if (!direct) {
      throw new Error('expected compiled rule')
    }

    expect(getEffectiveRequestOverride(direct)).toBeNull()
  })

  it('keeps request overrides for passthrough and request-only rules', () => {
    const [passthrough, requestOnly] = compileBridgeRules([
      buildPayload({
        id: 'passthrough',
        requestOverride: {
          enabled: true,
          url: 'https://b.com/api',
          headers: [],
          body: null,
        },
        responseMock: {
          enabled: true,
          mode: 'passthrough',
          status: 200,
          headers: [],
          body: '',
        },
      }),
      buildPayload({
        id: 'request-only',
        requestOverride: {
          enabled: true,
          url: '',
          headers: [{ action: 'set', name: 'x-debug', value: '1' }],
          body: null,
        },
      }),
    ])

    if (!passthrough || !requestOnly) {
      throw new Error('expected compiled rules')
    }

    expect(getEffectiveRequestOverride(passthrough)?.url).toBe(
      'https://b.com/api',
    )
    expect(getEffectiveRequestOverride(requestOnly)?.headers).toHaveLength(1)
  })
})
