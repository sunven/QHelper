import {
  AJAX_INTERCEPTOR_RULES_STORAGE_KEY,
  type InterceptionRule,
} from '@/types/ajax-interceptor'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  buildExportPayload,
  createRule,
  getInterceptionRules,
  mergeImportedRules,
  parseRulesImportText,
  sanitizeInterceptionRule,
  sanitizeInterceptionRules,
  updateRule,
  writeInterceptionRules,
} from './rules'

const localGet = chrome.storage.local.get as unknown as ReturnType<typeof vi.fn>
const localSet = chrome.storage.local.set as unknown as ReturnType<typeof vi.fn>

function buildStoredRule(
  overrides: Partial<InterceptionRule> = {},
): InterceptionRule {
  return {
    id: 'rule-1',
    name: '用户列表',
    enabled: true,
    match: {
      url: '*/api/users*',
      mode: 'wildcard',
      methods: [],
    },
    requestOverride: {
      enabled: false,
      url: '',
      headers: [],
      body: null,
    },
    responseMock: {
      enabled: true,
      mode: 'direct',
      status: 200,
      headers: [],
      body: '{"ok":true}',
    },
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

describe('ajax-interceptor/rules', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    localGet.mockResolvedValue({})
    localSet.mockResolvedValue(undefined)
  })

  it('sanitizes stored rules and drops invalid entries and duplicates', () => {
    const rules = sanitizeInterceptionRules([
      buildStoredRule(),
      buildStoredRule(), // duplicate id
      { id: 'no-url', match: { mode: 'wildcard', methods: [] } },
      { id: '', name: 'empty id' },
      buildStoredRule({ id: 'rule-2' }),
    ])

    expect(rules.map((rule) => rule.id)).toEqual(['rule-1', 'rule-2'])
  })

  it('normalizes methods, status, mode and defaults', () => {
    const rule = sanitizeInterceptionRule({
      id: 'rule-1',
      name: '   ',
      match: {
        url: '  */api/*  ',
        methods: ['get', 'post', 'GET', 'nope'],
      },
      responseMock: {
        enabled: true,
        mode: 'weird',
        status: 99,
        body: 'mock',
      },
    })

    expect(rule).not.toBeNull()
    expect(rule?.name).toBe('未命名规则')
    expect(rule?.enabled).toBe(true)
    expect(rule?.match.url).toBe('*/api/*')
    expect(rule?.match.mode).toBe('wildcard')
    expect(rule?.match.methods).toEqual(['GET', 'POST'])
    expect(rule?.responseMock.mode).toBe('direct')
    expect(rule?.responseMock.status).toBe(200)
    expect(rule?.requestOverride.body).toBeNull()
  })

  it('clamps status codes to the supported range', () => {
    const high = sanitizeInterceptionRule(
      buildStoredRule({
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 999,
          headers: [],
          body: '',
        },
      }),
    )
    const low = sanitizeInterceptionRule(
      buildStoredRule({
        id: 'rule-low',
        responseMock: {
          enabled: true,
          mode: 'direct',
          status: 1,
          headers: [],
          body: '',
        },
      }),
    )

    expect(high?.responseMock.status).toBe(599)
    expect(low?.responseMock.status).toBe(200)
  })

  it('validates header operations', () => {
    const rule = sanitizeInterceptionRule(
      buildStoredRule({
        requestOverride: {
          enabled: true,
          url: '',
          headers: [
            { action: 'set', name: 'x-debug', value: '1' },
            { action: 'remove', name: 'authorization', value: 'ignored' },
            { action: 'set', name: '', value: 'no-name' },
            { action: 'set', name: 'bad header', value: 'space' },
          ],
          body: null,
        },
      }),
    )

    expect(rule?.requestOverride.headers).toEqual([
      { action: 'set', name: 'x-debug', value: '1' },
      { action: 'remove', name: 'authorization', value: '' },
    ])
  })

  it('creates and updates rules with stable ids', () => {
    const created = createRule({
      name: '新规则',
      enabled: true,
      match: { url: '*/api/*', mode: 'wildcard', methods: ['GET'] },
      requestOverride: {
        enabled: false,
        url: '',
        headers: [],
        body: null,
      },
      responseMock: {
        enabled: true,
        mode: 'direct',
        status: 201,
        headers: [],
        body: 'ok',
      },
    })

    expect(created.id).toBeTruthy()
    expect(created.createdAt).toBe(created.updatedAt)

    const updated = updateRule(created, {
      ...created,
      name: '改名',
    })

    expect(updated.id).toBe(created.id)
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.name).toBe('改名')
  })

  it('merges imported rules with regenerated ids and counts skips', () => {
    const existing = [buildStoredRule()]

    const payloadResult = mergeImportedRules(
      {
        schemaVersion: 1,
        rules: [buildStoredRule({ id: 'imported-1' })],
      },
      existing,
    )

    expect(payloadResult.rules).toHaveLength(2)
    expect(payloadResult.importedCount).toBe(1)
    expect(payloadResult.skippedCount).toBe(0)
    expect(payloadResult.rules[0]?.id).toBe('rule-1')
    expect(payloadResult.rules[1]?.id).not.toBe('imported-1')

    const bareArrayResult = mergeImportedRules(
      [buildStoredRule({ id: 'imported-2' }), { id: 'broken' }],
      existing,
    )

    expect(bareArrayResult.rules).toHaveLength(2)
    expect(bareArrayResult.importedCount).toBe(1)
    expect(bareArrayResult.skippedCount).toBe(1)
  })

  it('rejects import payloads without a rule list', () => {
    expect(() => mergeImportedRules({ foo: 1 }, [])).toThrow(
      '导入文件缺少规则列表',
    )
  })

  it('rejects invalid import JSON', () => {
    expect(() => parseRulesImportText('{oops')).toThrow(
      '导入文件不是有效的 JSON',
    )
    expect(parseRulesImportText('[1]')).toEqual([1])
  })

  it('reads and writes rules through the expected storage key', async () => {
    localGet.mockResolvedValue({
      [AJAX_INTERCEPTOR_RULES_STORAGE_KEY]: [buildStoredRule()],
    })

    await expect(getInterceptionRules()).resolves.toHaveLength(1)
    expect(localGet).toHaveBeenCalledWith(AJAX_INTERCEPTOR_RULES_STORAGE_KEY)

    const rules = [buildStoredRule()]
    await writeInterceptionRules(rules)

    expect(localSet).toHaveBeenCalledWith({
      [AJAX_INTERCEPTOR_RULES_STORAGE_KEY]: rules,
    })
  })

  it('builds export payloads with a schema version', () => {
    const payload = buildExportPayload([buildStoredRule()], 123)

    expect(payload.schemaVersion).toBe(1)
    expect(payload.exportedAt).toBe(123)
    expect(payload.rules).toHaveLength(1)
  })
})
