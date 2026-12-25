import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { chromium, firefox, webkit } from 'playwright'
import { createServer } from 'vite'
import { servePages } from './static-pages.mjs'

const viewport = { width: 1440, height: 900 }
const catalog = JSON.parse(await readFile(new URL('../src/tools/catalog.json', import.meta.url), 'utf8'))
const locale = JSON.parse(await readFile(new URL('../src/locales/en.json', import.meta.url), 'utf8'))
const browserName = process.env.FORGE_BROWSER ?? 'chromium'
const browserType = { chromium, firefox, webkit }[browserName]
assert.ok(browserType, 'FORGE_BROWSER must be chromium, firefox, or webkit')

function trackBrowserErrors(t, page, origin) {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') {
      errors.push(`${page.url()} — ${message.text()}`)
    }
  })
  page.on('response', (response) => {
    if (!response.ok() && response.status() >= 400 && response.url().startsWith(origin)) {
      errors.push(`${response.status()} ${response.url()}`)
    }
  })
  page.on('requestfailed', (request) => {
    const failure = request.failure()?.errorText
    if (!/ERR_ABORTED|NS_BINDING_ABORTED|cancelled/i.test(failure ?? '') && request.url().startsWith(origin)) {
      errors.push(`${failure} ${request.url()}`)
    }
  })
  t.after(() => assert.deepEqual(errors, []))
}

async function replaceEditor(page, locator, value) {
  await locator.focus()
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A')
  await page.keyboard.insertText(value)
}

