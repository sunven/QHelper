import { useEffect, useState } from 'react'
import { HeaderOperationsEditor } from '@/components/ajax-interceptor/HeaderOperationsEditor'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { compileUrlPattern } from '@/lib/ajax-interceptor/matching'
import type { RuleDraft } from '@/lib/ajax-interceptor/rules'
import {
  AJAX_INTERCEPTOR_DEFAULT_STATUS,
  AJAX_INTERCEPTOR_HTTP_METHODS,
  AJAX_INTERCEPTOR_STATUS_MAX,
  AJAX_INTERCEPTOR_STATUS_MIN,
  type HeaderOperation,
  type HttpMethod,
  type InterceptionRule,
  type MatchMode,
  type ResponseMode,
} from '@/types/ajax-interceptor'

type RuleFormState = {
  name: string
  enabled: boolean
  pattern: string
  matchMode: MatchMode
  methods: HttpMethod[]
  requestEnabled: boolean
  requestUrl: string
  requestHeaders: HeaderOperation[]
  requestBodyEnabled: boolean
  requestBody: string
  responseEnabled: boolean
  responseMode: ResponseMode
  responseStatus: string
  responseHeaders: HeaderOperation[]
  responseBody: string
}

const EMPTY_FORM: RuleFormState = {
  name: '',
  enabled: true,
  pattern: '',
  matchMode: 'wildcard',
  methods: [],
  requestEnabled: false,
  requestUrl: '',
  requestHeaders: [],
  requestBodyEnabled: false,
  requestBody: '',
  responseEnabled: true,
  responseMode: 'direct',
  responseStatus: String(AJAX_INTERCEPTOR_DEFAULT_STATUS),
  responseHeaders: [],
  responseBody: '',
}

function fromRule(rule: InterceptionRule): RuleFormState {
  return {
    name: rule.name,
    enabled: rule.enabled,
    pattern: rule.match.url,
    matchMode: rule.match.mode,
    methods: [...rule.match.methods],
    requestEnabled: rule.requestOverride.enabled,
    requestUrl: rule.requestOverride.url,
    requestHeaders: rule.requestOverride.headers.map((header) => ({
      ...header,
    })),
    requestBodyEnabled: rule.requestOverride.body !== null,
    requestBody: rule.requestOverride.body ?? '',
    responseEnabled: rule.responseMock.enabled,
    responseMode: rule.responseMock.mode,
    responseStatus: String(rule.responseMock.status),
    responseHeaders: rule.responseMock.headers.map((header) => ({
      ...header,
    })),
    responseBody: rule.responseMock.body,
  }
}

function toDraft(form: RuleFormState): RuleDraft {
  return {
    name: form.name.trim(),
    enabled: form.enabled,
    match: {
      url: form.pattern.trim(),
      mode: form.matchMode,
      methods: form.methods,
    },
    requestOverride: {
      enabled: form.requestEnabled,
      url: form.requestUrl.trim(),
      headers: form.requestHeaders,
      body: form.requestBodyEnabled ? form.requestBody : null,
    },
    responseMock: {
      enabled: form.responseEnabled,
      mode: form.responseMode,
      status: Number(form.responseStatus),
      headers: form.responseHeaders,
      body: form.responseBody,
    },
  }
}

type RuleEditorSheetProps = {
  open: boolean
  rule: InterceptionRule | null
  busy: boolean
  onClose: () => void
  onSave: (draft: RuleDraft) => void
}

