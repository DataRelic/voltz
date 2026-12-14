import assert from 'node:assert/strict'
import { access, readFile, readdir } from 'node:fs/promises'
import path from 'node:path'

// Keep release checks offline. External services can throttle bots or be private.
const docs = [
  'README.md',
  ...(await readdir('docs')).filter((name) => name.endsWith('.md')).map((name) => 'docs/' + name),
]
const pages = new Map()
const images = new Set()
let count = 0

for (const file of [...docs, 'public/about.html', 'index.html']) {
  const contents = await readFile(file, 'utf8')
  const ids = new Set()
  for (const [, heading] of contents.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    ids.add(
      heading
        .toLowerCase()
        .replace(/[^\p{L}\d _-]/gu, '')
        .replaceAll(' ', '-'),
    )
  }
  for (const [, id] of contents.matchAll(/\bid="([^"]+)"/g)) ids.add(id)
  pages.set(file, { contents, ids })
}
for (const [file, { contents }] of pages) {
  const links = [...contents.matchAll(/\]\(([^)]+)\)|\b(?:href|src)="([^"]+)"/g)]
  for (const [, markdown, html] of links) {
    const link = markdown ?? html
    const label = file + ' → ' + link
    count++
    if (/^https?:/.test(link)) {
      const url = new URL(link)
      if (url.hostname === 'github.com' && url.pathname === '/DataRelic/voltz/issues/new') {
        const name = url.searchParams.get('template')
        if (name) await access(path.join('.github/ISSUE_TEMPLATE', name))
      }
      continue
    }
    const [href, id] = link.split('#')
    const target = !href
      ? file
      : href === '/'
        ? 'index.html'
        : href.startsWith('/')
          ? path.join(href.startsWith('/src/') ? '.' : 'public', href)
          : path.join(path.dirname(file), decodeURIComponent(href))
    await access(target).catch(() => assert.fail('Missing file in ' + label))
    if (id) assert(pages.get(target)?.ids.has(id), 'Unknown section in ' + label)
    if (target.endsWith('.png')) images.add(target)
  }
}
for (const file of images) {
  const image = await readFile(file)
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', file)
  const size = [image.readUInt32BE(16), image.readUInt32BE(20)]
  if (file.endsWith('/hour.png')) assert.deepEqual(size, [1600, 1000], file)
  else if (file.endsWith('/voltz-preview.png')) assert.deepEqual(size, [1200, 630], file)
  else
    assert(
      size.every((px) => px > 0),
      file,
    )
}
console.log(
  'Verified local targets and URL syntax for ' +
    count +
    ' references across ' +
    pages.size +
    ' pages, including ' +
    images.size +
    ' PNGs.',
)
