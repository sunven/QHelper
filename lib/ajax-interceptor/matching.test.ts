import { describe, expect, it } from 'vitest'
import { compileUrlPattern, findMatchingRule, matchMethod } from './matching'

describe('ajax-interceptor/matching', () => {
  it('treats wildcard patterns as full-string globs', () => {
    const pattern = compileUrlPattern('*/api/users*', 'wildcard')

    expect(pattern?.test('https://a.com/api/users/1?x=1')).toBe(true)
    expect(pattern?.test('https://a.com/api/users')).toBe(true)
    expect(pattern?.test('https://a.com/v2/api/users')).toBe(true)
    expect(pattern?.test('https://a.com/api/orders')).toBe(false)
  })

  it('matches the whole URL for wildcard patterns', () => {
    const pattern = compileUrlPattern('https://a.com/*', 'wildcard')

    expect(pattern?.test('https://a.com/users')).toBe(true)
    expect(pattern?.test('https://a.com/users?x=1')).toBe(true)
    expect(pattern?.test('https://a.com')).toBe(false)
    expect(pattern?.test('https://b.com/users')).toBe(false)
  })

  it('treats regex metacharacters literally in wildcard mode', () => {
    const pattern = compileUrlPattern('https://a.com/v1.0/*', 'wildcard')

    expect(pattern?.test('https://a.com/v1.0/users')).toBe(true)
    expect(pattern?.test('https://a.com/v1x0/users')).toBe(false)
  })

  it('supports regex mode and rejects invalid expressions', () => {
    const pattern = compileUrlPattern('/users/\\d+$', 'regex')

    expect(pattern?.test('https://a.com/users/42')).toBe(true)
    expect(pattern?.test('https://a.com/users/abc')).toBe(false)
    expect(compileUrlPattern('([', 'regex')).toBeNull()
    expect(compileUrlPattern('', 'wildcard')).toBeNull()
  })

  it('treats an empty methods list as any method', () => {
    expect(matchMethod([], 'post')).toBe(true)
    expect(matchMethod(['GET', 'POST'], 'post')).toBe(true)
    expect(matchMethod(['GET'], 'POST')).toBe(false)
  })

  it('finds the first matching rule in list order', () => {
    const rules = [
      {
        id: 'first',
        match: {
          url: '*/api/users*',
          mode: 'wildcard' as const,
          methods: [],
        },
      },
      {
        id: 'second',
        match: { url: '*/api/*', mode: 'wildcard' as const, methods: [] },
      },
    ]

    expect(
      findMatchingRule(rules, {
        url: 'https://a.com/api/users/1',
        method: 'GET',
      })?.id,
    ).toBe('first')
    expect(
      findMatchingRule(rules, {
        url: 'https://a.com/api/orders',
        method: 'GET',
      })?.id,
    ).toBe('second')
    expect(
      findMatchingRule(rules, { url: 'https://a.com/home', method: 'GET' }),
    ).toBeNull()
  })

  it('filters by HTTP method before matching the URL', () => {
    const rules = [
      {
        id: 'post-only',
        match: {
          url: '*/api/users*',
          mode: 'wildcard' as const,
          methods: ['POST' as const],
        },
      },
      {
        id: 'any',
        match: { url: '*/api/*', mode: 'wildcard' as const, methods: [] },
      },
    ]

    expect(
      findMatchingRule(rules, { url: 'https://a.com/api/users', method: 'GET' })
        ?.id,
    ).toBe('any')
    expect(
      findMatchingRule(rules, {
        url: 'https://a.com/api/users',
        method: 'POST',
      })?.id,
    ).toBe('post-only')
  })
})
