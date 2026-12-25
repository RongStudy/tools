import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'
import { servePages } from './static-pages.mjs'

const source = 'flowchart TD\n  A[Start] --> B[Inspect diagram details]\n  B --> C[Finish]'
const longChart = source + Array.from({ length: 10 }, (_, i) => '\n  ' + (i ? 'N' + (i - 1) : 'C') + ' --> N' + i).join('')
const markdown = '# Diagram\n\n[Jump](#配置-api)\n\n```mermaid\n' + longChart + '\n```\n\nAfter the diagram\n\n## 配置 API\n\n[Back](#diagram)'

async function checkMarkdownScroll(page) {
  const text = Array.from({ length: 40 }, (_, i) => 'Paragraph ' + i).join('\n\n')
  const image = '<img alt="TallPhoto" width="100" height="4200" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==">'
  await page.getByLabel('Choose a Markdown or Mermaid file').setInputFiles({
    name: 'scroll.md', mimeType: 'text/markdown', buffer: Buffer.from([text, markdown, text, image, text].join('\n\n')),
  })
  await page.locator('.markdown-preview img').waitFor()
  await page.locator('.mermaid-block.rendered svg').waitFor()
  const preview = page.locator('.mermaid-preview-body')
  const editor = page.locator('.mermaid-code-panel .monaco-editor').first()
  const url = page.url()
  await preview.getByRole('link', { name: 'Jump' }).click()
  await editor.locator('.view-line').filter({ hasText: /配置\s+API/ }).first().waitFor()
  const heading = preview.getByRole('heading', { name: '配置 API' })
  assert.ok(Math.abs((await heading.boundingBox()).y - (await preview.boundingBox()).y - 12) < 2)
  assert.equal(page.url(), url)
  const jumped = await preview.evaluate((el) => el.scrollTop)
  await editor.hover()
  await page.mouse.wheel(0, 28)
  await page.waitForFunction((top) => document.querySelector('.mermaid-preview-body').scrollTop > top, jumped)
  await preview.getByRole('link', { name: 'Back' }).click()
  assert.ok(Math.abs((await preview.locator('h1').boundingBox()).y - (await preview.boundingBox()).y - 12) < 2)
  for (const [selector, source] of [['.mermaid-block', 'flowchart'], ['img', 'TallPhoto']]) {
    const block = preview.locator(selector)
    await block.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await editor.locator('.view-line').filter({ hasText: source }).first().waitFor()
    const before = await preview.evaluate((el) => el.scrollTop)
    await editor.hover()
    await page.mouse.wheel(0, 60)
    await page.waitForFunction((top) => document.querySelector('.mermaid-preview-body').scrollTop > top, before)
    const rect = await block.boundingBox()
    const view = await preview.boundingBox()
    assert.ok(rect.y < view.y && rect.y + rect.height > view.y + view.height, 'small wheel steps stay inside tall blocks')
  }
  await page.getByRole('button', { name: 'Preview options' }).click()
  await page.getByText('Sync scrolling', { exact: true }).click()
  await page.keyboard.press('Escape')
  await preview.evaluate((el) => { el.scrollTop = 0 })
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.ok(await editor.locator('.view-line').filter({ hasText: 'TallPhoto' }).first().isVisible())
}

async function inspect(svg) {
  return svg.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    const style = getComputedStyle(element)
    return {
      width: rect.width, height: rect.height,
      maxWidth: style.maxWidth, transform: style.transform,
      textSize: Array.from(element.querySelectorAll('foreignObject, text')).reduce((height, label) => Math.max(height, label.getBoundingClientRect().height), 0),
    }
  })
}

async function drag(page, scroller) {
  await scroller.evaluate((element) => { element.scrollLeft = 0; element.scrollTop = 0 })
  const inline = await scroller.evaluate((el) => el.classList.contains('mermaid-block-body'))
  const vertical = inline ? page.locator('.mermaid-preview-body, .folder-markdown-scroll').filter({ has: page.locator('.mermaid-block-body') }) : scroller
  await vertical.evaluate((el) => { el.scrollTop = 0 })
  const box = await scroller.boundingBox()
  const viewport = await vertical.boundingBox()
  const height = Math.min(box.height, viewport.y + viewport.height - box.y)
  await page.mouse.move(box.x + box.width * 0.7, box.y + height * 0.7)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + height * 0.3, { steps: 6 })
  assert.ok(await scroller.evaluate((element) => element.classList.contains('is-dragging')))
  await page.mouse.up()
  assert.ok(await vertical.evaluate((el) => el.scrollTop) > 30, 'mouse dragging must pan vertically')
  if (inline) {
    assert.ok(await scroller.evaluate((el) => el.scrollLeft) > 30, 'horizontal drag stays inside the diagram')
    assert.ok(await scroller.evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
  }
  assert.equal(await scroller.evaluate((element) => element.classList.contains('is-dragging')), false)
}

