import { ExternalLink, ImageUp } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CopyButton } from '@/components/tool/CopyButton'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorMessage } from '@/components/ui/error-message'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { decodeQrImage } from '@/lib/qrcode/browser'
import { getQrHttpUrl } from '@/lib/qrcode/core'
import { QR_IMAGE_ACCEPT } from '@/lib/qrcode/limits'
import { getErrorMessage } from '@/lib/utils'

type Result = { file: File; text?: string; error?: string }

export function QrCodeReader({ active }: { active: boolean }) {
  const [file, setFile] = useState<File | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [selectionError, setSelectionError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const current = result?.file === file ? result : null
  const error = selectionError || current?.error
  const busy = !!file && !current
  const url = current?.text !== undefined ? getQrHttpUrl(current.text) : null

  const selectFiles = useCallback((files: File[]) => {
    if (files.length !== 1) {
      setFile(null)
      setResult(null)
      setSelectionError('一次请选择一张本地图片')
      return
    }
    setSelectionError('')
    setFile(files[0])
  }, [])

  useEffect(() => {
    if (!file) return
    let valid = true
    const controller = new AbortController()
    void decodeQrImage(file, controller.signal)
      .then((text) => {
        if (valid) setResult({ file, text })
      })
      .catch((cause: unknown) => {
        if (valid) setResult({ file, error: getErrorMessage(cause) })
      })
    return () => {
      valid = false
      controller.abort()
    }
  }, [file])

  useEffect(() => {
    if (!active) return
    function handlePaste(event: ClipboardEvent) {
      const files = Array.from(event.clipboardData?.files ?? [])
      if (!files.length) return
      event.preventDefault()
      selectFiles(files)
    }
    document.addEventListener('paste', handlePaste)
    return () => document.removeEventListener('paste', handlePaste)
  }, [active, selectFiles])

  return (
    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Card>
        <CardHeader className="border-b border-border/70">
          <CardTitle className="text-sm">选择二维码图片</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <section
            aria-label="二维码图片输入"
            className="space-y-5 border-2 border-dashed border-border bg-muted/20 px-4 py-10 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault()
              selectFiles(Array.from(event.dataTransfer.files))
            }}
          >
            <ImageUp
              className="mx-auto h-10 w-10 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <p className="text-sm">拖拽图片到这里，或粘贴剪贴板中的图片</p>
              <p className="text-xs text-muted-foreground">
                PNG、JPEG、静态 WebP · 最大 10 MiB / 2000 万像素
              </p>
            </div>
            <div className="space-y-2 text-left">
              <Label htmlFor="qr-image">二维码图片</Label>
              <Input
                ref={inputRef}
                id="qr-image"
                type="file"
                accept={QR_IMAGE_ACCEPT}
                onChange={(event) => {
                  const files = Array.from(event.target.files ?? [])
                  if (files.length) selectFiles(files)
                  event.target.value = ''
                }}
              />
            </div>
          </section>
          {file && (
            <p className="break-all text-xs text-muted-foreground">
              已选择：{file.name || '粘贴的图片'}
            </p>
          )}
          <Button
            variant="outline"
            disabled={!file && !selectionError}
            onClick={() => {
              setFile(null)
              setResult(null)
              setSelectionError('')
              if (inputRef.current) inputRef.current.value = ''
            }}
          >
            清除图片
          </Button>
          <p className="text-xs text-muted-foreground">
            单次处理一张图片、识别一个二维码。
          </p>
          {error && <ErrorMessage message={error} />}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="border-b border-border/70">
          <CardTitle className="text-sm">解析结果</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4" aria-busy={busy}>
          <p role="status" className="text-xs text-muted-foreground">
            {busy
              ? '正在解析图片…'
              : current?.text !== undefined
                ? '已还原二维码内容'
                : '选择图片后显示原始内容'}
          </p>
          <Label htmlFor="qr-decoded">二维码原文</Label>
          <Textarea
            id="qr-decoded"
            value={current?.text ?? ''}
            readOnly
            spellCheck={false}
            placeholder="解析后的完整文字或网址"
            className="min-h-64 resize-y font-mono text-sm"
          />
          {current?.text !== undefined && (
            <div className="flex flex-wrap items-start gap-2">
              <CopyButton
                key={current.text}
                content={current.text}
                label="复制原文"
                showFailureHint
              />
              {url && (
                <Button variant="outline" asChild>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-4 w-4" />
                    打开链接
                  </a>
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
