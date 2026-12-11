import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'

const source = 'flowchart TD\n  A[Start] --> B[Inspect diagram details]\n  B --> C[Finish]'
const markdown = '# Diagram\n\n```mermaid\n' + source + '\n```'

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
  const box = await scroller.boundingBox()
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.7)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3, { steps: 6 })
  assert.ok(await scroller.evaluate((element) => element.classList.contains('is-dragging')))
  await page.mouse.up()
  const position = await scroller.evaluate((element) => ({ x: element.scrollLeft, y: element.scrollTop }))
  assert.ok(position.y > 30, 'mouse dragging must pan vertically')
  assert.equal(await scroller.evaluate((element) => element.classList.contains('is-dragging')), false)
}

async function enlarge(page, root, svg, scroller, reset) {
  const initial = await inspect(svg)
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
