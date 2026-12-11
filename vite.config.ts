/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import purgecss from '@fullhuman/postcss-purgecss'
import react from '@vitejs/plugin-react'
import { transform as transformCss } from 'lightningcss'
import { build, type OutputBundle, type OutputChunk } from 'rolldown'
import { defineConfig, normalizePath, type Plugin } from 'vite'

type BuildTarget = 'web' | 'chrome'

const chromeDir = fileURLToPath(new URL('./chrome/', import.meta.url))
const packageJsonPath = fileURLToPath(new URL('./package.json', import.meta.url))
const toolCatalogPath = fileURLToPath(new URL('./src/tools/catalog.json', import.meta.url))
const workbenchPath = normalizePath(fileURLToPath(new URL('./src/Workbench.tsx', import.meta.url)))
const editorRuntimePath = normalizePath(fileURLToPath(new URL('./src/monaco/runtime.ts', import.meta.url)))
const routePreloadsPath = fileURLToPath(new URL('./src/routePreloads.ts', import.meta.url))
const srcDir = normalizePath(fileURLToPath(new URL('./src/', import.meta.url)))
// These tools automatically open Monaco on every direct visit.
const preloadedTools = {
  json: 'JsonFormatter',
  scratchPad: 'ScratchPad',
  codeDiff: 'CodeDiff',
}
const indexPath = normalizePath(fileURLToPath(new URL('./index.html', import.meta.url)))
const mainPath = `${srcDir}main.tsx`
const webBase = '/tools/'
const webEntryFileName = 'assets/forge-entry-[hash].js'
const routePreloadMarker = '<!-- tool route preloads -->'
const criticalStylesLink = '<link rel="stylesheet" href="/src/styles/critical.css" />'
const criticalStylesPath = `${srcDir}styles/critical.css`

/** Chrome target 需要复制到产物根目录的扩展专属文件 */
const chromeExtensionFiles = ['manifest.json', 'background.js', 'icon.png'] as const

const resolveTarget = (mode: string): BuildTarget => (mode === 'chrome' ? 'chrome' : 'web')

const collectStaticAssets = (bundle: OutputBundle, chunk: OutputChunk, scripts: Set<string>, styles: Set<string>) => {
  if (scripts.has(chunk.fileName)) return
  scripts.add(chunk.fileName)
  chunk.viteMetadata?.importedCss.forEach((file) => styles.add(file))
  for (const file of chunk.imports) {
    const dependency = bundle[file]
    if (dependency?.type === 'chunk') collectStaticAssets(bundle, dependency, scripts, styles)
  }
}

const preloadMarkup = (scripts: Set<string>, styles: Set<string>, lowPriority = false) => [
  ...Array.from(styles, (file) => `<link rel="preload" as="style" crossorigin href="${webBase}${file}">`),
  ...Array.from(scripts, (file) => `<link rel="modulepreload" crossorigin${lowPriority ? ' fetchpriority="low"' : ''} href="${webBase}${file}">`),
]

const preloadTemplate = (id: string, links: string[]) => [
  `<template id="${id}">`,
  ...links.map((link) => `  ${link}`),
  '</template>',
]