async function checkMonacoSanitizer(page, directory) {
  const assets = await readdir(join(directory, 'assets'))
  const executable = (await readdir(directory, { recursive: true })).filter((file) => file.endsWith('.js'))
  const sanitizerChunks = []
  for (const file of executable) {
    const source = await readFile(join(directory, file), 'utf8')
    assert.doesNotMatch(source, /DOMPurify\s+3\.4\.17|["'`]3\.4\.17["'`]/, file)
    if (source.includes('SAFE_FOR_TEMPLATES') && source.includes('removeAllHooks')) sanitizerChunks.push(file)
  }
  assert.equal(sanitizerChunks.length, 1, 'Production JS must contain one sanitizer implementation')
  const [purifierPath] = sanitizerChunks
  const purifier = purifierPath.slice('assets/'.length)
  assert.ok(assets.includes(purifier))
  const editorApi = assets.find((file) => /^editor\.api-.*\.js$/.test(file))
  assert.ok((await readFile(join(directory, 'assets', editorApi), 'utf8')).includes(`"./${purifier}"`))
  const monaco = assets.find((file) => /^editor-.*\.js$/.test(file))
  const url = (name) => new URL(
    page.url().startsWith('chrome-extension:') ? `./assets/${name}` : `/tools/assets/${name}`,
    page.url(),
  ).href

  await replaceEditor(page, page.getByRole('textbox', { name: 'JSON input' }), '{"forge":42}')
  const version = await page.evaluate(async ({ monacoUrl, purifyUrl }) => {
    const editorModule = await import(monacoUrl)
    const monaco = Object.values(editorModule).find((value) => value?.editor?.getEditors && value.languages)
    const purifierModule = await import(purifyUrl)
    const purifier = Object.values(purifierModule).find((value) => typeof value?.sanitize === 'function')
    const editor = monaco.editor.getEditors().find((item) => !item.getRawOptions().readOnly)
    const model = editor.getModel()

    // If Monaco uses the shared instance, its hover will call or remove this hook.
    let hookCalls = 0
    const hook = () => { hookCalls++ }
    purifier.addHook('beforeSanitizeElements', hook)
    window.checkForgeSanitizer = () => {
      const duringHover = hookCalls
      const result = purifier.sanitize('<strong>safe fixture</strong><iframe title="inert fixture"></iframe>')
      purifier.removeHook('beforeSanitizeElements', hook)
      return { duringHover, afterSharedSanitize: hookCalls, result }
    }

    monaco.languages.registerHoverProvider(model.getLanguageId(), {
      provideHover(currentModel) {
        if (currentModel !== model) return null
        return { contents: [{
          value: '**Forge sanitizer hover**\n\n[Safe link](https://example.invalid/)\n\n<iframe title="inert fixture"></iframe>',
          supportHtml: true,
        }] }
      },
    })
    editor.setPosition({ lineNumber: 1, column: 4 })
    editor.focus()
    editor.trigger('forge-regression', 'editor.action.showHover', {})
    return purifier.version
  }, { monacoUrl: url(monaco), purifyUrl: url(purifier) })
  assert.equal(version, '3.5.1')
  const hover = page.locator('.monaco-hover').filter({ hasText: 'Forge sanitizer hover' }).last()
  await hover.getByText('Forge sanitizer hover', { exact: true }).waitFor()
  assert.equal(await hover.getByRole('link', { name: 'Safe link' }).getAttribute('href'), 'https://example.invalid/')
  assert.equal(await hover.locator('iframe').count(), 0)
  const isolation = await page.evaluate(() => window.checkForgeSanitizer())
  assert.equal(isolation.duringHover, 0)
  assert.ok(isolation.afterSharedSanitize > 0, 'Monaco must not remove hooks on the shared instance')
  assert.equal(isolation.result, '<strong>safe fixture</strong>')
}

async function checkTools(t, base, browser, production) {
  const page = await browser.newPage({ viewport, reducedMotion: 'reduce' })
  page.setDefaultTimeout(10_000)
  t.after(() => page.close())
  trackBrowserErrors(t, page, base)
  const open = async (path) => { await page.goto(new URL(path ? `${path}/` : '', base).href) }
  const button = (name) => page.getByRole('button', { name, exact: true })

  await t.test('Home, search, Settings, and JSON formatting', async () => {
    const workers = new Set()
    page.on('worker', (worker) => workers.add(worker.url()))
    await open('')
    await button('Settings').click()
    await page.getByRole('dialog', { name: 'Settings' }).waitFor()
    await page.getByRole('radio', { name: 'Light', exact: true }).press('Space')
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
    await page.keyboard.press('Escape')
    await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'hidden' })
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k')
    const search = page.getByRole('dialog')
    for (const query of ['base64', 'Unicode', 'MD5', 'SHA-256']) {
      await search.getByRole('searchbox').fill(query)
      await search.locator('.tool-search-result').getByText('Codec', { exact: true }).waitFor()
    }
    await search.getByRole('searchbox').fill('JSON')
    await page.keyboard.press('Enter')
    await page.waitForURL(/\/tools\/json\/?$/)
    const input = page.getByRole('textbox', { name: 'JSON input' })
    const diagnostics = page.getByRole('button', { name: /^Go to\s*\d+:\d+$/ })
    await replaceEditor(page, input, '{"answer":}')
    await diagnostics.waitFor()
    await button('Clear').click()
    await replaceEditor(page, input, '{"answer":42}')
    await diagnostics.waitFor({ state: 'hidden' })
    await button('Format').click()
    await page.locator('.monaco-editor').last().getByText(/42/).waitFor()
    await page.waitForFunction(() => localStorage.getItem('dev-tools:json-formatter:draft')?.includes('answer'))
    await page.reload()
    await page.locator('.monaco-editor').first().getByText(/42/).waitFor()
    if (production) assert.ok([...workers].some((url) => /\/tools\/assets\/json\.worker-.*\.js$/.test(url)))
  })

  if (production && browserName === 'chromium') {
    await t.test('Monaco hover sanitizes markup with an isolated patched DOMPurify', async () => {
      await open('json')
      await checkMonacoSanitizer(page, 'dist/web')
    })
  }

  await t.test('Scratch Pad keeps Monaco text across tabs', async () => {
    await open('scratch-pad')
    const editor = page.locator('.monaco-editor').first()
    await replaceEditor(page, editor.getByRole('textbox'), 'forge scratch fixture')
    await button('New text').click()
    await page.locator('.document-tab.is-active [role=tab]').press('ArrowLeft')
    await page.getByRole('tab', { name: 'Text 1', selected: true }).waitFor()
    await editor.locator('.view-lines').getByText(/forge.scratch.fixture/).waitFor()
  })

  await t.test('Folder Workspace opens a local fixture in Monaco', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'forge-folder-'))
    t.after(() => rm(folder, { recursive: true, force: true }))
    await writeFile(join(folder, 'fixture.txt'), 'folder file contents')
    await page.addInitScript(() => { window.showDirectoryPicker = undefined })
    await open('folder-workspace')
    await page.locator('input[webkitdirectory]').setInputFiles(folder)
    await page.getByRole('treeitem', { name: 'fixture.txt', exact: true }).click()
    await page.locator('.monaco-editor').getByText('folder file contents', { exact: true }).waitFor()
  })

  await t.test('Code Diff switches from Monaco diff to a unified view', async () => {
    await open('code-diff')
    await replaceEditor(page, page.getByRole('textbox', { name: 'Original code' }), 'old line')
    await replaceEditor(page, page.getByRole('textbox', { name: 'Modified code' }), 'new line')
    const checkFullscreen = async () => {
      await page.locator('.diff-workspace-actions .btn-fullscreen').click()
      const bars = page.locator('.fullscreen-mode .diff-status-bars .editor-status-bar')
      await bars.first().waitFor()
      assert.equal(await bars.count(), 2)
      assert.ok(await bars.evaluateAll((items) => items.every((el) => el.getBoundingClientRect().bottom <= innerHeight)))
      await page.keyboard.press('Escape')
      await page.locator('.fullscreen-mode').waitFor({ state: 'hidden' })
    }
    await page.setViewportSize({ width: 800, height: 800 })
    await checkFullscreen()
    const left = page.locator('.split-view .monaco-diff-editor.side-by-side .editor.original .view-lines')
    await left.click({ position: { x: 25, y: 10 } })
    await page.keyboard.insertText('X')
    await left.getByText(/X/).first().waitFor()
    await button('Unified view').click()
    const unified = page.locator('.unified-view .monaco-diff-editor:not(.side-by-side)')
    await unified.waitFor()
    await unified.locator('.editor.modified .view-lines').getByText(/new.line/).waitFor()
    await checkFullscreen()
    await page.setViewportSize(viewport)
  })

  await t.test('Encode / Decode performs a Base64 round trip', async () => {
    await open('url-codec')
    await page.getByLabel('Encoding input', { exact: true }).fill('Forge')
    await page.getByRole('tab', { name: 'Base64', exact: true }).click()
    await button('Base64 Encode').click()
    assert.equal(await page.getByLabel('Encoding output', { exact: true }).inputValue(), 'Rm9yZ2U=')
    await button('Use result as input').click()
    await page.getByRole('tab', { name: 'Base64', exact: true }).click()
    await button('Base64 Decode').click()
    assert.equal(await page.getByLabel('Encoding output', { exact: true }).inputValue(), 'Forge')
  })

  await t.test('QR Code generates a PNG and decodes it with the worker', async () => {
    await open('qr-code')
    const url = 'https://example.com/forge'
    await page.getByLabel('QR code URL').fill(url)
    await button('Generate QR Code').click()
    const image = page.getByRole('img', { name: 'Generated QR code' })
    await image.waitFor()
    const data = await image.getAttribute('src')
    assert.match(data, /^data:image\/png;base64,/)
    await page.getByLabel('QR code image', { exact: true }).setInputFiles({
      name: 'forge-qr.png', mimeType: 'image/png', buffer: Buffer.from(data.split(',')[1], 'base64'),
    })
    await page.waitForFunction((text) => document.querySelector('#qr-decoded')?.value === text, url)
  })

  await t.test('Mermaid runs its default diagram and Markdown math renderers', async () => {
    const elkRequests = []
    page.on('request', (request) => {
      if (/\/elk-[^/]+\.js$/.test(request.url())) elkRequests.push(request.url())
    })
    await open('mermaid')
    await page.locator('.mermaid-diagram svg').waitFor()
    await replaceEditor(page, page.getByRole('textbox', { name: 'Content editor' }),
      '# Forge preview\n\nMath: $x^2$\n\n<iframe title="inert fixture"></iframe>\n\n```mermaid\nflowchart TD\nA --> B\n```')
    const markdown = page.getByTestId('markdown-preview')
    await markdown.getByRole('heading', { name: 'Forge preview' }).waitFor()
    await markdown.locator('.katex').waitFor()
    await markdown.locator('.mermaid-block svg').waitFor()
    assert.equal(await markdown.locator('iframe').count(), 0)
    const mindmapLayout = page.waitForRequest(/\/cose-bilkent-[^/]+\.(?:js|mjs)(?:\?.*)?$/)
    await replaceEditor(page, page.getByRole('textbox', { name: 'Content editor' }),
      'mindmap\n  root((Forge))\n    Child')
    const diagram = page.locator('.mermaid-diagram svg')
    await diagram.getByText('Child', { exact: true }).waitFor()
    await mindmapLayout
    if (production) {
      assert.deepEqual(elkRequests, [], 'default flowcharts and mindmaps must not request ELK')
      const elkChunk = page.waitForResponse(/\/elk-[^/]+\.js$/)
      await page.locator('.mermaid-code-panel input[type=file]').setInputFiles({
        name: 'elk-fixture.mmd',
        mimeType: 'text/plain',
        buffer: Buffer.from('---\nconfig:\n  layout: elk\n---\nflowchart TD\nA[ELK fixture] --> B'),
      })
      await diagram.getByText('ELK fixture', { exact: true }).waitFor()
      assert.ok((await elkChunk).ok())
    }
  })

  await t.test('Timestamp Converter converts an epoch value', async () => {
    await open('timestamp')
    await page.getByRole('textbox', { name: 'Timestamp', exact: true }).fill('1781253480')
    await page.getByRole('combobox', { name: 'Timestamp unit', exact: true }).selectOption('seconds')
    await page.getByRole('combobox', { name: 'Target time zone' }).first().selectOption('Asia/Shanghai')
    await button('Convert').first().click()
    assert.match(await page.getByLabel('Timestamp conversion result').inputValue(), /2026-06-12.*16:38:00/)
  })

  await t.test('Regex runs a custom pattern in the worker', async () => {
    await open('regex')
    await page.getByRole('textbox', { name: 'Regex Tester' }).fill('forge-[0-9]')
    await page.locator('.regex-input-panel textarea').fill('forge-1 and forge-2')
    await page.locator('.regex-status').getByText('2 matches', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Replace', exact: true }).click()
    await page.getByLabel('Replacement text', { exact: true }).fill('')
    await page.locator('.regex-input-panel textarea').fill('forge-1')
    await page.locator('.regex-text-output').getByText('(empty string)').waitFor()
  })

  await t.test('Lottie shows its sample and pauses playback', async () => {
    await open('lottie')
    await page.locator('.lottie-canvas svg').waitFor()
    await button('Play').click()
    await button('Pause').click()
    await page.getByText('Paused', { exact: true }).first().waitFor()
    await button('Play').click()
    await page.getByText('Playing', { exact: true }).first().waitFor()
  })

  if (production) {
    await t.test('all Pages entries support direct navigation, reload and bookmarks', async (t) => {
      const waitForEntry = async (path, title) => {
        const selector = path === '/' ? page.locator('.home-tool-grid')
          : page.getByRole('heading', { name: locale[title], exact: true })
        await selector.waitFor()
        if (['/json', '/scratch-pad', '/code-diff', '/mermaid'].includes(path)) {
          await page.locator('.monaco-editor').first().waitFor()
        }
        if (path === '/json') {
          // A diagnostic is produced only after Monaco's JSON worker answers.
          const input = page.getByRole('textbox', { name: 'JSON input' })
          const diagnostics = page.getByRole('button', { name: /^Go to\s*\d+:\d+$/ })
          await button('Clear').click()
          await replaceEditor(page, input, '{"incomplete":}')
          await diagnostics.waitFor()
        }
      }
      for (const { path, title } of Object.values(catalog)) {
        await t.test(path, async () => {
          const relative = path.slice(1)
          const url = new URL(relative, base).href
          const canonical = relative ? url + '/' : url
          const response = await page.goto(url)
          assert.equal(response.status(), 200)
          assert.equal(page.url(), canonical)
          const entry = await readFile(`dist/web/${relative ? relative + '/' : ''}index.html`, 'utf8')
          assert.equal(await response.text(), entry)
          await waitForEntry(path, title)
          assert.equal((await page.reload()).status(), 200)
          await waitForEntry(path, title)
        })
      }
      assert.equal((await page.request.get(new URL('missing-route/', base).href)).status(), 404)
      assert.equal((await page.request.get(new URL('assets/missing.js', base).href)).status(), 404)
    })
  }
}

