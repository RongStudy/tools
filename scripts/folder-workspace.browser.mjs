import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { preview } from 'vite'

test('5,000 files keep a bounded number of rows while scrolling, resizing and moving focus', { timeout: 45_000 }, async (t) => {
  const server = await preview({ mode: 'web', preview: { host: '127.0.0.1', port: 0, open: false }, build: { outDir: 'dist/web' } })
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  page.setDefaultTimeout(8_000)

  const fileCount = 5000
  const maxMountedRows = 50
  await page.addInitScript((count) => {
    window.showDirectoryPicker = async () => ({
      kind: 'directory',
      name: 'performance fixture',
      async *values() {
        for (let i = 0; i < count; i++) {
          const name = 'file-' + String(i).padStart(4, '0') + '.txt'
          yield { name, kind: 'file', getFile: async () => new File([name], name) }
        }
      },
    })
  }, fileCount)

  const { port } = server.httpServer.address()
  await page.goto('http://127.0.0.1:' + port + '/tools/folder-workspace/')
  await page.getByRole('button', { name: 'Open folder', exact: true }).click()
  const tree = page.getByRole('tree')
  const rows = tree.getByRole('treeitem')
  const scroller = page.locator('.folder-tree-scroll')
  const itemAt = (index) => tree.getByRole('treeitem', { name: 'file-' + String(index).padStart(4, '0') + '.txt', exact: true })

  const first = itemAt(0)
  const last = itemAt(fileCount - 1)
  await first.waitFor()
  assert.equal(await first.getAttribute('aria-setsize'), String(fileCount))
  assert.ok(await rows.count() < maxMountedRows)
  await first.focus()
  await page.keyboard.press('End')
  await last.waitFor()
  assert.equal(await last.evaluate((row) => row === document.activeElement), true)
  assert.equal(await last.getAttribute('aria-posinset'), String(fileCount))

  const middleIndex = 2600
  const rowHeight = await last.evaluate((row) => row.getBoundingClientRect().height)
  await scroller.evaluate((element, top) => { element.scrollTop = top }, middleIndex * rowHeight)
  const middle = itemAt(middleIndex)
  await middle.waitFor()
  const beforeResize = await rows.count()
  await page.setViewportSize({ width: 800, height: 520 })
  await page.waitForFunction((previousRows) => {
    if (document.querySelectorAll('.folder-tree-row').length >= previousRows) return false
    const row = document.querySelector('[data-path="file-2600.txt"]')
    const viewport = document.querySelector('.folder-tree-scroll')
    if (!row || !viewport) return false
    const rowRect = row.getBoundingClientRect()
    const viewportRect = viewport.getBoundingClientRect()
    return rowRect.top >= viewportRect.top && rowRect.bottom <= viewportRect.bottom
  }, beforeResize)
  assert.ok(await rows.count() < maxMountedRows)
  assert.equal(await last.evaluate((row) => row === document.activeElement), true)
  await page.keyboard.press('Home')
  await first.waitFor()
  assert.equal(await first.evaluate((row) => row === document.activeElement), true)
})