/** GitHub Pages 没有 history fallback，为每个工具路径输出可直接访问的入口。 */
const webRouteEntries = (): Plugin => ({
  name: 'web-route-entries',
  apply: 'build',
  transformIndexHtml: {
    order: 'pre',
    handler(html) {
      if (!html.includes(criticalStylesLink)) throw new Error('Web build requires the critical stylesheet in index.html')
      return html.replace(criticalStylesLink, '<style>@import "/src/styles/critical.css";</style>')
    },
  },
  generateBundle: {
    order: 'post',
    async handler(_options, bundle) {
      const index = bundle['index.html']
      if (!index || index.type !== 'asset') {
        this.error('Web route entries require a built index.html')
      }

      const chunks = Object.values(bundle).filter((output) => output.type === 'chunk')
      // Vite can omit the HTML facade when it only imports the app entry.
      const entry = chunks.find((chunk) => chunk.moduleIds.includes(mainPath))
      const workbench = chunks.find((chunk) => chunk.moduleIds.includes(workbenchPath))
      if (!entry) this.error('Route preloads require the app entry chunk')
      if (!workbench) this.error('Route preloads require the workbench chunk')

      const knownScripts = new Set<string>()
      const knownStyles = new Set<string>()
      collectStaticAssets(bundle, entry, knownScripts, knownStyles)
      const newPreloads = (chunk: OutputChunk, scriptsOnly = false) => {
        const scripts = new Set<string>()
        const styles = new Set<string>()
        collectStaticAssets(bundle, chunk, scripts, styles)
        knownScripts.forEach((file) => scripts.delete(file))
        knownStyles.forEach((file) => styles.delete(file))
        return preloadMarkup(scripts, scriptsOnly ? new Set<string>() : styles, scriptsOnly)
      }
      const workbenchHints = preloadTemplate('workbench-route-preloads', newPreloads(workbench))
      collectStaticAssets(bundle, workbench, knownScripts, knownStyles)
      const editorRuntime = chunks.find((chunk) => chunk.moduleIds.includes(editorRuntimePath))
      if (!editorRuntime) this.error('Route preloads require the editor runtime chunk')
      const editorHints = preloadTemplate('editor-route-preloads', newPreloads(editorRuntime, true))
      const routeHints = new Map<string, string[]>()
      for (const [id, page] of Object.entries(preloadedTools)) {
        const chunk = chunks.find((output) => output.moduleIds.includes(`${srcDir}pages/${page}.tsx`))
        if (!chunk) this.error(`Route preloads require the ${page} chunk`)
        const hints = preloadTemplate('tool-route-preloads', newPreloads(chunk))
        routeHints.set(id, [...hints, ...editorHints])
      }
      const indexHtml = index.source.toString()
      const criticalStyle = indexHtml.match(/<style>([\s\S]*?)<\/style>/)
      if (!criticalStyle) this.error('Web build requires inline critical CSS')
      const { code: criticalCss } = transformCss({
        filename: criticalStylesPath,
        code: Buffer.from(criticalStyle[1]),
        minify: true,
      })
      const html = indexHtml.replace(criticalStyle[0], () => `<style>${criticalCss.toString().trim()}</style>`).replace(/<link rel="stylesheet"[^>]*>/g, (link) => (
        link.replace('rel="stylesheet"', `rel="preload" as="style" onload="this.onload=null;this.rel='stylesheet'"`)
        + `\n    <noscript>${link}</noscript>`
      ))
      if (!html.includes(routePreloadMarker)) this.error('Web route preloads require a marker in index.html')

      // Run the same device check as App before the browser needs to fetch the app entry.
      // The hint links stay inert inside the template until the check succeeds.
      const { output: [preloadScript] } = await build({
        input: routePreloadsPath,
        write: false,
        output: { format: 'iife', minify: true },
        transform: { target: 'es2020' },
      })
      if (preloadScript.type !== 'chunk') this.error('Expected an inline route preload script')
      const routeHtml = (additionalHints: string[] = []) => html.replace(routePreloadMarker, () => [
        ...workbenchHints,
        ...additionalHints,
        `<script>${preloadScript.code.trim()}</script>`,
      ].join('\n    '))
      index.source = routeHtml()

      const catalog = JSON.parse(readFileSync(toolCatalogPath, 'utf8')) as Record<string, { path: string }>
      for (const [id, { path }] of Object.entries(catalog)) {
        if (path === '/') continue
        const hints = routeHints.get(id)
        this.emitFile({
          type: 'asset',
          fileName: `${path.slice(1)}/index.html`,
          source: hints ? routeHtml(hints) : index.source,
        })
      }
    },
  },
})