for (const mode of browserName === 'chromium' ? ['production', 'development'] : ['production']) {
  test(`web ${mode} · ${browserName}`, { timeout: 150_000 }, async (t) => {
    const production = mode === 'production'
    const server = production ? await servePages()
      : await createServer({ mode: 'web', server: { host: '127.0.0.1', port: 0, open: false } })
    if ('listen' in server) await server.listen()
    t.after(() => server.close())
    const browser = await browserType.launch()
    t.after(() => browser.close())
    const base = production ? server.url : `http://127.0.0.1:${server.httpServer.address().port}/tools/`
    await checkTools(t, base, browser, production)
  })
}

test('Chrome MV3 starts, loads local Monaco, and preserves a hash route on reload', {
  timeout: 40_000, skip: browserName !== 'chromium',
}, async (t) => {
  const profile = await mkdtemp(join(tmpdir(), 'forge-extension-'))
  const extension = resolve('dist/chrome')
  const context = await chromium.launchPersistentContext(profile, {
    viewport,
    channel: 'chromium',
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  })
  t.after(async () => {
    await context.close()
    await rm(profile, { force: true, recursive: true })
  })
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
  const url = new URL('index.html#/json', worker.url()).href
  const page = await context.newPage()
  trackBrowserErrors(t, page, new URL('.', url).href)
  await page.goto(url)
  await page.getByRole('heading', { name: 'JSON Format' }).waitFor()
  await page.locator('.monaco-editor').first().waitFor()
  await page.reload()
  await page.getByRole('heading', { name: 'JSON Format' }).waitFor()
  await page.locator('.monaco-editor').first().waitFor()
  await checkMonacoSanitizer(page, extension)
  assert.equal(new URL(page.url()).hash, '#/json')
})

