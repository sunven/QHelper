import type { InterceptionRule } from '@/types/ajax-interceptor'
import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AjaxInterceptorTool } from './ajax-interceptor'

const runtimeSendMessage = chrome.runtime.sendMessage as unknown as ReturnType<
  typeof vi.fn
>
const localGet = chrome.storage.local.get as unknown as ReturnType<typeof vi.fn>

const storedRule: InterceptionRule = {
  id: 'rule-1',
  name: '用户列表',
  enabled: true,
  match: {
    url: '*/api/users*',
    mode: 'wildcard',
    methods: ['GET'],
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
}

describe('AjaxInterceptorTool', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    runtimeSendMessage.mockResolvedValue({
      ok: true,
      data: { enabled: true, enabledSites: [] },
    })
    localGet.mockResolvedValue({})
  })

  it('renders the empty state and the master switch', async () => {
    render(<AjaxInterceptorTool />)

    expect(await screen.findByText('还没有拦截规则')).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: '接口拦截总开关' }),
    ).toHaveAttribute('aria-checked', 'true')
  })

  it('renders stored rules with their action summary', async () => {
    localGet.mockResolvedValue({
      'tool_ajax-interceptor_rules': [storedRule],
    })

    render(<AjaxInterceptorTool />)

    expect(await screen.findByText('用户列表')).toBeInTheDocument()
    expect(screen.getByText(/\*\/api\/users\*/)).toBeInTheDocument()
    expect(screen.getByText(/直返 Mock/)).toBeInTheDocument()
  })

  it('shows the global-off notice when the master switch is off', async () => {
    runtimeSendMessage.mockResolvedValue({
      ok: true,
      data: { enabled: false, enabledSites: [] },
    })

    render(<AjaxInterceptorTool />)

    expect(
      await screen.findByText('接口拦截已全局关闭，规则不会在任何页面生效。'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('switch', { name: '接口拦截总开关' }),
    ).toHaveAttribute('aria-checked', 'false')
  })
})