export function RuleEditorSheet({
  open,
  rule,
  busy,
  onClose,
  onSave,
}: RuleEditorSheetProps) {
  const [form, setForm] = useState<RuleFormState>(EMPTY_FORM)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) {
      return
    }

    setForm(rule ? fromRule(rule) : EMPTY_FORM)
    setError('')
  }, [open, rule])

  const update = <Key extends keyof RuleFormState>(
    key: Key,
    value: RuleFormState[Key],
  ) => {
    setForm((current) => ({ ...current, [key]: value }))
    setError('')
  }

  const directMode = form.responseEnabled && form.responseMode === 'direct'
  const requestDisabled = busy || directMode

  const handleSubmit = () => {
    const pattern = form.pattern.trim()
    if (!pattern) {
      setError('请填写 URL 匹配模式')
      return
    }

    if (!compileUrlPattern(pattern, form.matchMode)) {
      setError(
        form.matchMode === 'regex'
          ? '正则表达式无效，请检查语法'
          : '通配符模式无效',
      )
      return
    }

    if (form.responseEnabled) {
      const status = Number(form.responseStatus)
      if (
        !Number.isInteger(status) ||
        status < AJAX_INTERCEPTOR_STATUS_MIN ||
        status > AJAX_INTERCEPTOR_STATUS_MAX
      ) {
        setError(
          `状态码需为 ${AJAX_INTERCEPTOR_STATUS_MIN}–${AJAX_INTERCEPTOR_STATUS_MAX} 的整数`,
        )
        return
      }
    }

    if (!form.requestEnabled && !form.responseEnabled) {
      setError('请至少启用请求改写或响应 Mock')
      return
    }

    onSave(toDraft(form))
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next && !busy) {
          onClose()
        }
      }}
    >
      <SheetContent
        side="right"
        className="w-full sm:max-w-lg"
        data-testid="ajax-interceptor-rule-editor"
      >
        <SheetHeader>
          <SheetTitle>{rule ? '编辑拦截规则' : '新建拦截规则'}</SheetTitle>
          <SheetDescription>
            规则命中后执行请求改写与/或响应
            Mock；多条命中时按列表顺序第一条生效。
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 pb-2">
          <section className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor="ajax-interceptor-rule-name">规则名称</Label>
              <Input
                id="ajax-interceptor-rule-name"
                value={form.name}
                onChange={(event) => update('name', event.target.value)}
                placeholder="未命名规则"
                autoComplete="off"
              />
            </div>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox
                checked={form.enabled}
                onCheckedChange={(checked) =>
                  update('enabled', checked === true)
                }
              />
              启用该规则
            </label>
          </section>

          <section className="flex flex-col gap-2 border-t border-border pt-3">
            <h3 className="text-xs font-medium">匹配</h3>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ajax-interceptor-rule-pattern">
                URL 匹配模式
              </Label>
              <Input
                id="ajax-interceptor-rule-pattern"
                value={form.pattern}
                onChange={(event) => update('pattern', event.target.value)}
                placeholder="*/api/users*"
                spellCheck={false}
                autoComplete="off"
                className="font-mono"
              />
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={form.matchMode}
                onValueChange={(next) => update('matchMode', next as MatchMode)}
                disabled={busy}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="URL 匹配方式"
                  className="w-28"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="wildcard">通配符</SelectItem>
                  <SelectItem value="regex">正则</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {form.matchMode === 'regex'
                  ? '正则按写法自行锚定边界'
                  : '通配符按整串匹配，* 匹配任意字符'}
              </p>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1.5">
              {AJAX_INTERCEPTOR_HTTP_METHODS.map((method) => (
                <label
                  key={method}
                  className="flex items-center gap-1.5 text-xs"
                >
                  <Checkbox
                    checked={form.methods.includes(method)}
                    onCheckedChange={(checked) =>
                      update(
                        'methods',
                        checked === true
                          ? [...form.methods, method]
                          : form.methods.filter((item) => item !== method),
                      )
                    }
                  />
                  <span className="font-mono">{method}</span>
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              不勾选任何方法表示匹配任意方法。
            </p>
          </section>

          <section className="flex flex-col gap-2 border-t border-border pt-3">
            <label className="flex items-center gap-2 text-xs font-medium">
              <Checkbox
                checked={form.requestEnabled}
                disabled={requestDisabled}
                onCheckedChange={(checked) =>
                  update('requestEnabled', checked === true)
                }
              />
              请求改写
            </label>
            {directMode && (
              <p className="text-xs text-muted-foreground">
                直返模式下请求不会发出，请求改写不生效。
              </p>
            )}
            {form.requestEnabled && !directMode && (
              <div className="flex flex-col gap-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="ajax-interceptor-request-url">
                    替换 URL（留空保持原地址）
                  </Label>
                  <Input
                    id="ajax-interceptor-request-url"
                    value={form.requestUrl}
                    onChange={(event) =>
                      update('requestUrl', event.target.value)
                    }
                    placeholder="https://api.example.com/v2/users"
                    spellCheck={false}
                    autoComplete="off"
                    className="font-mono"
                    disabled={busy}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label>请求头操作</Label>
                  <HeaderOperationsEditor
                    value={form.requestHeaders}
                    onChange={(value) => update('requestHeaders', value)}
                    disabled={busy}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <Checkbox
                    checked={form.requestBodyEnabled}
                    onCheckedChange={(checked) =>
                      update('requestBodyEnabled', checked === true)
                    }
                  />
                  改写请求体
                </label>
                {form.requestBodyEnabled && (
                  <Textarea
                    value={form.requestBody}
                    onChange={(event) =>
                      update('requestBody', event.target.value)
                    }
                    placeholder={'{"debug":true}'}
                    spellCheck={false}
                    className="min-h-20 font-mono"
                    disabled={busy}
                  />
                )}
              </div>
            )}
          </section>

          <section className="flex flex-col gap-2 border-t border-border pt-3">
            <label className="flex items-center gap-2 text-xs font-medium">
              <Checkbox
                checked={form.responseEnabled}
                onCheckedChange={(checked) =>
                  update('responseEnabled', checked === true)
                }
              />
              响应 Mock
            </label>
            {form.responseEnabled && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Select
                    value={form.responseMode}
                    onValueChange={(next) =>
                      update('responseMode', next as ResponseMode)
                    }
                    disabled={busy}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label="响应模式"
                      className="w-32"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="direct">直返</SelectItem>
                      <SelectItem value="passthrough">透传改写</SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {form.responseMode === 'direct'
                      ? '请求不发出，直接返回 Mock 响应'
                      : '请求照常发出，页面看到的响应被替换'}
                  </p>
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="ajax-interceptor-response-status">
                    状态码
                  </Label>
                  <Input
                    id="ajax-interceptor-response-status"
                    type="number"
                    min={AJAX_INTERCEPTOR_STATUS_MIN}
                    max={AJAX_INTERCEPTOR_STATUS_MAX}
                    value={form.responseStatus}
                    onChange={(event) =>
                      update('responseStatus', event.target.value)
                    }
                    className="w-24 font-mono"
                    disabled={busy}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label>响应头操作</Label>
                  <HeaderOperationsEditor
                    value={form.responseHeaders}
                    onChange={(value) => update('responseHeaders', value)}
                    disabled={busy}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor="ajax-interceptor-response-body">响应体</Label>
                  <Textarea
                    id="ajax-interceptor-response-body"
                    value={form.responseBody}
                    onChange={(event) =>
                      update('responseBody', event.target.value)
                    }
                    placeholder={'{"ok":true}'}
                    spellCheck={false}
                    className="min-h-24 font-mono"
                    disabled={busy}
                  />
                </div>
              </div>
            )}
          </section>

          {error && <p className="text-xs text-destructive">{error}</p>}
        </div>

        <SheetFooter className="flex-row justify-end border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={onClose}
            disabled={busy}
          >
            取消
          </Button>
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={busy}
            data-testid="ajax-interceptor-rule-save"
          >
            保存规则
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
