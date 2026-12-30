import { readFile } from 'node:fs/promises'
import { expect, test } from '../support/fixtures'
import { openToolPage } from '../support/helpers/extension'

test('QR code popup entry, offline generation, downloads, parsing and state retention', async ({
  context,
  extensionId,
  popupPage,
}) => {
  await context.setOffline(true)
  const opened = context.waitForEvent('page')
  await popupPage.getByTestId('tool-qrcode').click()
  const page = await opened
  await expect(page).toHaveURL(
    `chrome-extension://${extensionId}/tools/qrcode.html`,
  )
  const requests: string[] = []
  const errors: string[] = []
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) requests.push(request.url())
  })
  page.on('pageerror', (error) => errors.push(error.message))
  const text = ' 你好，QHelper 😀\n https://example.com/?a=1#demo \n '
  await page.getByLabel('文字或网址').fill(text)
  await page.getByLabel('尺寸（像素）').fill('640')
  await page.getByLabel('尺寸（像素）').blur()
  await page.getByLabel('前景色').evaluate((element) => {
    const input = element as HTMLInputElement
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    )?.set?.call(input, '#123456')
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await expect(page.getByRole('img', { name: '生成的二维码' })).toBeVisible()
  await expect(page.getByRole('button', { name: '下载 PNG' })).toBeEnabled()
  const pngDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 PNG' }).click()
  const png = await pngDownload
  expect(png.suggestedFilename()).toBe('qrcode.png')
  const pngPath = await png.path()
  if (!pngPath) throw new Error('PNG download path missing')
  const bytes = await readFile(pngPath)
  expect(bytes.readUInt32BE(16)).toBe(640)
  expect(bytes.readUInt32BE(20)).toBe(640)

  const svgDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载 SVG' }).click()
  const svgPath = await (await svgDownload).path()
  if (!svgPath) throw new Error('SVG download path missing')
  const svg = await readFile(svgPath, 'utf8')
  expect(svg).toContain('width="640"')
  expect(svg).toContain('#123456')
  await page.getByRole('tab', { name: '解析', exact: true }).click()
  await page.getByLabel('二维码图片', { exact: true }).setInputFiles({
    name: 'roundtrip.png',
    mimeType: 'image/png',
    buffer: bytes,
  })
  await expect(page.getByLabel('二维码原文')).toHaveValue(text)
  await expect(page.getByRole('link', { name: '打开链接' })).toHaveCount(0)

  await page
    .getByTestId('tool-side-navigation')
    .getByRole('menuitem', { name: /UUID 生成器/ })
    .click()
  await page
    .getByTestId('tool-side-navigation')
    .getByRole('menuitem', { name: /二维码/ })
    .click()
  await expect(page.getByLabel('二维码原文')).toHaveValue(text)
  await page.getByRole('tab', { name: '生成', exact: true }).click()
  await expect(page.getByLabel('文字或网址')).toHaveValue(text)
  expect(requests).toEqual([])
  expect(errors).toEqual([])

  await page.reload()
  await expect(page.getByLabel('文字或网址')).toHaveValue('')
  await expect(page.getByLabel('尺寸（像素）')).toHaveValue('640')
  await expect(page.getByLabel('前景色')).toHaveValue('#123456')
  await page.getByRole('tab', { name: '解析', exact: true }).click()
  await expect(page.getByLabel('二维码原文')).toHaveValue('')
  const persisted = await page.evaluate(() => chrome.storage.local.get(null))
  expect(JSON.stringify(persisted)).not.toContain(
    JSON.stringify(text).slice(1, -1),
  )
  expect(persisted['qrcode-appearance-v1']).toEqual({
    size: 640,
    foreground: '#123456',
    background: '#ffffff',
  })
  await page.close()
})

test('QR code copies a real PNG and parses pasted images without opening URLs automatically', async ({
  context,
  extensionId,
}) => {
  const page = await openToolPage(context, extensionId, 'qrcode')
  const text = 'https://example.com/qr-demo'
  await page.getByLabel('文字或网址').fill(text)
  await expect(page.getByRole('button', { name: '复制图片' })).toBeEnabled()
  await page.getByRole('button', { name: '复制图片' }).click()
  await expect(page.getByText('二维码图片已复制')).toBeVisible()
  await context.grantPermissions(['clipboard-read'])
  await page.getByRole('tab', { name: '解析', exact: true }).click()
  const pageCount = context.pages().length
  await page.evaluate(async () => {
    const items = await navigator.clipboard.read()
    const image = items.find((item) => item.types.includes('image/png'))
    if (!image) throw new Error('Clipboard did not contain PNG')
    const png = await image.getType('image/png')
    const transfer = new DataTransfer()
    transfer.items.add(new File([png], 'clipboard.png', { type: 'image/png' }))
    document.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: transfer,
        bubbles: true,
        cancelable: true,
      }),
    )
  })
  await expect(page.getByLabel('二维码原文')).toHaveValue(text)
  await expect(page.getByRole('link', { name: '打开链接' })).toHaveAttribute(
    'href',
    text,
  )
  expect(context.pages()).toHaveLength(pageCount)
  await page.getByRole('button', { name: '复制原文' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text)
  await page.close()
})

test('QR code parses JPEG and WebP drops and reports unsupported, damaged and empty images', async ({
  context,
  extensionId,
}) => {
  const page = await openToolPage(context, extensionId, 'qrcode')
  await page.getByLabel('文字或网址').fill('图片格式测试')
  await expect(page.getByRole('img', { name: '生成的二维码' })).toBeVisible()
  const rasterImages = await page
    .getByRole('img', { name: '生成的二维码' })
    .evaluate((element) => {
      const image = element as HTMLImageElement
      const canvas = document.createElement('canvas')
      canvas.width = image.naturalWidth
      canvas.height = image.naturalHeight
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Canvas unavailable')
      context.drawImage(image, 0, 0)
      return ['image/jpeg', 'image/webp'].map((type) => ({
        type,
        data: canvas.toDataURL(type, 1).split(',')[1],
      }))
    })
  await page.getByRole('tab', { name: '解析', exact: true }).click()
  for (const image of rasterImages) {
    await page
      .getByRole('region', { name: '二维码图片输入' })
      .evaluate((element, image) => {
        const bytes = Uint8Array.from(atob(image.data), (char) =>
          char.charCodeAt(0),
        )
        const transfer = new DataTransfer()
        transfer.items.add(new File([bytes], 'code', { type: image.type }))
        element.dispatchEvent(
          new DragEvent('drop', {
            dataTransfer: transfer,
            bubbles: true,
            cancelable: true,
          }),
        )
      }, image)
    await expect(page.getByLabel('二维码原文')).toHaveValue('图片格式测试')
  }
  const input = page.getByLabel('二维码图片', { exact: true })
  await input.setInputFiles({
    name: 'fake.png',
    mimeType: 'image/png',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  })
  await expect(page.getByRole('alert')).toContainText('仅支持 PNG')
  await expect(page.getByLabel('二维码原文')).toHaveValue('')
  await input.setInputFiles({
    name: 'damaged.png',
    mimeType: 'image/png',
    buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  })
  await expect(page.getByRole('alert')).toContainText('损坏')
  const blank = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 64
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await input.setInputFiles({
    name: 'blank.png',
    mimeType: 'image/png',
    buffer: Buffer.from(blank, 'base64'),
  })
  await expect(page.getByRole('alert')).toContainText('未识别到二维码')
  await page.getByRole('button', { name: '清除图片' }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.close()
})
