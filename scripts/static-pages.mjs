import { once } from 'node:events'
import { readFile, stat } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, resolve, sep } from 'node:path'

const contentTypes = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

// Serve physical directory entries under the Pages project path, without an SPA fallback.
export async function servePages(directory = 'dist/web') {
  const root = resolve(directory)
  const server = createServer(async (request, response) => {
    try {
      const { pathname, search } = new URL(request.url, 'http://127.0.0.1')
      if (!pathname.startsWith('/tools/')) throw new Error('Outside project')
      let file = resolve(root, decodeURIComponent(pathname.slice('/tools/'.length)))
      if (file !== root && !file.startsWith(root + sep)) throw new Error('Outside build output')
      if ((await stat(file)).isDirectory()) {
        if (!pathname.endsWith('/')) {
          response.writeHead(301, { Location: pathname + '/' + search }).end()
          return
        }
        file = resolve(file, 'index.html')
      }
      const contents = await readFile(file)
      response.writeHead(200, {
        'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
      }).end(contents)
    } catch {
      response.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found')
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { url: `http://127.0.0.1:${server.address().port}/tools/`, close: () => server.close() }
}
