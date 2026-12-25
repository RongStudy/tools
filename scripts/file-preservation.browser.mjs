import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright'
import { servePages } from './static-pages.mjs'

// Use real, isolated browser file handles without touching the user's files.
async function fixture(t, route, options = {}) {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options })
  context.setDefaultTimeout(10_000)
  await context.addInitScript(() => {
    window.choice = 'a.txt'
    window.showOpenFilePicker = async () => [await (await navigator.storage.getDirectory()).getFileHandle(window.choice)]
  })
  const page = await context.newPage()
  await page.goto(server.url + route + '/')
  await page.evaluate(async () => {
    const root = await navigator.storage.getDirectory()
    for (const [name, text] of [['a.txt', 'ORIGINAL'], ['b.txt', 'SECOND']]) {
      const handle = await root.getFileHandle(name, { create: true })
      const writer = await handle.createWritable()
      await writer.write(text)
      await writer.close()
    }
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const diff = route === 'code-diff'
  if (diff) await button('New diff').click()
  const load = button(diff ? 'Load original file' : 'Load file')
  await load.click()
  const editor = page.locator(diff ? '.editor.original .monaco-editor' : '.monaco-editor').first()
  const lines = editor.locator('.view-lines')
  await lines.getByText('ORIGINAL').waitFor()
  await editor.locator('[role=textbox]').focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText('UNSAVED')
  await page.locator('.local-file-status').filter({ hasText: 'Unsaved' }).waitFor()
  const read = () => page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('a.txt')
    return (await handle.getFile()).text()
  })
  return { page, load, button, lines, read }
}

for (const route of ['scratch-pad', 'mermaid', 'code-diff']) {
  test(route + ' preserves file edits when a second tab closes the file after autosave', async (t) => {
    const { page, lines, read } = await fixture(t, route)
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.ok(!await page.evaluate(() => JSON.stringify(localStorage).includes('UNSAVED')))
    const key = 'dev-tools:' + (route === 'mermaid' ? 'mermaid-renderer' : route) + ':draft'
    const before = await page.evaluate(key => localStorage.getItem(key), key)
    assert.ok(before)
    const clean = await page.context().newPage()
    await clean.goto(page.url())
    await clean.locator('.view-lines').getByText('ORIGINAL').first().waitFor()
    // Restoring a file from its handle must not count as an edit or renew the draft.
    await clean.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    assert.equal(await clean.evaluate(key => localStorage.getItem(key), key), before)
    const other = await page.context().newPage()
    await other.goto(page.url())
    await other.locator('.view-lines').getByText('ORIGINAL').first().waitFor()
    await other.locator('.document-tab.is-active .document-tab-close:not(.document-tab-reload)').click()
    await other.evaluate(() => window.dispatchEvent(new Event('pagehide')))
    await clean.locator('.document-tab-reload').waitFor({ state: 'detached' })
    await page.bringToFront()
    await page.getByText(/Another tab changed the file list/).first().waitFor()
    await lines.getByText('UNSAVED').waitFor()
    assert.equal(await read(), 'ORIGINAL')
    await page.locator('.local-file-save button').first().click()
    await page.locator('.local-file-status').filter({ hasText: /^Saved$/ }).waitFor()
    assert.equal(await read(), 'UNSAVED')
    assert.equal(await other.locator('.document-tab-reload').count(), 0)
  })
}

test('Scratch Pad keeps edits when another writer holds the file or commits a same-size change', async (t) => {
  const { page, lines, read } = await fixture(t, 'scratch-pad')
  const save = page.locator('.local-file-save button')
  const other = await page.evaluateHandle(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('a.txt')
    const writer = await handle.createWritable()
    await writer.write('EXTERNAL')
    return writer
  })
  await save.click()
  await page.locator('.toast-message').filter({ hasText: 'A file is being saved' }).waitFor()
  assert.equal(await read(), 'ORIGINAL')
  await other.evaluate((writer) => writer.close())
  await other.dispose()
  await page.evaluate(() => window.dispatchEvent(new Event('focus')))
  await page.getByText('Changed on disk', { exact: true }).first().waitFor()
  await save.click()
  await page.locator('.toast-message').filter({ hasText: 'changed externally' }).waitFor()
  await lines.getByText('UNSAVED').waitFor()
  assert.equal(await read(), 'EXTERNAL')
})

test('Code Diff asks before replacing the current file, including snapshot imports', async (t) => {
  const { page, load, button, lines, read } = await fixture(t, 'code-diff')
  await button('Clear').click()
  await button('Cancel').click()
  await lines.getByText('UNSAVED').waitFor()
  await page.evaluate(() => { window.choice = 'b.txt' })
  await load.click()
  await button('Cancel').click()
  await lines.getByText('UNSAVED').waitFor()
  await page.locator('#code-diff-original-file').setInputFiles({ name: 'c.txt', mimeType: 'text/plain', buffer: Buffer.from('SNAPSHOT') })
  await button('Cancel').click()
  await lines.getByText('UNSAVED').waitFor()
  await load.click()
  await button('Discard and load').click()
  await lines.getByText('SECOND').waitFor()
  await page.getByRole('textbox', { name: 'Original code' }).focus()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.insertText('NEW')
  await button('Save original file').click()
  await page.locator('.local-file-status').filter({ hasText: /^Saved$/ }).waitFor()
  assert.equal(await read(), 'ORIGINAL')
  assert.equal(await page.evaluate(async () => {
    const handle = await (await navigator.storage.getDirectory()).getFileHandle('b.txt')
    return (await handle.getFile()).text()
  }), 'NEW')
})

test('tablet rotation and a failed tool import preserve the same live editor', async (t) => {
  const { page, lines, button, read } = await fixture(t, 'scratch-pad', {
    userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0)', hasTouch: true, viewport: { width: 901, height: 900 },
  })
  await page.setViewportSize({ width: 900, height: 901 })
  await page.getByText('Please use a computer').waitFor()
  assert.ok(!await lines.isVisible())
  await page.setViewportSize({ width: 901, height: 900 })
  await lines.getByText('UNSAVED').waitFor()
  const pattern = '**/UrlCodec-*.js'
  await page.route(pattern, (route) => route.abort())
  await page.locator('[data-tool-path="/url-codec"]').click()
  await page.getByText('Could not load this tool').waitFor()
  await page.unroute(pattern)
  await button('Retry').click()
  await page.getByLabel('Encoding input', { exact: true }).waitFor()
  await page.locator('[data-tool-path="/scratch-pad"]').click()
  await lines.getByText('UNSAVED').waitFor()
  await page.locator('.local-file-save button').click()
  await page.locator('.local-file-status').filter({ hasText: /^Saved$/ }).waitFor()
  assert.equal(await read(), 'UNSAVED')
})
