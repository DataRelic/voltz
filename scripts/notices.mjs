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
const entries = [
  'Voltz · original software and documentation\n\n' + (await readFile('LICENSE', 'utf8')).trim(),
  'The datasets, geographic layers, fonts and other third-party materials have their own terms.\n' +
    'See /about.html#credits on this installation for data sources and licences.',
  ...Array.from(notices, ([license, packages]) => packages.join(', ') + '\n\n' + license),
]
const file = 'public/LICENSES.txt'
const contents = entries.join('\n\n' + '='.repeat(64) + '\n\n') + '\n'
if (process.argv.includes('--check')) {
  if ((await readFile(file, 'utf8')) !== contents)
    throw new Error('Software notices changed. Run npm run notices and review the changes.')
  console.log('Software and font notices are up to date.')
} else await writeFile(file, contents)
