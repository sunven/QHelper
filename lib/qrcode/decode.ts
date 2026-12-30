import jsQR, { type QRCode } from 'jsqr'
import { MAX_QR_IMAGE_PIXELS } from './limits'

export function readQrText(code: Pick<QRCode, 'chunks'>): string {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
  let text = ''
  try {
    for (const chunk of code.chunks) {
      if ('assignmentNumber' in chunk) {
        if (chunk.assignmentNumber !== 26) throw new Error('unsupported ECI')
      } else if (chunk.type === 'byte' && 'bytes' in chunk) {
        text += decoder.decode(Uint8Array.from(chunk.bytes))
      } else if ('text' in chunk) {
        text += chunk.text
      } else {
        throw new Error('unsupported content')
      }
    }
  } catch {
    throw new Error('已识别二维码，但无法完整还原文字，暂不支持此内容编码')
  }
  return text
}

export function decodeQrPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width * height > MAX_QR_IMAGE_PIXELS ||
    data.length !== width * height * 4
  ) {
    throw new Error('图片尺寸无效或超过 2000 万像素，请缩小后重试')
  }
  const code = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' })
  if (!code) throw new Error('未识别到二维码，请使用清晰、完整的二维码图片')
  return readQrText(code)
}
