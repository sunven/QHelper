import {
  ArrowDown,
  ArrowUp,
  Download,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { RuleEditorSheet } from '@/components/ajax-interceptor/RuleEditorSheet'
import { SwitchButton } from '@/components/ajax-interceptor/SwitchButton'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { sendAjaxInterceptorMessage } from '@/lib/ajax-interceptor/client'
import {
  buildExportPayload,
  createRule,
  getInterceptionRules,
  mergeImportedRules,
  parseRulesImportText,
  serializeExportPayload,
  updateRule,
  writeInterceptionRules,
  type RuleDraft,
} from '@/lib/ajax-interceptor/rules'
import { cn, getErrorMessage } from '@/lib/utils'
import {
  AJAX_INTERCEPTOR_EXPORT_SCHEMA_VERSION,
  type AjaxInterceptorState,
  type HttpMethod,
  type InterceptionRule,
  type MatchMode,
} from '@/types/ajax-interceptor'

const MATCH_MODE_LABELS: Record<MatchMode, string> = {
  wildcard: '通配符',
  regex: '正则',
}

function methodsLabel(methods: readonly HttpMethod[]): string {
  return methods.length === 0 ? '任意方法' : methods.join(' · ')
}

function actionLabel(rule: InterceptionRule): string {
  if (rule.responseMock.enabled) {
    return rule.responseMock.mode === 'direct' ? '直返 Mock' : '透传改写'
  }

  if (rule.requestOverride.enabled) {
    return '请求改写'
  }

  return '未配置动作'
}

function hasAction(rule: InterceptionRule): boolean {
  return rule.requestOverride.enabled || rule.responseMock.enabled
}

function downloadJson(fileName: string, content: string): void {
  const url = URL.createObjectURL(
    new Blob([content], { type: 'application/json' }),
  )
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  URL.revokeObjectURL(url)
}

export function AjaxInterceptorTool() {
  const [state, setState] = useState<AjaxInterceptorState | null>(null)
  const [rules, setRules] = useState<InterceptionRule[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editorOpen, setEditorOpen] = useState(false)
  const [editingRule, setEditingRule] = useState<InterceptionRule | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [nextState, nextRules] = await Promise.all([
        sendAjaxInterceptorMessage<AjaxInterceptorState>({
          type: 'AJAX_INTERCEPTOR_GET_STATE',
        }),
        getInterceptionRules(),
      ])
      setState(nextState)
      setRules(nextRules)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    const handleFocus = () => {
      void load()
    }
    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [load])

  const runAction = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    setNotice('')

    try {
      await action()
    } catch (actionError) {
      setError(getErrorMessage(actionError))
    } finally {
      setBusy(false)
    }
  }

  const persistRules = async (nextRules: InterceptionRule[]) => {
    await writeInterceptionRules(nextRules)
    setRules(nextRules)
  }

  const handleToggleMaster = () => {
    if (!state) {
      return
    }

    void runAction(async () => {
      const nextState = await sendAjaxInterceptorMessage<AjaxInterceptorState>({
        type: 'AJAX_INTERCEPTOR_SET_ENABLED',
        enabled: !state.enabled,
      })
      setState(nextState)
      setNotice(nextState.enabled ? '接口拦截已开启' : '接口拦截已关闭')
    })
  }

  const openCreate = () => {
    setEditingRule(null)
    setEditorOpen(true)
    setNotice('')
  }

  const openEdit = (rule: InterceptionRule) => {
    setEditingRule(rule)
    setEditorOpen(true)
    setNotice('')
  }

  const closeEditor = () => {
    setEditorOpen(false)
    setEditingRule(null)
  }

  const handleSave = (draft: RuleDraft) => {
    if (!rules) {
      return
    }

    void runAction(async () => {
      if (editingRule) {
        const updated = updateRule(editingRule, draft)
        await persistRules(
          rules.map((rule) => (rule.id === updated.id ? updated : rule)),
        )
        setNotice('规则已更新')
      } else {
        const created = createRule(draft)
        await persistRules([...rules, created])
        setNotice('规则已添加')
      }
      closeEditor()
    })
  }

  const handleToggleRule = (rule: InterceptionRule) => {
    if (!rules) {
      return
    }

    void runAction(async () => {
      await persistRules(
        rules.map((item) =>
          item.id === rule.id ? { ...item, enabled: !item.enabled } : item,
        ),
      )
    })
  }

  const handleMove = (index: number, offset: -1 | 1) => {
    if (!rules) {
      return
    }

    const targetIndex = index + offset
    if (targetIndex < 0 || targetIndex >= rules.length) {
      return
    }

    const nextRules = [...rules]
    const [moved] = nextRules.splice(index, 1)
    if (!moved) {
      return
    }
    nextRules.splice(targetIndex, 0, moved)

    void runAction(async () => {
      await persistRules(nextRules)
    })
  }

  const handleDelete = (rule: InterceptionRule) => {
    if (!rules) {
      return
    }

    if (!window.confirm(`删除规则「${rule.name}」后不可恢复。继续？`)) {
      return
    }

    void runAction(async () => {
      await persistRules(rules.filter((item) => item.id !== rule.id))
      setNotice('规则已删除')
    })
  }

  const handleExport = () => {
    if (!rules) {
      return
    }

    const payload = buildExportPayload(rules)
    downloadJson(
      `qhelper-ajax-interceptor-rules-v${AJAX_INTERCEPTOR_EXPORT_SCHEMA_VERSION}.json`,
      serializeExportPayload(payload),
    )
    setNotice(`已导出 ${rules.length} 条规则`)
  }

  const handleImportClick = () => {
    fileInputRef.current?.click()
  }

  const handleImportFile = (file: File) => {
    if (!rules) {
      return
    }

    void runAction(async () => {
      const text = await file.text()
      const raw = parseRulesImportText(text)
      const result = mergeImportedRules(raw, rules)
      await persistRules(result.rules)

      const skipNote =
        result.skippedCount > 0
          ? `，跳过 ${result.skippedCount} 条无效规则`
          : ''
      setNotice(`已导入 ${result.importedCount} 条规则${skipNote}`)
    })
  }

  if (loading && !rules) {
    return (
      <div className="mx-auto flex max-w-[1200px] items-center gap-2 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        正在读取拦截规则…
      </div>
    )
  }

  if (error && !rules) {
    return (
      <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-2 p-4">
        <p className="text-sm text-destructive">{error}</p>
        <Button type="button" variant="outline" onClick={() => void load()}>
          重试
        </Button>
      </div>
    )
  }

  const enabled = state?.enabled ?? false
  const ruleList = rules ?? []

  return (
    <div
      className="mx-auto flex max-w-[1200px] flex-col gap-2"
      data-testid="ajax-interceptor-tool"
    >
      <section className="flex flex-col gap-2 border border-border bg-card p-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-1.5 text-sm font-medium">
              接口拦截总开关
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              关闭后所有站点停止拦截，规则保留；开启后还需在弹窗或页面中为具体站点启用，规则才会注入该站点。
            </p>
          </div>
          <SwitchButton
            checked={enabled}
            onChange={handleToggleMaster}
            label="接口拦截总开关"
            disabled={busy}
          />
        </div>
        {!enabled && (
          <p className="border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-700 dark:text-amber-400">
            接口拦截已全局关闭，规则不会在任何页面生效。
          </p>
        )}
      </section>

      <section className="flex flex-col border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-medium">拦截规则</h2>
            <span className="text-xs text-muted-foreground">
              {ruleList.length} 条
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              data-testid="ajax-interceptor-import-input"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) {
                  handleImportFile(file)
                }
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={handleImportClick}
            >
              <Upload className="size-3.5" />
              导入
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy || ruleList.length === 0}
              onClick={handleExport}
            >
              <Download className="size-3.5" />
              导出
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={openCreate}
              data-testid="ajax-interceptor-new-rule"
            >
              <Plus className="size-3.5" />
              新建规则
            </Button>
          </div>
        </div>

        {(error || notice) && (
          <div className="px-3 py-2 text-xs">
            {error && <p className="text-destructive">{error}</p>}
            {notice && <p className="text-emerald-600">{notice}</p>}
          </div>
        )}

        {ruleList.length === 0 ? (
          <Empty className="border-0 py-8">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Plus />
              </EmptyMedia>
              <EmptyTitle>还没有拦截规则</EmptyTitle>
              <EmptyDescription>
                新建规则后，匹配的 XHR/fetch 请求会被改写或返回 Mock 响应。
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul>
            {ruleList.map((rule, index) => (
              <li
                key={rule.id}
                className="flex flex-col gap-2 border-b border-border p-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'shrink-0 px-1.5 py-0.5 text-[10px] font-medium',
                        rule.enabled
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      {rule.enabled ? '已启用' : '已停用'}
                    </span>
                    <span className="text-xs font-medium">{rule.name}</span>
                    {!hasAction(rule) && (
                      <span className="shrink-0 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
                        未配置动作
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="font-mono" title={rule.match.url}>
                      {rule.match.url}
                    </span>
                    <span>
                      {MATCH_MODE_LABELS[rule.match.mode]} ·{' '}
                      {methodsLabel(rule.match.methods)}
                    </span>
                    <span>
                      {actionLabel(rule)}
                      {rule.responseMock.enabled &&
                        ` · ${rule.responseMock.status}`}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="上移规则"
                    title="上移"
                    disabled={busy || index === 0}
                    onClick={() => handleMove(index, -1)}
                  >
                    <ArrowUp className="size-3" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    aria-label="下移规则"
                    title="下移"
                    disabled={busy || index === ruleList.length - 1}
                    onClick={() => handleMove(index, 1)}
                  >
                    <ArrowDown className="size-3" />
                  </Button>
                  <SwitchButton
                    checked={rule.enabled}
                    onChange={() => handleToggleRule(rule)}
                    label={rule.enabled ? '停用规则' : '启用规则'}
                    disabled={busy}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => openEdit(rule)}
                  >
                    <Pencil className="size-3.5" />
                    编辑
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={busy}
                    onClick={() => handleDelete(rule)}
                  >
                    <Trash2 className="size-3.5" />
                    删除
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <RuleEditorSheet
        open={editorOpen}
        rule={editingRule}
        busy={busy}
        onClose={closeEditor}
        onSave={handleSave}
      />
    </div>
  )
}