test('Scratch Pad releases closed models and retries a full draft store before leaving', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  await page.goto(server.url + 'scratch-pad/')
  const input = page.locator('.scratch-pad .monaco-editor').first().getByRole('textbox')
  await replaceEditor(page, input, 'base document')
  const asset = (await readdir('dist/web/assets')).find((file) => /^editor-.*\.js$/.test(file))
  await page.evaluate(async (asset) => {
    const module = await import('/tools/assets/' + asset)
    const { editor } = Object.values(module).find((entry) => entry?.editor?.getModels && entry.languages)
    window.scratchModelCount = () => editor.getModels().filter((model) => model.uri.path.startsWith('/scratch/')).length
  }, asset)
  for (let i = 0; i < 3; i++) {
    await page.getByRole('button', { name: 'New text' }).click()
    await page.waitForFunction(() => window.scratchModelCount() === 2)
    await page.locator('.scratch-pad .document-tab.is-active .document-tab-close').click()
    await page.waitForFunction(() => window.scratchModelCount() === 1)
    await page.locator('[data-tool-path="/json"]').click()
    await page.getByRole('textbox', { name: 'JSON input' }).waitFor()
    await page.locator('[data-tool-path="/scratch-pad"]').click()
    await page.locator('.scratch-pad .view-lines').getByText(/base.document/).waitFor()
  }

  const key = 'dev-tools:scratch-pad:draft'
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  // Exercise the failure path when no alternate store is available.
  await page.evaluate(() => Object.defineProperty(window, 'indexedDB', { value: undefined }))
  await fillLocalStorage(page)
  const latest = 'updated draft '.repeat(200)
  await replaceEditor(page, input, latest)
  await page.locator('.toast-message').filter({ hasText: 'Failed to save the draft' }).waitFor()
  const leave = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  assert.equal(await leave(), false)
  assert.ok(await page.evaluate((key) => localStorage.getItem(key).includes('base document'), key))
  await page.evaluate(() => localStorage.removeItem('padding'))
  assert.equal(await leave(), true)
  assert.equal(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).value.documents[0].panes[0].content, key), latest)
})

