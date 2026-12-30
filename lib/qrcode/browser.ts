import QRCode from 'qrcode'
import { prepareQrCode, type QrAppearance } from './core'
import { MAX_QR_IMAGE_BYTES, MAX_QR_IMAGE_PIXELS } from './limits'

export type RenderedQrCode = { png: Blob; svg: string; preview: string }

export async function renderQrCode(
  text: string,
  appearance: QrAppearance,
): Promise<RenderedQrCode> {
  const { options } = prepareQrCode(text, appearance)
  const canvas = document.createElement('canvas')
  try {
    await QRCode.toCanvas(canvas, text, options)
    const preview = canvas.toDataURL('image/png')
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) =>
          blob ? resolve(blob) : reject(new Error('生成二维码图片失败')),
        'image/png',
      )
    })
    const svg = await QRCode.toString(text, { ...options, type: 'svg' })
    return { png, svg, preview }
  } finally {
    canvas.width = 0
    canvas.height = 0
  }
}

export function downloadQrFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyQrImage(png: Blob): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前无法复制图片，请下载 PNG')
  }
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
  } catch {
    throw new Error('复制图片失败，请重试或下载 PNG')
  }
}

function checkAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException('已取消解析', 'AbortError')
}

export async function validateQrImageFile(file: File): Promise<void> {
  if (!file.size) throw new Error('图片为空或无法读取，请重新选择')
  if (file.size > MAX_QR_IMAGE_BYTES)
    throw new Error('图片超过 10 MiB，请压缩后重试')
  const header = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every(
    (byte, index) => header[index] === byte,
  )
  const jpeg = header[0] === 255 && header[1] === 216 && header[2] === 255
  const webp =
    String.fromCharCode(...header.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...header.slice(8, 12)) === 'WEBP'
  if (!png && !jpeg && !webp)
    throw new Error('仅支持 PNG、JPEG 和静态 WebP 图片')
  if (
    webp &&
    String.fromCharCode(...header.slice(12, 16)) === 'VP8X' &&
    header[20] & 2
  ) {
    throw new Error('暂不支持动态 WebP，请使用静态图片')
  }
}

function decodeInWorker(
  pixels: ImageData,
  signal: AbortSignal,
): Promise<string> {
  checkAborted(signal)
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./decode.worker.ts', import.meta.url), {
      type: 'module',
    })
    const finish = (error: Error | null, text = '') => {
      worker.terminate()
      window.clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      if (error) reject(error)
      else resolve(text)
    }
    const cancel = () => finish(new DOMException('已取消解析', 'AbortError'))
    const timer = window.setTimeout(
      () => finish(new Error('解析超时，请缩小图片后重试')),
      20_000,
    )
    signal.addEventListener('abort', cancel, { once: true })
    worker.onmessage = (
      event: MessageEvent<{ text?: string; error?: string }>,
    ) => {
      if (typeof event.data.text === 'string') finish(null, event.data.text)
      else finish(new Error(event.data.error || '二维码解析失败'))
    }
    worker.onerror = () => finish(new Error('二维码解析失败，请重新选择图片'))
    try {
      worker.postMessage(
        {
          buffer: pixels.data.buffer,
          width: pixels.width,
          height: pixels.height,
        },
        [pixels.data.buffer],
      )
    } catch {
      finish(new Error('图片无法处理，请重新选择'))
    }
  })
}

export async function decodeQrImage(
  file: File,
  signal: AbortSignal,
): Promise<string> {
  await validateQrImageFile(file)
  checkAborted(signal)
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('图片损坏或无法读取，请重新选择')
  }
  const canvas = document.createElement('canvas')
  let pixels: ImageData
  try {
    checkAborted(signal)
    const { width, height } = bitmap
    if (!width || !height || width * height > MAX_QR_IMAGE_PIXELS) {
      throw new Error('图片超过 2000 万像素，请缩小后重试')
    }
    canvas.width = width
    canvas.height = height
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('当前无法读取图片像素，请重试')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0)
    pixels = context.getImageData(0, 0, width, height)
  } finally {
    bitmap.close()
    canvas.width = 0
    canvas.height = 0
  }
  return decodeInWorker(pixels, signal)
}
