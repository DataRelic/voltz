// Rebuild the geographic basemap and charging areas. Not part of runtime.
// The official GeoTIFFs and source GeoJSON are only needed by this command.
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createCanvas } from '@napi-rs/canvas'
import { geoPath, geoGraticule } from 'd3-geo'
import { fromFile } from 'geotiff'
import proj4 from 'proj4'
import { projection, WIDTH, HEIGHT } from '../shared/geo.ts'

const raw = '.cache/geo'
const publicDir = 'public/data'
await Promise.all([raw, publicDir].map((folder) => fs.mkdir(folder, { recursive: true })))
const source = {
  'B.tif':
    'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_B1_geo_gray.tif',
  'C.tif':
    'https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_C1_geo_gray.tif',
  'areas.geojson':
    'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_map_units.geojson',
  'sr.zip': 'https://naturalearth.s3.amazonaws.com/10m_raster/SR_HR.zip',
  'dno.geojson':
    'https://api.neso.energy/dataset/0e377f16-95e9-4c15-a1fc-49e06a39cfa0/resource/1c6a7dc0-1b6c-443a-bc67-5f7125649434/download/gb-dno-license-areas-20240503-as-geojson.geojson',
}
for (const [file, url] of Object.entries(source)) {
  const full = path.join(raw, file)
  if ((await fs.stat(full).catch(() => null))?.size) continue
  const resp = await fetch(url, { signal: AbortSignal.timeout(100000) })
  if (!resp.ok) throw new Error('Failed to fetch ' + url + ' (' + resp.status + ')')
  await fs.writeFile(full, Buffer.from(await resp.arrayBuffer()))
}
if (!(await fs.stat(raw + '/SR_HR.tif').catch(() => null)))
  execFileSync('unzip', ['-q', '-o', raw + '/sr.zip', 'SR_HR.tif', '-d', raw])
const json = async (file) => JSON.parse(await fs.readFile(path.join(raw, file), 'utf8'))

// Preserve shared edges by quantising each point on the same display grid.
const bng = proj4(
  '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs',
  'EPSG:4326',
)
function toPath(ring) {
  const points = []
  for (const item of ring) {
    const [x, y] = projection(bng.forward(item)).map((n) => Math.round(n * 2) / 2)
    if (!points.length || x !== points.at(-1)[0] || y !== points.at(-1)[1]) points.push([x, y])
  }
  return points.length < 3 ? '' : 'M' + points.map((p) => p.join(',')).join('L') + 'Z'
}
const regions = {}
for (const feature of (await json('dno.geojson')).features) {
  const geom = feature.geometry
  const polygons = geom.type === 'MultiPolygon' ? geom.coordinates : [geom.coordinates]
  regions[feature.properties.Name] = polygons.map((polygon) => polygon.map(toPath).join('')).join('')
}
await fs.writeFile(publicDir + '/regions.json', JSON.stringify(regions))
if (process.argv.includes('--regions')) process.exit(0)

const s = 1.5,
  width = WIDTH * s,
  height = HEIGHT * s
const countries = (await json('areas.geojson')).features.filter(
  (f) => f.properties.CONTINENT === 'Europe',
)
const isGB = (f) => ['England', 'Scotland', 'Wales'].includes(f.properties.GEOUNIT)
const globe = projection.clipExtent([
  [-WIDTH / 2 - 24, -HEIGHT / 2 - 24],
  [WIDTH / 2 + 24, HEIGHT / 2 + 24],
])
function context() {
  const c = createCanvas(width, height).getContext('2d')
  c.scale(s, s)
  c.translate(WIDTH / 2, HEIGHT / 2)
  c.lineJoin = 'round'
  return c
}
const c = context(),
  land = context()
const render = geoPath(globe, c),
  mask = geoPath(globe, land)
