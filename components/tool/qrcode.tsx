import { Tabs } from 'radix-ui'
import { useState } from 'react'
import { QrCodeGenerator } from './qrcode-generator'
import { QrCodeReader } from './qrcode-reader'

export function QrCodeTool() {
  const [mode, setMode] = useState('generate')
  return (
    <div className="mx-auto max-w-[1200px] space-y-3">
      <p className="text-xs text-muted-foreground">
        在本地生成和解析二维码，支持离线使用，内容不上传、不保存历史。
      </p>
      <Tabs.Root value={mode} onValueChange={setMode}>
        <Tabs.List
          aria-label="二维码功能"
          className="inline-flex gap-1 border border-border bg-muted/50 p-1"
        >
          <Tabs.Trigger
            value="generate"
            className="px-5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-background data-[state=active]:font-medium"
          >
            生成
          </Tabs.Trigger>
          <Tabs.Trigger
            value="decode"
            className="px-5 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=active]:bg-background data-[state=active]:font-medium"
          >
            解析
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content
          value="generate"
          forceMount
          hidden={mode !== 'generate'}
          className="mt-3 outline-none"
        >
          <QrCodeGenerator />
        </Tabs.Content>
        <Tabs.Content
          value="decode"
          forceMount
          hidden={mode !== 'decode'}
          className="mt-3 outline-none"
        >
          <QrCodeReader active={mode === 'decode'} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}
