/// <reference types="vite/client" />
import katexCss from 'katex/dist/katex.min.css?raw'

const fonts = import.meta.glob<string>('/node_modules/katex/dist/fonts/*.woff2', {
  eager: true,
  import: 'default',
  query: '?inline',
})

export const katexExportStyles = katexCss.replace(/src:url\((fonts\/[^)]+\.woff2)\)[^}]+/g, (_match, path: string) => {
  const font = fonts[`/node_modules/katex/dist/${path}`]
  return `src:url("${font}") format("woff2")`
})