async function fillLocalStorage(page) {
  await page.evaluate(() => {
    // Leave 1–2 KiB for settings and the small fallback reference.
    let used = 0
    for (let size = 8 * 1024 * 1024; size >= 1024; size /= 2) {
      try {
        localStorage.setItem('padding', 'x'.repeat(used + size))
        used += size
      } catch (error) {
        if (error.name !== 'QuotaExceededError') throw error
      }
    }
    localStorage.setItem('padding', 'x'.repeat(used - 1024))
  })
}

async function readLargeDraft(page, key, id) {
  return page.evaluate(async ([key, id]) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('dev-tools:large-drafts')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      return await new Promise((resolve, reject) => {
        const read = db.transaction('drafts').objectStore('drafts').get([key, id])
        read.onsuccess = () => resolve(read.result?.serialized)
        read.onerror = () => reject(read.error)
      })
    } finally {
      db.close()
    }
  }, [key, id])
}

async function abortNextDraftDelete(page) {
  await page.evaluate(() => {
    window.abortedDraftDelete = false
    const remove = IDBObjectStore.prototype.delete
    IDBObjectStore.prototype.delete = function (...args) {
      const request = remove.apply(this, args)
      if (this.name === 'drafts') {
        IDBObjectStore.prototype.delete = remove
        request.onsuccess = () => { this.transaction.abort(); window.abortedDraftDelete = true }
      }
      return request
    }
  })
}