async function enlarge(page, root, svg, scroller, reset) {
  const initial = await inspect(svg)
  if (await root.evaluate((el) => el.classList.contains('mermaid-block'))) {
    assert.ok(initial.height > page.viewportSize().height, 'fixture must be taller than the viewport')
    const body = await scroller.boundingBox()
    assert.ok(body.height >= initial.height - 1, 'Markdown must show the full diagram without an inner vertical scrollbar')
    const after = await page.locator('.markdown-preview').getByText('After the diagram', { exact: true }).boundingBox()
    assert.ok(after.y >= body.y + body.height - 1)
  }
  const plus = root.getByRole('button', { name: 'Zoom in diagram', exact: true })
  for (let i = 0; i < 16; i++) await plus.click()
  const enlarged = await inspect(svg)
  assert.ok(Math.abs(enlarged.width / initial.width - 5) < 0.03, 'SVG width scales to 500%')
  assert.ok(Math.abs(enlarged.height / initial.height - 5) < 0.03, 'SVG height scales to 500%')
  assert.ok(Math.abs(enlarged.textSize / initial.textSize - 5) < 0.03, 'labels scale with the vector viewport')
  assert.equal(enlarged.maxWidth, 'none')
  assert.equal(enlarged.transform, 'none')
  await drag(page, scroller)
  await reset().click()
  const restored = await inspect(svg)
  assert.ok(Math.abs(restored.width - initial.width) < 1)
}

test('Mermaid SVG zoom and direct mouse panning across standalone, Markdown and folder previews', { timeout: 60_000 }, async (t) => {
  const server = await preview({ mode: 'web', preview: { host: '127.0.0.1', port: 0 }, build: { outDir: 'dist/web' } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(8_000)
  const base = 'http://127.0.0.1:' + server.httpServer.address().port + '/tools/'
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))

  await page.goto(base + 'mermaid/')
  await page.getByLabel('Choose a Markdown or Mermaid file').setInputFiles({
    name: 'diagram.mmd', mimeType: 'text/plain', buffer: Buffer.from(source),
  })
  const mainSvg = page.locator('.mermaid-diagram svg')
  await mainSvg.waitFor()
  const mainPanel = page.locator('.mermaid-preview-panel')
  await enlarge(page, mainPanel, mainSvg, page.locator('.mermaid-preview-body'),
    () => mainPanel.getByRole('button', { name: 'Reset diagram zoom, currently 500%' }))
  assert.ok(await mainPanel.getByRole('button', { name: 'Zoom in diagram', exact: true }).isEnabled())

  await page.getByLabel('Choose a Markdown or Mermaid file').setInputFiles({
    name: 'diagram.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown),
  })
  const inline = page.locator('.mermaid-block')
  await inline.locator('svg').waitFor()
  await enlarge(page, inline, inline.locator('svg'), inline.locator('.mermaid-block-body'),
    () => inline.getByRole('button', { name: 'Reset to 100%' }))
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'HTML', exact: true }).click()
  const exported = await browser.newPage()
  const htmlFile = await download
  await exported.setContent(await readFile(await htmlFile.path(), 'utf8'))
  await exported.getByRole('link', { name: 'Jump' }).click()
  await exported.waitForFunction(() => document.querySelector(':target')?.textContent === '配置 API' && scrollY > 0)
  const exportedSize = await inspect(exported.locator('.mermaid-block svg'))
  const previewSize = await inspect(inline.locator('svg'))
  assert.ok(Math.abs(exportedSize.height - previewSize.height) < 1)
  assert.ok(Math.abs(exportedSize.width - previewSize.width) < 1)
  await exported.close()
  await inline.getByRole('button', { name: 'View fullscreen', exact: true }).click()
  const overlay = page.locator('.mermaid-block-overlay')
  await overlay.waitFor()
  await enlarge(page, overlay, overlay.locator('svg'), overlay.locator('.mermaid-block-overlay-body'),
    () => overlay.getByRole('button', { name: 'Reset to 100%' }))
  await page.keyboard.press('Escape')
  await overlay.waitFor({ state: 'hidden' })

  for (const theme of ['dark', 'light']) {
    for (const width of [1280, 901, 650]) {
      await page.setViewportSize({ width, height: 900 })
      await page.evaluate((theme) => { document.documentElement.dataset.theme = theme }, theme)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      const size = await inspect(inline.locator('svg'))
      assert.ok(size.width > 0 && size.height > 0)
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 })
  await checkMarkdownScroll(page)
  await page.goto(base + 'folder-workspace/')
  await page.evaluate(() => { window.showDirectoryPicker = undefined })
  const file = {
    name: 'folder/diagram.md', mimeType: 'text/markdown', buffer: Buffer.from(markdown),
  }
  // A directory chooser requires paths on disk. Supply its FileList to the
  // browser's existing import handler with a browser-created snapshot instead.
  await page.locator('input[webkitdirectory]').evaluate((input, file) => {
    const snapshot = new File([file.content], 'diagram.md', { type: file.type })
    Object.defineProperty(snapshot, 'webkitRelativePath', { value: file.name })
    const transfer = new DataTransfer()
    transfer.items.add(snapshot)
    input.files = transfer.files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }, { name: file.name, type: file.mimeType, content: markdown })
  await page.getByRole('treeitem', { name: 'diagram.md', exact: true }).click()
  await page.getByRole('button', { name: 'Preview', exact: true }).click()
  const folderBlock = page.locator('.mermaid-block')
  await folderBlock.locator('svg').waitFor()
  await enlarge(page, folderBlock, folderBlock.locator('svg'), folderBlock.locator('.mermaid-block-body'),
    () => folderBlock.getByRole('button', { name: 'Reset to 100%' }))
  assert.deepEqual(errors, [])
})

