import { File as NodeFile } from 'node:buffer'
import { describe, expect, it, vi } from 'vitest'
import { decodeQrImage, validateQrImageFile } from './browser'
import { MAX_QR_IMAGE_BYTES } from './limits'

const pngHeader = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])
function fileWith(bytes: Uint8Array, type = 'image/png') {
  return new NodeFile([Uint8Array.from(bytes)], 'code.png', {
    type,
  }) as unknown as File
}

describe('QR image input boundaries', () => {
  it('checks actual file signatures, rejecting SVG disguised as PNG', async () => {
    await expect(
      validateQrImageFile(fileWith(pngHeader)),
    ).resolves.toBeUndefined()
    await expect(
      validateQrImageFile(fileWith(new TextEncoder().encode('<svg/>'))),
    ).rejects.toThrow('仅支持')
    await expect(
      validateQrImageFile(fileWith(new Uint8Array(0))),
    ).rejects.toThrow('为空')
  })

  it('rejects oversized files and animated WebP before allocating image pixels', async () => {
    const large = fileWith(pngHeader)
    Object.defineProperty(large, 'size', { value: MAX_QR_IMAGE_BYTES + 1 })
    await expect(validateQrImageFile(large)).rejects.toThrow('10 MiB')
    const animated = new Uint8Array(32)
    animated.set(new TextEncoder().encode('RIFF'), 0)
    animated.set(new TextEncoder().encode('WEBPVP8X'), 8)
    animated[20] = 2
    await expect(
      validateQrImageFile(fileWith(animated, 'image/webp')),
    ).rejects.toThrow('动态 WebP')
  })

  it('releases decoded bitmaps when pixel limits are exceeded or the read was cancelled', async () => {
    const close = vi.fn()
    const load = vi.fn().mockResolvedValue({ width: 5000, height: 4001, close })
    vi.stubGlobal('createImageBitmap', load)
    await expect(
      decodeQrImage(fileWith(pngHeader), new AbortController().signal),
    ).rejects.toThrow('2000 万像素')
    expect(close).toHaveBeenCalledOnce()
    const controller = new AbortController()
    controller.abort()
    await expect(
      decodeQrImage(fileWith(pngHeader), controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(load).toHaveBeenCalledOnce()
  })
})
