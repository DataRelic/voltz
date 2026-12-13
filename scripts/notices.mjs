import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const modules = [
  '@fontsource-variable/space-grotesk',
  '@fontsource-variable/inter',
  '@fontsource/ibm-plex-mono',
  'react',
  'react-dom',
  'scheduler',
  'd3-geo',
  'd3-array',
  'internmap',
  'lucide-react',
  'csv-parse',
]
const notices = new Map()
for (const name of modules) {
  const dir = path.join('node_modules', name)
  const { version } = JSON.parse(await readFile(path.join(dir, 'package.json'), 'utf8'))
  const license = (await readFile(path.join(dir, 'LICENSE'), 'utf8')).trim().replace(/[ \t]+$/gm, '')
  notices.set(license, [...(notices.get(license) ?? []), name + ' ' + version])
}
const entries = Array.from(notices, ([license, packages]) => packages.join(', ') + '\n\n' + license)
await writeFile('public/LICENSES.txt', entries.join('\n\n' + '='.repeat(64) + '\n\n') + '\n')
