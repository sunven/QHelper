import { Copy, Download, QrCode, RotateCcw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorMessage } from '@/components/ui/error-message'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToolSettingControl } from '@/hooks/useToolSettingControl'
import {
  copyQrImage,
  downloadQrFile,
  type RenderedQrCode,
  renderQrCode,
} from '@/lib/qrcode/browser'
import { DEFAULT_QR_APPEARANCE } from '@/lib/qrcode/core'
import { qrAppearanceSetting } from '@/lib/qrcode/settings'
import { getErrorMessage } from '@/lib/utils'

type Snapshot = RenderedQrCode & { key: string }
type Feedback = { key: string; message: string; failed?: boolean }

export function QrCodeGenerator() {
  const preferences = useToolSettingControl(qrAppearanceSetting)
  const [text, setText] = useState('')
  const [sizeInput, setSizeInput] = useState(String(DEFAULT_QR_APPEARANCE.size))
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [failure, setFailure] = useState<Feedback | null>(null)
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [copying, setCopying] = useState(false)
  const { foreground, background } = preferences.value
  const size = Number(sizeInput)
  const key = JSON.stringify([text, size, foreground, background])
  const current = snapshot?.key === key && text.length > 0 ? snapshot : null
  const error = failure?.key === key ? failure.message : null
  const notice = feedback?.key === key ? feedback : null

  useEffect(() => {
    setSizeInput(String(preferences.value.size))
  }, [preferences.value.size])

  useEffect(() => {
    if (!text || preferences.loading) return
    let active = true
    const timer = window.setTimeout(() => {
      void renderQrCode(text, { size, foreground, background })
        .then((rendered) => {
          if (active) {
            setSnapshot({ ...rendered, key })
            setFailure(null)
          }
        })
        .catch((cause: unknown) => {
          if (active) setFailure({ key, message: getErrorMessage(cause) })
        })
    }, 180)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [text, size, foreground, background, key, preferences.loading])

  async function handleCopy() {
    if (!current) return
    setCopying(true)
    try {
      await copyQrImage(current.png)
      setFeedback({ key, message: '二维码图片已复制' })
    } catch (cause) {
      setFeedback({ key, message: getErrorMessage(cause), failed: true })
    } finally {
      setCopying(false)
    }
  }

  function handleDownload(format: 'png' | 'svg') {
    if (!current) return
    try {
      downloadQrFile(
        format === 'png'
          ? current.png
          : new Blob([current.svg], { type: 'image/svg+xml' }),
        `qrcode.${format}`,
      )
    } catch {
      setFeedback({ key, message: '下载失败，请重试', failed: true })
    }
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader className="border-b border-border/70">
          <CardTitle className="text-sm">内容与外观</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="qr-content">文字或网址</Label>
            <Textarea
              id="qr-content"
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setFeedback(null)
              }}
              placeholder="输入文字或 https://example.com"
              spellCheck={false}
              className="min-h-48 resize-y font-mono text-sm"
            />
            <p className="text-xs text-muted-foreground">
              自动预览，保留空格与换行。
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label htmlFor="qr-size">尺寸（像素）</Label>
              <Input
                id="qr-size"
                type="number"
                min={128}
                max={2048}
                step={1}
                disabled={preferences.loading}
                value={sizeInput}
                onChange={(event) => setSizeInput(event.target.value)}
                onBlur={() => {
                  if (Number.isInteger(size) && size >= 128 && size <= 2048)
                    void preferences.change({ ...preferences.value, size })
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qr-foreground">前景色</Label>
              <Input
                id="qr-foreground"
                type="color"
                disabled={preferences.loading}
                value={foreground}
                onChange={(event) => {
                  void preferences.change({
                    ...preferences.value,
                    foreground: event.target.value,
                  })
                }}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="qr-background">背景色</Label>
              <Input
                id="qr-background"
                type="color"
                disabled={preferences.loading}
                value={background}
                onChange={(event) => {
                  void preferences.change({
                    ...preferences.value,
                    background: event.target.value,
                  })
                }}
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setText('')
                setSnapshot(null)
                setFailure(null)
                setFeedback(null)
              }}
              disabled={!text}
            >
              清空内容
            </Button>
            <Button
              variant="ghost"
              disabled={preferences.loading}
              onClick={() => {
                setSizeInput(String(DEFAULT_QR_APPEARANCE.size))
                void preferences.change(DEFAULT_QR_APPEARANCE)
              }}
            >
              <RotateCcw className="h-4 w-4" />
              恢复默认外观
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            仅记住本机的尺寸和颜色。刷新或关闭页面后，输入内容会清除。
          </p>
          {preferences.error && <ErrorMessage message={preferences.error} />}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="border-b border-border/70">
          <CardTitle className="text-sm">二维码预览</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            className="flex min-h-80 items-center justify-center border border-border/70 bg-muted/30 p-4"
            aria-live="polite"
            aria-busy={!!text && !current && !error}
          >
            {current ? (
              <img
                src={current.preview}
                alt="生成的二维码"
                width={size}
                height={size}
                className="h-auto max-h-96 w-auto max-w-full object-contain"
              />
            ) : (
              <div className="space-y-3 text-center text-sm text-muted-foreground">
                <QrCode className="mx-auto h-10 w-10" aria-hidden="true" />
                <p>
                  {error
                    ? '请调整内容或外观后重试'
                    : text
                      ? '正在生成二维码…'
                      : '输入文字或网址后显示二维码'}
                </p>
              </div>
            )}
          </div>
          {error && <ErrorMessage message={error} />}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!current} onClick={() => handleDownload('png')}>
              <Download className="h-4 w-4" />
              下载 PNG
            </Button>
            <Button
              variant="outline"
              disabled={!current}
              onClick={() => handleDownload('svg')}
            >
              下载 SVG
            </Button>
            <Button
              variant="outline"
              disabled={!current || copying}
              onClick={handleCopy}
            >
              <Copy className="h-4 w-4" />
              {copying ? '正在复制…' : '复制图片'}
            </Button>
          </div>
          {notice &&
            (notice.failed ? (
              <ErrorMessage message={notice.message} />
            ) : (
              <p role="status" className="text-xs text-muted-foreground">
                {notice.message}
              </p>
            ))}
        </CardContent>
      </Card>
    </div>
  )
}
