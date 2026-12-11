import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'

test('editor tool startup', { timeout: 45_000 }, async (t) => {
  const server = await preview({ mode: 'web', preview: { host: '127.0.0.1', port: 0, open: false }, build: { outDir: 'dist/web' } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const { port } = server.httpServer.address()
  const navigate = (page, path) => page.goto(`http://127.0.0.1:${port}/tools/${path}/`, { waitUntil: 'domcontentloaded' })
  const monacoRequest = /\/editor\.api-[^/]+\.js$/

  await t.test('the folder launcher and tree open before Monaco is requested', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    t.after(() => page.close())
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    await page.addInitScript(() => {
      window.showDirectoryPicker = async () => ({
        kind: 'directory',
        name: 'Startup fixture',
        async *values() {
          yield { kind: 'file', name: 'readme.txt', getFile: async () => new File(['ready'], 'readme.txt') }
        },
      })
    })
    await navigate(page, 'folder-workspace')
    await page.getByRole('button', { name: 'Open folder', exact: true }).click()
    const file = page.getByRole('treeitem', { name: 'readme.txt', exact: true })
    await file.waitFor()
    assert.ok(requests.every((url) => !monacoRequest.test(url)))
    await file.click()
    await page.locator('.folder-workspace .monaco-editor').waitFor()
    assert.ok(requests.some((url) => monacoRequest.test(url)))
  })

  await t.test('Lottie plays before requesting Monaco and loads the editor on demand', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    t.after(() => page.close())
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    let releaseEditor
    const pendingEditor = new Promise((resolve) => { releaseEditor = resolve })
    await page.route(monacoRequest, async (route) => {
      await pendingEditor
      await route.continue()
    })
    try {
      await navigate(page, 'lottie')
      await page.getByRole('textbox', { name: 'Animation URL' }).waitFor()
      await page.locator('.lottie-canvas svg').waitFor()
      assert.ok(requests.every((url) => !monacoRequest.test(url)))
      const editorRequest = page.waitForRequest(monacoRequest)
      await page.getByRole('button', { name: 'Load editor', exact: true }).click()
      await editorRequest
      assert.equal(await page.locator('.lottie-editor .monaco-editor').count(), 0)
    } finally {
      releaseEditor()
    }
    await page.locator('.lottie-editor .monaco-editor').waitFor()
  })

  await t.test('Mermaid renders its first diagram before requesting the editor', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    t.after(() => page.close())
    const requests = []
    page.on('request', (request) => requests.push(request.url()))
    const { promise: release, resolve: releaseEditor } = Promise.withResolvers()
    await page.route(monacoRequest, async (route) => {
      await release
      await route.continue()
    })
    try {
      const editorRequest = page.waitForRequest(monacoRequest)
      await navigate(page, 'mermaid')
      await editorRequest
      assert.equal(await page.locator('.mermaid-diagram svg').count(), 1)
    } finally {
      releaseEditor()
    }
    await page.locator('.mermaid-code-panel .monaco-editor').waitFor()
    const previewIndex = requests.findIndex((url) => /\/mermaid\.core-[^/]+\.js$/.test(url))
    const editorIndex = requests.findIndex((url) => monacoRequest.test(url))
    assert.ok(previewIndex >= 0 && editorIndex > previewIndex)
  })

  for (const [path, title] of [['scratch-pad', 'Scratch Pad'], ['code-diff', 'Code Diff']]) {
    await t.test(`${title} shows its tool controls while Monaco downloads`, async (t) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
      t.after(() => page.close())
      const { promise: release, resolve: releaseEditor } = Promise.withResolvers()
      await page.route(monacoRequest, async (route) => {
        await release
        await route.continue()
      })
      try {
        await navigate(page, path)
        await page.getByRole('heading', { name: title, exact: true }).waitFor()
        assert.equal(await page.locator('.monaco-editor').count(), 0)
      } finally {
        releaseEditor()
      }
      await page.locator('.monaco-editor').first().waitFor()
    })
  }

  await t.test('Code Diff shows a stable initial split', async (t) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' })
    t.after(() => page.close())
    await page.addInitScript(() => {
      window.diffLayoutShift = 0
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.diffLayoutShift += entry.value
      }).observe({ type: 'layout-shift', buffered: true })
    })
    await navigate(page, 'code-diff')
    await page.locator('.monaco-diff-editor.side-by-side .editor.modified').waitFor()
    await page.waitForLoadState('networkidle')
    const cls = await page.evaluate(() => window.diffLayoutShift)
    assert.ok(cls < 0.02, `Initial layout shift: ${cls}`)
  })
})