test('clearing removes retired draft bodies after failed cleanup and reload', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(10_000)
  const key = 'dev-tools:scratch-pad:draft'
  const reference = key + ':indexedDB'
  const input = page.locator('.scratch-pad .monaco-editor').first().getByRole('textbox')
  await page.goto(server.url + 'scratch-pad/')
  await input.waitFor()
  await fillLocalStorage(page)
  const ids = []
  for (const text of ['first', 'second']) {
    await replaceEditor(page, input, text + '\n' + 'x'.repeat(8192))
    await page.waitForFunction(([key, ids]) => {
      const id = JSON.parse(localStorage.getItem(key))?.id
      return id && !ids.includes(id)
    }, [reference, ids])
    if (ids.length) await page.waitForFunction(() => window.abortedDraftDelete)
    ids.push(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).id, reference))
    await abortNextDraftDelete(page)
  }
  await replaceEditor(page, input, 'small')
  await page.waitForFunction(() => window.abortedDraftDelete)
  await page.reload()
  await page.locator('.scratch-pad .view-lines').getByText('small').waitFor()
  for (const id of ids) assert.ok(await readLargeDraft(page, key, id))
  const clear = async () => {
    const button = page.getByRole('button', { name: 'Clear saved draft' })
    if (!await button.isVisible()) await page.getByRole('button', { name: 'Editor options' }).click()
    await button.click()
  }
  await page.evaluate(() => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined }))
  await clear()
  await page.locator('.toast-message').filter({ hasText: 'Couldn’t clear' }).waitFor()
  assert.match(await page.evaluate(key => localStorage.getItem(key), key), /small/)
  await page.reload()
  await page.locator('.scratch-pad .view-lines').getByText('small').waitFor()
  await abortNextDraftDelete(page)
  await clear()
  await page.locator('.toast-message').filter({ hasText: 'Couldn’t clear' }).waitFor()
  assert.match(await page.evaluate(key => localStorage.getItem(key), key), /small/)
  for (const id of ids) assert.ok(await readLargeDraft(page, key, id))
  await clear()
  await page.locator('.toast-message').filter({ hasText: 'Saved draft cleared' }).waitFor()
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), null)
  for (const id of ids) assert.equal(await readLargeDraft(page, key, id), undefined)
})

test('delayed clear preserves a newer IndexedDB draft published by another tab', { timeout: 35_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport })
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  const other = await context.newPage()
  const key = 'dev-tools:scratch-pad:draft'
  const reference = key + ':indexedDB'
  const url = server.url + 'scratch-pad/'
  const input = tab => tab.locator('.scratch-pad .monaco-editor').first().getByRole('textbox')
  await page.goto(url)
  await input(page).waitFor()
  await fillLocalStorage(page)
  await replaceEditor(page, input(page), 'old\n' + 'a'.repeat(8192))
  await page.waitForFunction(key => localStorage.getItem(key), reference)
  const original = await page.evaluate(key => localStorage.getItem(key), reference)
  await other.goto(url)
  await other.locator('.scratch-pad .view-lines').getByText('old').waitFor()
  await page.evaluate(() => {
    const open = IDBFactory.prototype.open
    IDBFactory.prototype.open = function (...args) {
      const request = open.apply(this, args)
      if (args[0] === 'dev-tools:large-drafts') {
        IDBFactory.prototype.open = open
        request.addEventListener('success', event => {
          event.stopImmediatePropagation()
          window.resumeClear = () => request.onsuccess(event)
        })
      }
      return request
    }
  })
  await page.getByRole('button', { name: 'Editor options' }).click()
  await page.getByRole('button', { name: 'Clear saved draft' }).click()
  await page.waitForFunction(() => !!window.resumeClear)
  await replaceEditor(other, input(other), 'newer\n' + 'b'.repeat(8192))
  await other.waitForFunction(([key, old]) => localStorage.getItem(key) !== old, [reference, original])
  const updated = await other.evaluate(key => localStorage.getItem(key), reference)
  await page.evaluate(() => window.resumeClear())
  await page.locator('.toast-message').filter({ hasText: 'Couldn’t clear' }).waitFor()
  assert.equal(await page.evaluate(key => localStorage.getItem(key), reference), updated)
  assert.match(await readLargeDraft(page, key, JSON.parse(updated).id), /newer/)
  await page.reload()
  await page.locator('.scratch-pad .view-lines').getByText('newer').waitFor()
})

test('expiry in a second tab keeps pending edits for local and IndexedDB drafts', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const key = 'dev-tools:scratch-pad:draft'
  for (const large of [false, true]) {
    const context = await browser.newContext({ viewport })
    context.setDefaultTimeout(10_000)
    const page = await context.newPage()
    const other = await context.newPage()
    const url = server.url + 'scratch-pad/'
    const storageKey = large ? key + ':indexedDB' : key
    const input = page.locator('.scratch-pad .monaco-editor').first().getByRole('textbox')
    const suffix = large ? '\n' + 'a'.repeat(8192) : ''
    await page.goto(url)
    if (large) await fillLocalStorage(page)
    await replaceEditor(page, input, 'previous' + suffix)
    await page.waitForFunction(key => localStorage.getItem(key), storageKey)
    await other.goto(url)
    await other.locator('.scratch-pad .view-lines').getByText('previous').waitFor()
    await page.bringToFront()
    const expires = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).expiresAt, storageKey)
    for (const tab of [page, other]) await tab.clock.setFixedTime(new Date(expires + 1000))
    await page.evaluate(key => {
      window.addEventListener('storage', event => {
        if (event.key === key && event.newValue === null) window.expiredDraft = true
      })
    }, storageKey)
    await replaceEditor(page, input, 'pending' + suffix)
    await other.evaluate(() => window.dispatchEvent(new Event('focus')))
    await page.waitForFunction(key => window.expiredDraft && localStorage.getItem(key), storageKey)
    await page.reload()
    await page.locator('.scratch-pad .view-lines').getByText('pending').waitFor()
    await context.close()
  }
})

