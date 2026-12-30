import QRCode, { type QRCodeRenderersOptions } from 'qrcode'

export type QrAppearance = {
  size: number
  foreground: string
  background: string
}

export const DEFAULT_QR_APPEARANCE: QrAppearance = {
  size: 512,
  foreground: '#000000',
  background: '#ffffff',
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i
export const QR_MARGIN = 4

export function normalizeQrAppearance(
  value: Partial<QrAppearance> | undefined,
): QrAppearance {
  return {
    size:
      Number.isInteger(value?.size) &&
      Number(value?.size) >= 128 &&
      Number(value?.size) <= 2048
        ? Number(value?.size)
        : DEFAULT_QR_APPEARANCE.size,
    foreground:
      typeof value?.foreground === 'string' && HEX_COLOR.test(value.foreground)
        ? value.foreground
        : DEFAULT_QR_APPEARANCE.foreground,
    background:
      typeof value?.background === 'string' && HEX_COLOR.test(value.background)
        ? value.background
        : DEFAULT_QR_APPEARANCE.background,
  }
}

function luminance(color: string): number {
  const channels = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(color.slice(offset, offset + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  })
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
}

export function prepareQrCode(text: string, appearance: QrAppearance) {
  if (!text.length) throw new Error('请输入要生成的文字或网址')
  if (
    !Number.isInteger(appearance.size) ||
    appearance.size < 128 ||
    appearance.size > 2048
  ) {
    throw new Error('尺寸须为 128–2048 之间的整数')
  }
  if (
    !HEX_COLOR.test(appearance.foreground) ||
    !HEX_COLOR.test(appearance.background)
  ) {
    throw new Error('请选择有效的前景色和背景色')
  }
  const dark = luminance(appearance.foreground)
  const light = luminance(appearance.background)
  if (dark >= light || (light + 0.05) / (dark + 0.05) < 4.5) {
    throw new Error('请使用深色前景和浅色背景，提高颜色对比度')
  }
  if (text.length > 7089) throw new Error('内容超过二维码容量，请缩短内容')
  const encoded = new TextEncoder().encode(text)
  if (
    new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      encoded,
    ) !== text
  ) {
    throw new Error('内容包含无法编码的文字，请检查输入')
  }

  let code: ReturnType<typeof QRCode.create>
  try {
    code = QRCode.create(text, { errorCorrectionLevel: 'M' })
  } catch {
    throw new Error('内容超过二维码容量，请缩短内容')
  }
  if (appearance.size < code.modules.size + QR_MARGIN * 2) {
    throw new Error('当前尺寸无法容纳内容，请调大尺寸')
  }
  const options: QRCodeRenderersOptions = {
    errorCorrectionLevel: 'M',
    width: appearance.size,
    margin: QR_MARGIN,
    color: { dark: appearance.foreground, light: appearance.background },
  }
  return { code, options }
}

export function getQrHttpUrl(text: string): string | null {
  const value = text.trim()
  if (!/^https?:\/\//i.test(value)) return null
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
      ? url.href
      : null
  } catch {
    return null
  }
}
