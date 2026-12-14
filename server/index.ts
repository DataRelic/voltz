import { createServer } from 'node:http'
import { Feeds } from './feeds.ts'
import { handler, staticSite } from './http.ts'
import { createMonitor } from './monitor.ts'

const dev = process.argv.includes('--dev')
const port = Number(process.env.PORT ?? (dev ? 5173 : 8080))
const host = process.env.HOST ?? '127.0.0.1'
const feeds = new Feeds()
const monitor = createMonitor(() => feeds.snapshot)
await feeds.start()
const vite = dev
  ? await (
      await import('vite')
    ).createServer({ server: { middlewareMode: true, hmr: false }, appType: 'spa' })
  : null
const server = createServer(
  handler(
    () => feeds.snapshot,
    vite ? vite.middlewares : await staticSite('dist', process.env.VOLTZ_SITE_URL),
    monitor.read,
  ),
)
const stopMonitor = monitor.start()
server.listen(port, host, () => console.info('Voltz listening on ' + host + ':' + port))
function finish() {
  stopMonitor()
  feeds.stop()
  server.close(() => process.exit(0))
  void vite?.close()
  setTimeout(() => process.exit(0), 4500).unref()
}
process.once('SIGINT', finish)
process.once('SIGTERM', finish)