test('large drafts survive quota, tab sync, refresh, disabled autosave and clearing', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const context = await browser.newContext({ viewport })
  context.setDefaultTimeout(10_000)
  const page = await context.newPage()
  const other = await context.newPage()
  const url = server.url + 'scratch-pad/'
  const key = 'dev-tools:scratch-pad:draft'
  const reference = key + ':indexedDB'
  const settings = 'dev-tools:draft-retention-days'
  const editor = page.locator('.scratch-pad .monaco-editor').first()
  const input = editor.getByRole('textbox')
  const lines = (tab) => tab.locator('.scratch-pad .view-lines')
  await page.goto(url)
  await replaceEditor(page, input, 'original')
  await page.waitForFunction((key) => localStorage.getItem(key)?.includes('original'), key)
  await other.goto(url)
  await lines(other).getByText('original').waitFor()
  await fillLocalStorage(page)
  await replaceEditor(page, input, 'firstVersion\n' + 'a'.repeat(8192))
  await page.waitForFunction((key) => localStorage.getItem(key), reference)
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), key), null)
  await lines(other).getByText('firstVersion').waitFor()
  const first = await page.evaluate((key) => localStorage.getItem(key), reference)
  await replaceEditor(page, input, 'secondVersion\n' + 'a'.repeat(8192))
  await lines(other).getByText('secondVersion').waitFor()
  const second = await page.evaluate((key) => localStorage.getItem(key), reference)
  assert.notEqual(first, second)
  await other.close()

  await page.evaluate((settings) => localStorage.setItem(settings, JSON.stringify({ enabled: false, days: 7 })), settings)
  await page.reload()
  await lines(page).getByText('secondVersion').waitFor()
  await replaceEditor(page, input, 'private')
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), reference), second)
  await page.evaluate((settings) => localStorage.removeItem(settings), settings)
  await page.reload()
  await lines(page).getByText('secondVersion').waitFor()

  await page.getByRole('button', { name: 'Editor options' }).click()
  const clear = page.getByRole('button', { name: 'Clear saved draft' })
  const { id } = JSON.parse(second)
  await abortNextDraftDelete(page)
  await clear.click()
  await page.locator('.toast-message').filter({ hasText: 'Couldn’t clear the saved draft' }).waitFor()
  assert.equal(await page.locator('.toast-success').count(), 0)
  assert.equal(await page.evaluate(key => localStorage.getItem(key), reference), second)
  assert.match(await readLargeDraft(page, key, id), /secondVersion/)
  await page.locator('.toast-error .toast-dismiss').click()
  if (!await clear.isVisible()) await page.getByRole('button', { name: 'Editor options' }).click()
  await clear.click()
  await page.locator('.toast-message').filter({ hasText: 'Saved draft cleared' }).waitFor()
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), reference), null)
  assert.equal(await readLargeDraft(page, key, id), undefined)
  await lines(page).getByText('secondVersion').waitFor()
  await page.keyboard.press('Escape')
  await replaceEditor(page, input, 'thirdVersion\n' + 'c'.repeat(8192))
  await page.waitForFunction((key) => localStorage.getItem(key), reference)
  await page.evaluate(() => localStorage.removeItem('padding'))
  await replaceEditor(page, input, 'small again')
  await page.waitForFunction(([key, ref]) => localStorage.getItem(key)?.includes('small again') && !localStorage.getItem(ref), [key, reference])
  await page.reload()
  await lines(page).getByText(/small.again/).waitFor()
  assert.equal(await page.locator('.toast-error').count(), 0)
})

