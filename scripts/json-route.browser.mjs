import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium, devices } from 'playwright'
import { preview } from 'vite'

const jsonBundle = /\/JsonFormatter-[^/]+\.js$/
const monacoBundle = /\/editor\.api-[^/]+\.js$/

test('direct route preloads', { timeout: 45_000 }, async (t) => {
  const server = await preview({ mode: 'web', preview: { host: '127.0.0.1', port: 0, open: false }, build: { outDir: 'dist/web' } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const { port } = server.httpServer.address()
  const url = `http://127.0.0.1:${port}/tools/json/`

  for (const [path, toolBundle] of [
    ['json', jsonBundle],
    ['scratch-pad', /\/ScratchPad-[^/]+\.js$/],
    ['code-diff', /\/CodeDiff-[^/]+\.js$/],
  ]) await t.test(`preloads ${path} while the app entry is held`, async (t) => {
    const routeUrl = new URL(`../${path}/`, url).href
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    t.after(() => page.close())

    const entryPage = await page.request.get(routeUrl)
    assert.ok(entryPage.ok(), 'Expected a built tool route')
    const entrySource = (await entryPage.text()).match(/<script\b[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/)?.[1]
    assert.ok(entrySource, 'Expected the app entry script in the built HTML')
    const entryUrl = new URL(entrySource, routeUrl).href
    const { promise: holdEntry, resolve: releaseEntry } = Promise.withResolvers()
    const requestedMonaco = []
    page.on('request', (request) => {
      if (monacoBundle.test(request.url())) requestedMonaco.push(request.url())
    })

    await page.route(entryUrl, async (route) => {
      await holdEntry
      await route.continue()
    })

    try {
      await Promise.all([
        page.waitForRequest(entryUrl, { timeout: 10_000 }),
        page.waitForRequest(toolBundle, { timeout: 10_000 }),
        page.waitForRequest(monacoBundle, { timeout: 10_000 }),
        page.goto(routeUrl, { waitUntil: 'commit' }),
      ])
      assert.equal(requestedMonaco.length, 1)
    } finally {
      releaseEntry()
    }
  })

  const phone = devices['iPhone 13']
  const tablet = devices['iPad (gen 7)']
  const cases = [
    { name: 'phone', device: phone, width: 375, allowed: false },
    { name: 'phone with a wide viewport', device: phone, width: 1200, allowed: false },
    { name: 'tablet below the breakpoint', device: tablet, width: 900, allowed: false },
    { name: 'tablet at the breakpoint', device: tablet, width: 901, allowed: true },
    { name: 'narrow desktop', width: 800, allowed: true },
  ]

  for (const { name, device, width, allowed } of cases) {
    await t.test(name, async () => {
      const page = await browser.newPage({ ...device, viewport: { width, height: 900 } })
      try {
        const requests = new Set()
        page.on('request', (request) => requests.add(request.url()))
        await page.goto(url)

        const hints = await page.locator('#tool-route-preloads, #editor-route-preloads').evaluateAll((templates) => (
          templates.flatMap((template) => Array.from(template.content.querySelectorAll('link[href]'), (link) => link.href))
        ))
        if (allowed) {
          await page.getByRole('heading', { name: 'JSON Format' }).waitFor()
          assert.deepEqual(hints, [])
          assert.ok([...requests].some((asset) => jsonBundle.test(asset)))
          assert.ok([...requests].some((asset) => monacoBundle.test(asset)))
        } else {
          await page.locator('.mobile-access-notice').waitFor()
          assert.ok(hints.some((asset) => jsonBundle.test(asset)))
          assert.ok(hints.some((asset) => monacoBundle.test(asset)))
          assert.deepEqual(hints.filter((asset) => requests.has(asset)), [])
        }
      } finally {
        await page.close()
      }
    })
  }
})