for (const f of countries) {
  land.beginPath()
  mask(f)
  land.fillStyle = isGB(f) ? '#00ff00' : '#ff0000'
  land.fill()
}
let seed = 2026
function random() {
  seed = (1664525 * seed + 1013904223) >>> 0
  return seed / 4294967296
}
const range = (v, lo, hi) => Math.max(lo, Math.min(v, hi))
async function grid(file, west, east) {
  const f = await fromFile(raw + '/' + file + '.tif')
  const im = await f.getImage(),
    [x, y] = im.getOrigin(),
    scale = Math.round(1 / im.getResolution()[0])
  const w = (east - west) * scale,
    top = 66,
    h = (top - 38) * scale,
    dx = (west - x) * scale,
    dy = Math.round((y - top) * scale)
  const data = new Uint8Array(w * h)
  for (let off = 0; off < h; off += 128) {
    const [buf] = await im.readRasters({
      window: [dx, dy + off, dx + w, dy + Math.min(h, off + 128)],
      samples: [0],
    })
    data.set(buf, off * w)
  }
  await f.close()
  console.log(file, w, h)
  return (lon, lat) => {
    const u = range((lon - west) * scale - 0.5, 0, w - 2),
      v = range((top - lat) * scale - 0.5, 0, h - 2)
    const idx = Math.floor(u) + Math.floor(v) * w,
      fx = u % 1,
      fy = v % 1
    return (
      ((1 - fx) * data[idx] + fx * data[idx + 1]) * (1 - fy) +
      ((1 - fx) * data[idx + w] + fx * data[idx + w + 1]) * fy
    )
  }
}
// For offline work keep the two large NASA input windows between colour passes.
const relief = await grid('SR_HR', -46, 46)
const lightWest = await grid('B', -46, 0)
const lightEast = await grid('C', 0, 46)
const data = c.createImageData(width, height)
const pixels = data.data,
  area = land.getImageData(0, 0, width, height).data
for (let j = 0; j < height; j++)
  for (let i = 0; i < width; i++) {
    const p = 4 * (i + width * j),
      x = (i + 0.5) / s - WIDTH / 2,
      y = (j + 0.5) / s - HEIGHT / 2
    const grain = random() - 0.5 + (random() - 0.5),
      ocean = Math.max(0, 1 - Math.hypot((x - 100) * 0.67, y) / 1250)
    const r = 4 + ocean * 3 + grain * 2,
      g = 12 + ocean * 9 + grain * 3,
      b = 22 + ocean * 14 + grain * 3
    const alpha = area[p + 3] / 255
    if (alpha) {
      const british = area[p + 1] > 105
      const [lng, lat] = globe.invert([x, y])
      const val = relief(lng, lat)
      const k = range(1 + (val - 202) / 75, 0.38, 1.8)
      const lights = (lng < 0 ? lightWest : lightEast)(lng, lat) / 255
      // High-resolution Black Marble concentrations occupy many pixels. A
      // deterministic dither gives them texture at small display scales.
      const stars = Math.pow(lights, 1.32) * (0.25 + 0.86 * random() ** 3) * (british ? 1 : 0.53)
      const a = grain * 5
      pixels[p] = r * (1 - alpha) + alpha * ((british ? 21 : 17) * k + 181 * stars + a)
      pixels[p + 1] = g * (1 - alpha) + alpha * ((british ? 56 : 36) * k + 141 * stars + a)
      pixels[p + 2] = b * (1 - alpha) + alpha * ((british ? 71 : 51) * k + 78 * stars + a)
    } else {
      pixels[p] = r
      pixels[p + 1] = g
      pixels[p + 2] = b
    }
    pixels[p + 3] = 255
  }
c.putImageData(data, 0, 0)
for (const [size, a] of [
  [43, 0.025],
  [25, 0.037],
  [14, 0.054],
  [7, 0.07],
  [3, 0.08],
]) {
  c.beginPath()
  for (const f of countries) render(f)
  c.strokeStyle = 'rgba(53,150,173,' + a + ')'
  c.lineWidth = size
  c.stroke()
}
for (const f of countries) {
  c.beginPath()
  render(f)
  c.lineWidth = isGB(f) ? 1.25 : 0.9
  c.strokeStyle = isGB(f) ? 'rgba(133,216,214,.8)' : 'rgba(126,176,194,.50)'
  c.stroke()
}
const graticule = geoGraticule()
  .step([2, 2])
  .extent([
    [-50, 35],
    [50, 66],
  ])()
c.beginPath()
render(graticule)
c.lineWidth = 0.9
c.strokeStyle = 'rgba(100,166,193,.115)'
c.stroke()
c.fillStyle = 'rgba(129,191,209,.30)'
for (let x = -46; x < 46; x += 2)
  for (let y = 38; y <= 66; y += 2) {
    const [a, b] = projection([x, y])
    c.fillRect(a - 3, b - 0.6, 6, 1.2)
    c.fillRect(a - 0.6, b - 3, 1.2, 6)
  }
await fs.writeFile(publicDir + '/atlas.webp', await c.canvas.encode('webp', 91))
const small = createCanvas(1800, 960)
small.getContext('2d').drawImage(c.canvas, 0, 0, 1800, 960)
await fs.writeFile(raw + '/overview.png', await small.encode('png'))
console.log('Atlas generated')
