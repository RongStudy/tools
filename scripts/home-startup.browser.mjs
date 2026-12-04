import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium, devices } from 'playwright'
import { preview } from 'vite'

test('home renders with critical CSS while noncritical CSS is still loading', { timeout: 30_000 }, async (t) => {
  const server = await preview({ mode: 'web', preview: { host: '127.0.0.1', port: 0, open: false } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    colorScheme: 'light',
    reducedMotion: 'reduce',
  })
  const { port } = server.httpServer.address()
  const url = `http://127.0.0.1:${port}/tools/`
  const html = await (await page.request.get(url)).text()
  const preload = html.match(/<link rel="preload" as="style"[^>]*href="([^"]+)"/)?.[1]
  assert.ok(preload, 'Expected a noncritical stylesheet preload in the HTML')
  const stylesheetUrl = new URL(preload, url).href
  const { promise: pendingCss, resolve: releaseCss } = Promise.withResolvers()
  await page.route(stylesheetUrl, async (route) => {
    await pendingCss
    await route.continue()
  })

  const requests = []
  page.on('request', (request) => requests.push(request.url()))
  try {
    await Promise.all([
      page.waitForRequest(stylesheetUrl),
      page.goto(url, { waitUntil: 'commit' }),
    ])
    const grid = page.locator('.home-tool-grid')
    await grid.waitFor({ state: 'visible', timeout: 10_000 })
    assert.equal(await grid.evaluate((element) => getComputedStyle(element).display), 'grid')
    assert.equal(await page.locator('body').evaluate((element) => getComputedStyle(element).backgroundColor), 'rgb(246, 247, 249)')
    assert.ok(requests.every((request) => !/\/(?:SettingsDialog|ToolSearchDialog|editor\.api|mermaid\.core|lottie-player)-/.test(request)))
  } finally {
    releaseCss()
  }

  await page.waitForFunction((href) => [...document.styleSheets].some((sheet) => sheet.href === href), stylesheetUrl)
  await page.getByRole('button', { name: 'Settings' }).click()
  const settings = page.getByRole('dialog', { name: 'Settings' })
  await settings.waitFor()
  assert.ok(requests.some((request) => /\/SettingsDialog-[^/]+\.js$/.test(request)))
  assert.ok(requests.every((request) => !/\/ToolSearchDialog-[^/]+\.(js|css)$/.test(request)))

  // Check computed sizes on the built split CSS. The settings form overrides the shared dialog defaults.
  const { width, padding } = await settings.evaluate((element) => {
    const { width, padding } = getComputedStyle(element)
    return { width, padding }
  })
  assert.equal(width, '560px')
  assert.equal(padding, '0px')
  assert.equal((await settings.getByRole('button', { name: 'Close settings' }).boundingBox())?.width, 32)
  assert.equal((await settings.getByRole('spinbutton').boundingBox())?.width, 76)

  const phone = await browser.newPage(devices['iPhone 13'])
  const phoneScripts = []
  phone.on('request', (request) => {
    if (request.resourceType() === 'script') phoneScripts.push(request.url())
  })
  await phone.goto(url)
  await phone.locator('.mobile-access-notice').waitFor()
  assert.ok(phoneScripts.every((request) => !/\/Workbench-[^/]+\.js$/.test(request)))
})
