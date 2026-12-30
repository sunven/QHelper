import { decodeQrPixels } from './decode'

self.onmessage = (
  event: MessageEvent<{ buffer: ArrayBuffer; width: number; height: number }>,
) => {
  const { buffer, width, height } = event.data
  try {
    self.postMessage({
      text: decodeQrPixels(new Uint8ClampedArray(buffer), width, height),
    })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : '二维码解析失败',
    })
  }
}