test('large drafts exclude local file text, support retry and expire on the next visit', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(12_000)
  const key = 'dev-tools:scratch-pad:draft'
  const reference = key + ':indexedDB'
  await page.goto(server.url + 'scratch-pad/')
  const editor = page.locator('.scratch-pad .monaco-editor').first()
  await editor.waitFor()
  await fillLocalStorage(page)
  await replaceEditor(page, editor.getByRole('textbox'), 'memory document\n' + 'x'.repeat(8192))
  await page.waitForFunction((key) => localStorage.getItem(key), reference)
  const first = await page.evaluate((key) => localStorage.getItem(key), reference)
  await page.locator('.scratch-pad input[type=file]').first().setInputFiles({
    name: 'fixture.txt', mimeType: 'text/plain', buffer: Buffer.from('FILE_BODY'),
  })
  await editor.locator('.view-lines').getByText('FILE_BODY').waitFor()
  await page.waitForFunction(([key, first]) => localStorage.getItem(key) !== first, [reference, first])
  const id = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).id, reference)
  const stored = await readLargeDraft(page, key, id)
  assert.match(stored, /memory document/)
  assert.match(stored, /fixture.txt/)
  assert.doesNotMatch(stored, /FILE_BODY/)

  await page.addInitScript(() => {
    if (!sessionStorage.getItem('block-drafts')) return
    const original = window.indexedDB
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined })
    window.restoreDraftStorage = () => Object.defineProperty(window, 'indexedDB', { configurable: true, value: original })
  })
  await page.evaluate(() => sessionStorage.setItem('block-drafts', 'once'))
  await page.reload()
  await page.getByText('Could not read the saved draft. Try again.').waitFor()
  assert.equal(await editor.count(), 0)
  await page.getByRole('button', { name: 'Use without saving' }).click()
  await page.getByText(/Temporary mode/).waitFor()
  await replaceEditor(page, editor.getByRole('textbox'), 'temporary')
  await page.getByRole('button', { name: 'Editor options' }).click()
  assert.equal(await page.getByRole('button', { name: 'Clear saved draft' }).count(), 0)
  await page.keyboard.press('Escape')
  await page.evaluate(() => { window.restoreDraftStorage(); window.dispatchEvent(new Event('pagehide')) })
  assert.equal(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), false)
  assert.equal(await page.evaluate(key => localStorage.getItem(key), key), null)
  assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).id, reference), id)
  assert.equal(await readLargeDraft(page, key, id), stored)
  page.once('dialog', dialog => dialog.accept())
  await page.reload()
  await page.getByText('Could not read the saved draft. Try again.').waitFor()
  await page.evaluate(() => { window.restoreDraftStorage(); sessionStorage.removeItem('block-drafts') })
  await page.getByRole('button', { name: 'Retry' }).click()
  await editor.waitFor()
  const restored = await page.evaluate((key) => localStorage.getItem(key), reference)
  await page.getByRole('tab', { name: 'Text 1' }).click()
  await editor.locator('.view-lines').getByText(/memory.document/).waitFor()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.waitForFunction(([key, previous]) => localStorage.getItem(key) !== previous, [reference, restored])
  const expiresAt = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).expiresAt, reference)
  await page.clock.setFixedTime(new Date(expiresAt + 1000))
  await page.reload()
  await editor.waitFor()
  assert.equal(await page.evaluate((key) => localStorage.getItem(key), reference), null)
  assert.equal(await page.getByRole('tab', { name: 'fixture.txt' }).count(), 0)
})

test('an aborted large draft or failed handoff keeps the previous draft and retries the pending edit', { timeout: 45_000, skip: browserName !== 'chromium' }, async (t) => {
  const server = await servePages()
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport })
  page.setDefaultTimeout(10_000)
  const key = 'dev-tools:scratch-pad:draft'
  const reference = key + ':indexedDB'
  await page.goto(server.url + 'scratch-pad/')
  const editor = page.locator('.scratch-pad .monaco-editor').first()
  await replaceEditor(page, editor.getByRole('textbox'), 'previous')
  await page.waitForFunction((key) => localStorage.getItem(key)?.includes('previous'), key)
  await fillLocalStorage(page)
  await page.evaluate((key) => {
    const add = IDBObjectStore.prototype.add
    IDBObjectStore.prototype.add = function (...args) {
      const request = add.apply(this, args)
      if (this.name === 'drafts') {
        IDBObjectStore.prototype.add = add
        request.onsuccess = () => this.transaction.abort()
      }
      return request
    }
    const remove = Storage.prototype.removeItem
    Storage.prototype.removeItem = function (entry) {
      if (entry === key) {
        Storage.prototype.removeItem = remove
        window.refusedRemoval = true
        throw new DOMException('Denied', 'SecurityError')
      }
      return remove.call(this, entry)
    }
  }, key)
  await replaceEditor(page, editor.getByRole('textbox'), 'pending\n' + 'x'.repeat(8192))
  await page.locator('.toast-message').filter({ hasText: 'Failed to save the draft' }).waitFor()
  const checkPrevious = async () => {
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), reference), null)
    assert.ok(await page.evaluate((key) => localStorage.getItem(key).includes('previous'), key))
  }
  await checkPrevious()
  assert.equal(await page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true }))), false)
  await page.waitForFunction(() => window.refusedRemoval)
  await checkPrevious()
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.waitForFunction((key) => localStorage.getItem(key), reference)
  await page.reload()
  await editor.locator('.view-lines').getByText('pending').waitFor()
})
