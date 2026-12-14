import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { assessMonitoring, type MonitoringReport } from '../shared/monitor.ts'
import type { Snapshot } from '../shared/snapshot.ts'
import { STALE } from '../shared/snapshot.ts'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
}

function representation(body: Buffer, mime: string, cache: string) {
  const etag = 'W/"' + createHash('sha256').update(body).digest('hex').slice(0, 24) + '"'
  const compressed =
    body.length > 1024 && /text|svg|json/.test(mime) ? gzipSync(body, { level: 5 }) : null
  return (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', cache)
    res.setHeader('Vary', 'Accept-Encoding')
    res.setHeader('ETag', etag)
    res.setHeader('Content-Type', mime)
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304)
      res.end()
      return
    }
    const useGzip = compressed && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')
    if (useGzip) res.setHeader('Content-Encoding', 'gzip')
    const payload = useGzip ? compressed : body
    res.setHeader('Content-Length', payload.byteLength)
    res.end(req.method === 'HEAD' ? undefined : payload)
  }
}
// Resolve social metadata once from operator configuration. The request Host
// header is untrusted and may refer to a proxy or container port.
function absolutePreviews(html: string, address: string) {
  const url = new URL(address)
  if (!['https:', 'http:'].includes(url.protocol) || url.href !== url.origin + '/')
    throw new Error('VOLTZ_SITE_URL must be a root HTTP or HTTPS URL.')
  return html
    .replaceAll('content="/voltz-preview.png"', 'content="' + url.href + 'voltz-preview.png"')
    .replace('property="og:url" content="/"', 'property="og:url" content="' + url.href + '"')
}

export async function staticSite(root: string, siteURL?: string) {
  const files = new Map<string, ReturnType<typeof representation>>()
  for (const name of await readdir(root, { recursive: true })) {
    const mime = types[path.extname(name)]
    if (!mime) continue
    const cache = name.startsWith('assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'
    let bytes = await readFile(path.join(root, name))
    if (name === 'index.html' && siteURL)
      bytes = Buffer.from(absolutePreviews(bytes.toString(), siteURL))
    files.set('/' + name, representation(bytes, mime, cache))
  }
  const main = files.get('/index.html')
  if (!main) throw new Error('Missing build. Run npm run build first.')
  files.set('/', main)
  return (req: IncomingMessage, res: ServerResponse) => {
    const render = files.get((req.url || '/').split('?')[0])
    if (!render) {
      res.writeHead(404)
      res.end('Not found')
      return
    }
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
    )
    render(req, res)
  }
}

export function handler(
  get: () => Snapshot,
  site: (req: IncomingMessage, res: ServerResponse) => unknown,
  readiness: () => MonitoringReport = () => assessMonitoring(get(), { now: Date.now() }),
) {
  let prev: Snapshot | undefined
  let snapshot: ReturnType<typeof representation>
  return (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-DNS-Prefetch-Control', 'off')
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()')
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' })
      res.end()
      return
    }
    const pathname = req.url?.split('?')[0]
    if (pathname === '/api/snapshot' || pathname?.startsWith('/data/'))
      res.setHeader('Link', '</about.html#credits>; rel="describedby"')
    if (pathname === '/api/snapshot') {
      const data = get()
      if (data !== prev) {
        snapshot = representation(
          Buffer.from(JSON.stringify(data)),
          types['.json'],
          'private, no-cache',
        )
        prev = data
      }
      snapshot(req, res)
      return
    }
    if (pathname === '/healthz') {
      const state = get()
      const last = state.feeds.grid?.data.at(-1)?.time
      const grid = last ? (Date.now() - Date.parse(last) > STALE ? 'delayed' : 'live') : 'waiting'
      res.writeHead(200, { 'Content-Type': types['.json'], 'Cache-Control': 'no-store' })
      res.end(
        JSON.stringify({
          ok: true,
          grid,
          asOf: last,
          sources: Object.keys(state.feeds).length,
          failed: state.failed,
        }),
      )
      return
    }
    if (pathname === '/readyz') {
      const report = readiness()
      res.writeHead(report.ready ? 200 : 503, {
        'Content-Type': types['.json'],
        'Cache-Control': 'no-store',
      })
      res.end(req.method === 'HEAD' ? undefined : JSON.stringify(report))
      return
    }
    site(req, res)
  }
}
