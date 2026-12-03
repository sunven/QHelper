import http from 'node:http'
import { expect, test } from '../support/fixtures'
import { openToolPage } from '../support/helpers/extension'

const RULES_STORAGE_KEY = 'tool_ajax-interceptor_rules'

const PAGE_HTML = `<!doctype html>
<html>
  <body>
    <h1>Ajax Interceptor E2E</h1>
    <pre id="out"></pre>
    <script>
      window.results = {}
      function render() {
        document.getElementById('out').textContent = JSON.stringify(window.results)
      }
      window.runFetch = async function runFetch() {
        const response = await fetch('/api/data?via=fetch')
        window.results.fetch = {
          status: response.status,
          body: await response.text(),
        }
        render()
      }
      window.runXhr = function runXhr() {
        const xhr = new XMLHttpRequest()
        xhr.open('GET', '/api/data?via=xhr')
        xhr.onload = () => {
          window.results.xhr = { status: xhr.status, body: xhr.responseText }
          render()
        }
        xhr.onerror = () => {
          window.results.xhr = { error: true }
          render()
        }
        xhr.send()
      }
      window.runSyncXhr = function runSyncXhr() {
        const xhr = new XMLHttpRequest()
        xhr.open('GET', '/api/data?via=sync', false)
        xhr.send()
        window.results.syncXhr = { status: xhr.status, body: xhr.responseText }
        render()
      }
    </script>
  </body>
</html>`

test('mocks XHR and fetch responses, then lets requests through after site pause', async ({
  context,
  extensionId,
}) => {
  let apiRequests = 0
  const server = http.createServer((request, response) => {
    if (request.url?.startsWith('/api/data')) {
      apiRequests += 1
      response.writeHead(200, {
        'content-type': 'application/json',
        connection: 'close',
      })
      response.end('{"source":"real"}')
      return
    }

    response.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      connection: 'close',
    })
    response.end(PAGE_HTML)
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()
  if (!address || typeof address === 'string') {
    server.close()
    throw new Error('无法启动本地测试服务器')
  }

  const origin = `http://127.0.0.1:${address.port}`
  const pageUrl = `${origin}/plain`

  try {
    const toolPage = await openToolPage(
      context,
      extensionId,
      'ajax-interceptor',
    )

    await toolPage.evaluate(
      async ({ rulesKey, rules }) => {
        await chrome.storage.local.set({ [rulesKey]: rules })
      },
      {
        rulesKey: RULES_STORAGE_KEY,
        rules: [
          {
            id: 'fetch-direct',
            name: 'fetch 直返',
            enabled: true,
            match: {
              url: '*/api/data*via=fetch*',
              mode: 'wildcard',
              methods: ['GET'],
            },
            requestOverride: {
              enabled: false,
              url: '',
              headers: [],
              body: null,
            },
            responseMock: {
              enabled: true,
              mode: 'direct',
              status: 201,
              headers: [],
              body: '{"source":"mock-fetch"}',
            },
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: 'xhr-passthrough',
            name: 'xhr 透传改写',
            enabled: true,
            match: {
              url: '*/api/data*via=xhr*',
              mode: 'wildcard',
              methods: ['GET'],
            },
            requestOverride: {
              enabled: false,
              url: '',
              headers: [],
              body: null,
            },
            responseMock: {
              enabled: true,
              mode: 'passthrough',
              status: 202,
              headers: [],
              body: '{"source":"mock-xhr"}',
            },
            createdAt: 1,
            updatedAt: 1,
          },
          {
            id: 'xhr-sync-direct',
            name: 'xhr 同步直返',
            enabled: true,
            match: {
              url: '*/api/data*via=sync*',
              mode: 'wildcard',
              methods: ['GET'],
            },
            requestOverride: {
              enabled: false,
              url: '',
              headers: [],
              body: null,
            },
            responseMock: {
              enabled: true,
              mode: 'direct',
              status: 203,
              headers: [],
              body: '{"source":"mock-sync"}',
            },
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      },
    )

    const enableResponse = await toolPage.evaluate(async (siteOrigin) => {
      const master = (await chrome.runtime.sendMessage({
        type: 'AJAX_INTERCEPTOR_SET_ENABLED',
        enabled: true,
      })) as { ok: boolean; error?: string }
      if (!master.ok) return master

      return (await chrome.runtime.sendMessage({
        type: 'AJAX_INTERCEPTOR_SET_SITE_ENABLED',
        origin: siteOrigin,
        enabled: true,
      })) as { ok: boolean; error?: string }
    }, origin)
    expect(enableResponse.ok).toBe(true)

    const page = await context.newPage()
    await page.goto(pageUrl)

    await page.evaluate(() => {
      ;(window as unknown as { runFetch: () => Promise<void> }).runFetch()
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  results?: { fetch?: { status: number; body: string } }
                }
              ).results?.fetch,
          ),
        { timeout: 10_000 },
      )
      .toEqual({ status: 201, body: '{"source":"mock-fetch"}' })

    expect(apiRequests).toBe(0)

    await page.evaluate(() => {
      ;(window as unknown as { runXhr: () => void }).runXhr()
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  results?: { xhr?: { status: number; body: string } }
                }
              ).results?.xhr,
          ),
        { timeout: 10_000 },
      )
      .toEqual({ status: 202, body: '{"source":"mock-xhr"}' })

    expect(apiRequests).toBe(1)

    await page.evaluate(() => {
      ;(window as unknown as { runSyncXhr: () => void }).runSyncXhr()
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  results?: { syncXhr?: { status: number; body: string } }
                }
              ).results?.syncXhr,
          ),
        { timeout: 10_000 },
      )
      .toEqual({ status: 203, body: '{"source":"mock-sync"}' })

    expect(apiRequests).toBe(1)

    const pauseResponse = await toolPage.evaluate(async (siteOrigin) => {
      return (await chrome.runtime.sendMessage({
        type: 'AJAX_INTERCEPTOR_SET_SITE_ENABLED',
        origin: siteOrigin,
        enabled: false,
      })) as { ok: boolean; error?: string }
    }, origin)
    expect(pauseResponse.ok).toBe(true)

    await page.waitForTimeout(300)

    await page.evaluate(() => {
      ;(window as unknown as { runFetch: () => Promise<void> }).runFetch()
    })
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              (
                window as Window & {
                  results?: { fetch?: { status: number; body: string } }
                }
              ).results?.fetch,
          ),
        { timeout: 10_000 },
      )
      .toEqual({ status: 200, body: '{"source":"real"}' })

    expect(apiRequests).toBe(2)

    await toolPage.close()
    await page.close()
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve, reject) => {
      server.close((error) => {
        if (error) {
          reject(error)
          return
        }
        resolve()
      })
    })
  }
})
