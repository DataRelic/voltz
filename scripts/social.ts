import { writeFile } from 'node:fs/promises'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { brand, label, paintMap } from '../src/share/art.ts'

// This image travels with links to the live site. Keep it independent of the time and snapshot.
for (const [family, file] of Object.entries({
  Space: '@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2',
  Inter: '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  Plex: '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2',
})) {
  if (!GlobalFonts.registerFromPath('node_modules/' + file, family))
    throw Error('Missing local font ' + family)
}
const atlas = await loadImage('public/data/atlas.webp')
const image = createCanvas(1200, 630)
const ctx = image.getContext('2d') as unknown as CanvasRenderingContext2D
paintMap(ctx, atlas as unknown as CanvasImageSource)
brand(ctx, 55, 61)
ctx.letterSpacing = '-2.8px'
label(ctx, 'Follow Britain’s', 53, 260, '650 75px Space', '#f3fbff', 554)
label(ctx, 'electricity.', 53, 346, '650 79px Space', '#5af4ce', 545)
ctx.letterSpacing = '0px'
label(ctx, 'Where it comes from, where it goes', 56, 420, '450 28px Inter', '#d0e0ec', 523)
label(ctx, 'and what reaches your bill.', 56, 461, '450 28px Inter', '#d0e0ec', 520)
label(ctx, 'GREAT BRITAIN  /  LIVE GRID MAP', 56, 573, '500 18px Plex', '#a2c2d7', 480)
ctx.textAlign = 'right'
label(ctx, 'Map · Natural Earth & NASA Earth Observatory', 1162, 607, '400 14px Inter', '#9eb7c9', 460)
await writeFile('public/voltz-preview.png', image.toBuffer('image/png'))
