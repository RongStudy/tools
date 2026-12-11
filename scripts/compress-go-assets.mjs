import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, extname, join } from 'node:path'
import { gzipSync } from 'node:zlib'

const site = fileURLToPath(new URL('../go/internal/web/static/site/', import.meta.url))
const compressed = join(site, '.gzip')
const extensions = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.md', '.ttf'])

// Keep the original representations for clients that request identity encoding.
await rm(compressed, { recursive: true, force: true })
for (const entry of await readdir(site, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !extensions.has(extname(entry.name))) continue
  const source = join(entry.parentPath, entry.name)
  const data = await readFile(source)
  const gzip = gzipSync(data, { level: 9 })
  if (gzip.length >= data.length) continue
  const target = join(compressed, source.slice(site.length))
  await mkdir(dirname(target), { recursive: true })
  await writeFile(target, gzip)
}
