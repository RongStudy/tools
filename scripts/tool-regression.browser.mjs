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
