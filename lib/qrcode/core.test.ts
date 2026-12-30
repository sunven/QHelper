import { describe, expect, it } from 'vitest'
import {
  DEFAULT_QR_APPEARANCE,
  getQrHttpUrl,
  normalizeQrAppearance,
  prepareQrCode,
  QR_MARGIN,
} from './core'
import { decodeQrPixels, readQrText } from './decode'

function pixelsFor(text: string, invert = false) {
  const { code } = prepareQrCode(text, DEFAULT_QR_APPEARANCE)
  const scale = 5
  const size = (code.modules.size + QR_MARGIN * 2) * scale
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const row = Math.floor(y / scale) - QR_MARGIN
      const column = Math.floor(x / scale) - QR_MARGIN
      const dark =
        row >= 0 &&
        row < code.modules.size &&
        column >= 0 &&
        column < code.modules.size &&
        code.modules.data[row * code.modules.size + column] === 1
      const channel = dark !== invert ? 0 : 255
      const offset = (y * size + x) * 4
      pixels.set([channel, channel, channel, 255], offset)
    }
  }
  return { pixels, size }
}

describe('QR code content', () => {
  it.each([
    ' 你好，QHelper 😀\n https://example.com/?x=1#test \n',
    '  \n ',
    '\uFEFF保留 BOM',
    'https://example.com/path?q=中文',
  ])('round-trips exact text: %j', (text) => {
    const { pixels, size } = pixelsFor(text)
    expect(decodeQrPixels(pixels, size, size)).toBe(text)
  })

  it('reads inverted and rotated codes', () => {
    const text = '旋转二维码'
    const { pixels, size } = pixelsFor(text, true)
    const rotated = new Uint8ClampedArray(pixels.length)
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const source = (y * size + x) * 4
        rotated.set(
          pixels.subarray(source, source + 4),
          (x * size + size - y - 1) * 4,
        )
      }
    }
    expect(decodeQrPixels(rotated, size, size)).toBe(text)
  })

  it('rejects empty, oversized and malformed text without silently changing it', () => {
    expect(() => prepareQrCode('', DEFAULT_QR_APPEARANCE)).toThrow('请输入')
    expect(() =>
      prepareQrCode('中'.repeat(3000), DEFAULT_QR_APPEARANCE),
    ).toThrow('容量')
    expect(() => prepareQrCode('\uD800', DEFAULT_QR_APPEARANCE)).toThrow(
      '无法编码',
    )
  })

  it('rejects invisible colors, invalid sizes and a size smaller than the symbol', () => {
    expect(() =>
      prepareQrCode('test', {
        ...DEFAULT_QR_APPEARANCE,
        foreground: '#ffffff',
      }),
    ).toThrow('对比度')
    expect(() =>
      prepareQrCode('test', { ...DEFAULT_QR_APPEARANCE, size: 127 }),
    ).toThrow('128–2048')
    expect(() =>
      prepareQrCode('a'.repeat(1500), { ...DEFAULT_QR_APPEARANCE, size: 128 }),
    ).toThrow('调大尺寸')
    expect(normalizeQrAppearance({ size: -1, foreground: 'bad' })).toEqual(
      DEFAULT_QR_APPEARANCE,
    )
  })

  it('distinguishes no code from unsupported character encoding', () => {
    expect(() =>
      decodeQrPixels(new Uint8ClampedArray(40 * 40 * 4).fill(255), 40, 40),
    ).toThrow('未识别')
    expect(() => decodeQrPixels(new Uint8ClampedArray(0), 1, 1)).toThrow('尺寸')
    const unsupported = {
      chunks: [{ type: 'byte', bytes: [0xff] }],
    } as Parameters<typeof readQrText>[0]
    expect(() => readQrText(unsupported)).toThrow('无法完整还原')
    const unsupportedEci = {
      chunks: [{ type: 'eci', assignmentNumber: 29 }],
    } as Parameters<typeof readQrText>[0]
    expect(() => readQrText(unsupportedEci)).toThrow('编码')
  })

  it('only offers navigation for HTTP(S) text', () => {
    expect(getQrHttpUrl('https://example.com/path')).toBe(
      'https://example.com/path',
    )
    for (const text of [
      'javascript:alert(1)',
      'data:text/html,test',
      'file:///tmp/test',
      '//example.com',
      '<script>test</script>',
    ]) {
      expect(getQrHttpUrl(text)).toBeNull()
    }
  })
})
