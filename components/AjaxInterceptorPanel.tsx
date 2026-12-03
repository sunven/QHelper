import {
  GearSixIcon,
  PauseIcon,
  PlayIcon,
  PlugsIcon,
  SpinnerGapIcon,
} from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { SwitchButton } from '@/components/ajax-interceptor/SwitchButton'
import { Button } from '@/components/ui/button'
import { sendAjaxInterceptorMessage } from '@/lib/ajax-interceptor/client'
import { create, getCurrent } from '@/lib/chrome/tabs'
import { getSiteOrigin } from '@/lib/site-data/target'
import { getToolsSpaPath } from '@/lib/tool-catalog'
import { getErrorMessage } from '@/lib/utils'
import type { AjaxInterceptorState } from '@/types/ajax-interceptor'

const AJAX_INTERCEPTOR_TOOL_PATH = getToolsSpaPath('ajax-interceptor')

export function AjaxInterceptorPanel() {
  const [origin, setOrigin] = useState<string | null>(null)
  const [state, setState] = useState<AjaxInterceptorState | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const [tab, nextState] = await Promise.all([
        getCurrent(),
        sendAjaxInterceptorMessage<AjaxInterceptorState>({
          type: 'AJAX_INTERCEPTOR_GET_STATE',
        }),
      ])
      setOrigin(getSiteOrigin(tab?.url))
      setState(nextState)
    } catch (loadError) {
      setError(getErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const runAction = async (
    action: () => Promise<AjaxInterceptorState>,
  ): Promise<void> => {
    setBusy(true)
    setError('')

    try {
      setState(await action())
    } catch (actionError) {
      setError(getErrorMessage(actionError))
    } finally {
      setBusy(false)
    }
  }

  const setSiteEnabled = (enabled: boolean) => {
    if (!origin) {
      return
    }

    void runAction(() =>
      sendAjaxInterceptorMessage<AjaxInterceptorState>({
        type: 'AJAX_INTERCEPTOR_SET_SITE_ENABLED',
        origin,
        enabled,
      }),
    )
  }

  const toggleMaster = () => {
    if (!state) {
      return
    }

    const nextEnabled = !state.enabled
    void runAction(async () => {
      let nextState = await sendAjaxInterceptorMessage<AjaxInterceptorState>({
        type: 'AJAX_INTERCEPTOR_SET_ENABLED',
        enabled: nextEnabled,
      })

      // 打开总开关时只启用当前站点：规则不会进入其他站点。
      if (nextEnabled && origin) {
        nextState = await sendAjaxInterceptorMessage<AjaxInterceptorState>({
          type: 'AJAX_INTERCEPTOR_SET_SITE_ENABLED',
          origin,
          enabled: true,
        })
      }

      return nextState
    })
  }

  const openManager = () => {
    void create(AJAX_INTERCEPTOR_TOOL_PATH).catch((openError) => {
      setError(getErrorMessage(openError))
    })
  }

  const supported = Boolean(origin)
  const enabled = state?.enabled ?? false
  const siteEnabled = Boolean(origin && state?.enabledSites.includes(origin))

  const statusLabel = loading
    ? '读取中…'
    : !supported
      ? '此页面不支持'
      : !enabled
        ? '已全局关闭'
        : siteEnabled
          ? '本站已启用'
          : '本站未启用'

  return (
    <section
      data-testid="ajax-interceptor-panel"
      className="flex flex-col gap-1 rounded-lg border border-border bg-card px-3 py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <PlugsIcon
            aria-hidden
            weight="duotone"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <h2 className="shrink-0 text-sm font-medium">接口拦截</h2>
          <span
            className={
              enabled && siteEnabled && supported
                ? 'truncate text-xs text-primary'
                : 'truncate text-xs text-muted-foreground'
            }
          >
            {statusLabel}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <SwitchButton
            checked={enabled}
            onChange={toggleMaster}
            label="接口拦截总开关"
            disabled={loading || busy}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="打开接口拦截管理"
            title="管理拦截规则"
            onClick={openManager}
            className="rounded-sm"
          >
            <GearSixIcon aria-hidden weight="duotone" />
          </Button>
        </div>
      </div>

      {!loading && !supported && (
        <span className="text-xs text-muted-foreground">
          仅支持 http(s) 网页；本地页面和浏览器内部页面无法拦截。
        </span>
      )}

      {!loading && supported && !enabled && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            接口拦截已全局关闭，规则不会生效。
          </span>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={openManager}
          >
            打开管理页
          </Button>
        </div>
      )}

      {!loading && supported && enabled && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {siteEnabled
              ? '本站已启用；页面脚本可以读取规则，请避免使用长期有效的凭证。'
              : '只为启用的站点注入规则。启用后该站点的页面脚本可读取规则。'}
          </span>
          <div className="flex items-center gap-1">
            {siteEnabled ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() => setSiteEnabled(false)}
                data-testid="ajax-interceptor-disable-site"
              >
                {busy ? (
                  <SpinnerGapIcon className="animate-spin" aria-hidden />
                ) : (
                  <PauseIcon aria-hidden weight="duotone" />
                )}
                停用本站
              </Button>
            ) : (
              <Button
                type="button"
                size="xs"
                disabled={busy}
                onClick={() => setSiteEnabled(true)}
                data-testid="ajax-interceptor-enable-site"
              >
                {busy ? (
                  <SpinnerGapIcon className="animate-spin" aria-hidden />
                ) : (
                  <PlayIcon aria-hidden weight="duotone" />
                )}
                启用本站
              </Button>
            )}
          </div>
        </div>
      )}

      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  )
}