test('theme changes during diagram loading and complete SVG, PNG and long Markdown exports', { timeout: 45_000 }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ colorScheme: 'light' })
  const download = async (name) => {
    if (name !== 'HTML') await page.getByRole('button', { name: 'Export', exact: true }).click()
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name, exact: true }).click(),
    ])
    return readFile(await file.path())
  }

  // Hold the first renderer import until the app has applied a different theme.
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  await page.route('**/flowDiagram-*.js', async (route) => {
    started.resolve()
    await resume.promise
    await route.continue()
  }, { times: 1 })
  await page.goto(server.url + 'mermaid/', { waitUntil: 'domcontentloaded' })
  await started.promise
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark')
  resume.resolve()
  const diagram = page.locator('.mermaid-diagram svg')
  await diagram.waitFor()
  const svg = (await download('SVG')).toString()
  assert.ok(svg.includes(await diagram.getAttribute('id')))
  assert.match(svg, /#8a8f98/i)
  assert.deepEqual([...(await download('PNG')).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])

  const sections = Array.from({ length: 10 }, (_, i) =>
    '## Section ' + i + '\n\n' + 'Long paragraph. '.repeat(500) + '\n\n~~~mermaid\nflowchart LR\nA --> B' + i + '\n~~~')
  await page.getByLabel('Choose a Markdown or Mermaid file').setInputFiles({
    name: 'long.md', mimeType: 'text/markdown',
    buffer: Buffer.from(['# Report', '$x^2$', '<iframe title="inert fixture"></iframe>', ...sections].join('\n\n')),
  })
  const html = (await download('HTML')).toString()
  const exported = await browser.newPage()
  await exported.setContent(html)
  for (const preview of [page.getByTestId('markdown-preview'), exported.locator('main')]) {
    assert.equal(await preview.locator('script, iframe, object').count(), 0)
    assert.equal(await preview.locator('.katex').count(), 1)
    assert.equal(await preview.locator('.mermaid-block svg').count(), sections.length)
    assert.match(await preview.locator('.mermaid-block').last().textContent(), /B9/)
  }
  assert.match(await exported.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content'), /script-src 'none'/)
})