const purgeAppCss = () => {
  const plugin = purgecss({
    content: [indexPath, `${srcDir}**/*.{ts,tsx,json}`],
    skippedContentGlobs: ['**/*.test.*', '**/__tests__/**', '**/src/test/**'],
    defaultExtractor: (content) => content.match(/[\w-]+/g) ?? [],
    dependencies: false,
    dynamicAttributes: ['data-theme'],
    safelist: [
      /^home-tool-/, /^layout-/, /^toast-(success|error|info)$/, /^tool-icon-(settings|qr)$/,
      /^(code-diff|folder-workspace|json-document|mermaid-document|scratch)-tab(-button|-close)?$/,
      // Selectors targeting DOM injected by Monaco.
      'context-view', 'monaco-component', 'workbench-hover-container', 'workbench-hover', 'compact',
    ],
  })
  if (!('postcssPlugin' in plugin) || !plugin.OnceExit) throw new Error('Expected a PurgeCSS PostCSS plugin')
  const onceExit = plugin.OnceExit
  return {
    ...plugin,
    OnceExit(...[root, helpers]: Parameters<typeof onceExit>) {
      const file = normalizePath(root.source?.input.file ?? '').split('?')[0]
      // Markdown HTML and vendor styles contain selectors supplied by third-party renderers.
      if (file === indexPath || (
        file.startsWith(srcDir) && file !== `${srcDir}styles/markdownPreview.css`
      )) return onceExit(root, helpers)
    },
  }
}

/**
 * 把 chrome/ 下的扩展专属文件写进 Chrome 产物根目录。
 * 这些文件不放在共享 public/，避免 Web 构建也发布扩展清单和后台脚本。
 * manifest.json 的版本号统一取自 package.json，避免两处手动同步。
 */
const chromeExtensionAssets = (): Plugin => ({
  name: 'chrome-extension-assets',
  apply: 'build',
  generateBundle() {
    const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8')) as { version: string }

    for (const fileName of chromeExtensionFiles) {
      const file = readFileSync(`${chromeDir}${fileName}`)
      const source = fileName === 'manifest.json'
        ? `${JSON.stringify({ ...JSON.parse(file.toString('utf8')), version }, null, 2)}\n`
        : file

      this.emitFile({ type: 'asset', fileName, source })
    }
  },
})

export default defineConfig(({ mode, command }) => {
  const target = resolveTarget(mode)
  const isChrome = target === 'chrome'

  return {
    // Web 版部署在 GitHub Pages 的 /tools/ 子路径下；
    // 扩展页由 chrome-extension:// 加载，必须使用相对资源路径。
    base: isChrome ? './' : webBase,
    plugins: [react(), ...(isChrome ? [chromeExtensionAssets()] : [webRouteEntries()])],
    css: command === 'build' ? { postcss: { plugins: [purgeAppCss()] } } : undefined,
    resolve: {
      // 平台差异集中在 alias 选定的适配模块里，业务代码不感知运行环境。
      alias: [
        { find: '@platform', replacement: fileURLToPath(new URL(`./src/platform/${target}.tsx`, import.meta.url)) },
        { find: '@monaco-setup', replacement: fileURLToPath(new URL(`./src/monaco/${target}.ts`, import.meta.url)) },
        // Monaco 0.58 bundles its own sanitizer. Use the maintained DOMPurify package for its ESM build.
        {
          find: './dompurify/dompurify.js',
          replacement: fileURLToPath(new URL('./src/monaco/domPurify.ts', import.meta.url)),
        },
      ],
    },
    build: {
      // 两个 target 使用独立输出目录，避免产物互相覆盖或残留。
      outDir: isChrome ? 'dist/chrome' : 'dist/web',
      license: { fileName: 'licenses/third-party.md' },
      sourcemap: false,
      cssCodeSplit: true,
      modulePreload: isChrome ? true : {
        // The document has already loaded the entry before any dynamic import runs.
        // Avoid preloading it again through route chunks that import shared entry code.
        resolveDependencies: (_file, dependencies, { hostType }) => hostType === 'js'
          ? dependencies.filter((file) => !file.startsWith('assets/forge-entry-'))
          : dependencies,
      },
      rolldownOptions: {
        output: {
          ...(isChrome ? {} : { entryFileNames: webEntryFileName }),
          codeSplitting: {
            groups: [{
              name: 'lottie-player',
              test: /\/node_modules\/lottie-web\//,
              includeDependenciesRecursively: false,
            }],
          },
        },
      },
    },
    server: {
      port: 3000,
      open: true,
    },
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      css: true,
    },
  }
})
