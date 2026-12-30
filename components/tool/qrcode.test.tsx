import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  copyQrImage,
  decodeQrImage,
  downloadQrFile,
  type RenderedQrCode,
  renderQrCode,
} from '@/lib/qrcode/browser'
import { QrCodeTool } from './qrcode'

vi.mock('@/lib/qrcode/browser', () => ({
  renderQrCode: vi.fn(),
  copyQrImage: vi.fn(),
  downloadQrFile: vi.fn(),
  decodeQrImage: vi.fn(),
}))

function artifact(label = 'test'): RenderedQrCode {
  return {
    png: new Blob([label], { type: 'image/png' }),
    svg: '<svg/>',
    preview: `data:image/png;base64,${label}`,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

beforeEach(() => {
  vi.mocked(renderQrCode).mockReset().mockResolvedValue(artifact())
  vi.mocked(copyQrImage).mockReset().mockResolvedValue(undefined)
  vi.mocked(decodeQrImage).mockReset().mockResolvedValue('https://example.com/')
})

describe('QR code tool', () => {
  it('preserves raw content, exports the preview and retains both tab states', async () => {
    render(<QrCodeTool />)
    const raw = ' 中文\n https://example.com/ '
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: raw },
    })
    await screen.findByAltText('生成的二维码')
    expect(renderQrCode).toHaveBeenLastCalledWith(raw, {
      size: 512,
      foreground: '#000000',
      background: '#ffffff',
    })
    fireEvent.click(screen.getByRole('button', { name: '下载 PNG' }))
    expect(downloadQrFile).toHaveBeenCalledWith(expect.any(Blob), 'qrcode.png')
    fireEvent.click(screen.getByRole('button', { name: '复制图片' }))
    await screen.findByText('二维码图片已复制')

    await userEvent.click(screen.getByRole('tab', { name: '解析' }))
    const image = new File(['png'], 'code.png', { type: 'image/png' })
    fireEvent.change(screen.getByLabelText('二维码图片'), {
      target: { files: [image] },
    })
    await waitFor(() =>
      expect(screen.getByLabelText('二维码原文')).toHaveValue(
        'https://example.com/',
      ),
    )
    expect(screen.getByRole('link', { name: '打开链接' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    )
    await userEvent.click(screen.getByRole('tab', { name: '生成' }))
    expect(screen.getByLabelText('文字或网址')).toHaveValue(raw)
    await userEvent.click(screen.getByRole('tab', { name: '解析' }))
    expect(screen.getByLabelText('二维码原文')).toHaveValue(
      'https://example.com/',
    )
    expect(chrome.storage.local.set).not.toHaveBeenCalled()
    expect(chrome.storage.sync.set).not.toHaveBeenCalled()
  })

  it('never exports an old preview while the input has changed', async () => {
    const first = deferred<RenderedQrCode>()
    const second = deferred<RenderedQrCode>()
    vi.mocked(renderQrCode)
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)
    render(<QrCodeTool />)
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: 'first' },
    })
    await waitFor(() => expect(renderQrCode).toHaveBeenCalledTimes(1))
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: 'second' },
    })
    expect(screen.getByRole('button', { name: '下载 PNG' })).toBeDisabled()
    await waitFor(() => expect(renderQrCode).toHaveBeenCalledTimes(2))
    second.resolve(artifact('second'))
    await waitFor(() =>
      expect(screen.getByAltText('生成的二维码')).toHaveAttribute(
        'src',
        'data:image/png;base64,second',
      ),
    )
    first.resolve(artifact('first'))
    await waitFor(() =>
      expect(screen.getByAltText('生成的二维码')).toHaveAttribute(
        'src',
        'data:image/png;base64,second',
      ),
    )
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: 'third' },
    })
    expect(screen.getByRole('button', { name: '下载 SVG' })).toBeDisabled()
  })

  it('reports image copy failure and keeps downloading available', async () => {
    vi.mocked(copyQrImage).mockRejectedValue(
      new Error('复制图片失败，请重试或下载 PNG'),
    )
    render(<QrCodeTool />)
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: 'test' },
    })
    await screen.findByAltText('生成的二维码')
    fireEvent.click(screen.getByRole('button', { name: '复制图片' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('复制图片失败')
    expect(screen.getByRole('button', { name: '下载 PNG' })).toBeEnabled()
  })

  it('cancels superseded reads and clears old results on errors', async () => {
    const first = deferred<string>()
    const second = deferred<string>()
    vi.mocked(decodeQrImage)
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise)
    render(<QrCodeTool />)
    await userEvent.click(screen.getByRole('tab', { name: '解析' }))
    const input = screen.getByLabelText('二维码图片')
    fireEvent.change(input, { target: { files: [new File(['1'], 'one.png')] } })
    await waitFor(() => expect(decodeQrImage).toHaveBeenCalledTimes(1))
    fireEvent.change(input, { target: { files: [new File(['2'], 'two.png')] } })
    await waitFor(() => expect(decodeQrImage).toHaveBeenCalledTimes(2))
    expect(vi.mocked(decodeQrImage).mock.calls[0][1].aborted).toBe(true)
    second.resolve('new result')
    await waitFor(() =>
      expect(screen.getByLabelText('二维码原文')).toHaveValue('new result'),
    )
    first.resolve('stale result')
    expect(
      screen.queryByRole('link', { name: '打开链接' }),
    ).not.toBeInTheDocument()
    vi.mocked(decodeQrImage).mockRejectedValue(new Error('未识别到二维码'))
    fireEvent.change(input, {
      target: { files: [new File(['3'], 'three.png')] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('未识别到二维码')
    expect(screen.getByLabelText('二维码原文')).toHaveValue('')
  })

  it('accepts dropped and pasted files only while parsing, and rejects batches', async () => {
    render(<QrCodeTool />)
    const file = new File(['png'], 'code.png', { type: 'image/png' })
    const paste = () => {
      const event = new Event('paste', { bubbles: true, cancelable: true })
      Object.defineProperty(event, 'clipboardData', {
        value: { files: [file] },
      })
      fireEvent(document, event)
    }
    paste()
    expect(decodeQrImage).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('tab', { name: '解析' }))
    paste()
    await waitFor(() => expect(decodeQrImage).toHaveBeenCalledTimes(1))
    fireEvent.drop(screen.getByRole('region', { name: '二维码图片输入' }), {
      dataTransfer: { files: [file, file] },
    })
    expect(await screen.findByRole('alert')).toHaveTextContent('一次请选择一张')
    fireEvent.drop(screen.getByRole('region', { name: '二维码图片输入' }), {
      dataTransfer: { files: [new File(['new'], 'new.png')] },
    })
    await waitFor(() => expect(decodeQrImage).toHaveBeenCalledTimes(2))
  })

  it('stores complete appearance preferences locally and discards content on remount', async () => {
    const view = render(<QrCodeTool />)
    await waitFor(() => expect(screen.getByLabelText('前景色')).toBeEnabled())
    fireEvent.change(screen.getByLabelText('文字或网址'), {
      target: { value: 'do not persist' },
    })
    fireEvent.change(screen.getByLabelText('前景色'), {
      target: { value: '#123456' },
    })
    await waitFor(() =>
      expect(chrome.storage.local.set).toHaveBeenCalledWith({
        'qrcode-appearance-v1': {
          size: 512,
          foreground: '#123456',
          background: '#ffffff',
        },
      }),
    )
    expect(chrome.storage.sync.set).not.toHaveBeenCalled()
    view.unmount()
    render(<QrCodeTool />)
    expect(screen.getByLabelText('文字或网址')).toHaveValue('')
  })
})
