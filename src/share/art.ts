import { WIDTH, HEIGHT, project, type Point } from '../../shared/geo.ts'
import { neighbours } from '../../shared/power.ts'
import type { PricedHour } from '../../shared/evidence.ts'
import { curve } from '../map/camera.ts'
import { energy, describeHour, valueOf } from './hour.ts'

type Pen = CanvasRenderingContext2D
const paper = '#f2f9ff',
  muted = '#abc4d7',
  mint = '#5af4ce',
  amber = '#ffae68',
  night = '#050f19'
const ink = (n: number) => (n > 1e-8 ? mint : n < -1e-8 ? amber : '#98aec2')
export const cardSize = { width: 1600, height: 1000 }

export function label(
  ctx: Pen,
  value: string,
  x: number,
  y: number,
  font: string,
  colour: string,
  maxWidth: number,
) {
  ctx.font = font
  ctx.fillStyle = colour
  ctx.fillText(value, x, y, maxWidth)
  return Math.min(maxWidth, ctx.measureText(value).width)
}

export function brand(ctx: Pen, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = mint
  ctx.shadowColor = '#46efd344'
  ctx.shadowBlur = 24
  ctx.beginPath()
  ctx.moveTo(0, 0)
  for (const [a, b] of [
    [15, 0],
    [23.4, 24.9],
    [40, 0],
    [55, 0],
    [18.5, 49],
    [20.5, 30.8],
    [14, 34],
  ])
    ctx.lineTo(a, b)
  ctx.fill()
  ctx.shadowBlur = 0
  ctx.letterSpacing = '-2px'
  label(ctx, 'voltz', 64, 40, '700 55px Space, sans-serif', paper, 144)
  ctx.restore()
}

function port(ctx: Pen, xy: Point, colour: string, size: number) {
  ctx.beginPath()
  ctx.arc(...xy, size, 0, Math.PI * 2)
  ctx.lineWidth = Math.max(1.7, size * 0.38)
  ctx.fillStyle = night
  ctx.fill()
  ctx.strokeStyle = colour
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(...xy, size * 0.4, 0, Math.PI * 2)
  ctx.fillStyle = colour
  ctx.fill()
}

// Coordinates use the same projection, landfalls and control points as the live map.
// In the undated site preview the lines are illustrative, with no readings or arrows.
export function paintMap(ctx: Pen, atlas: CanvasImageSource, hour?: PricedHour) {
  const scale = hour ? 0.627 : 0.49
  const centre = hour ? [1133, 400] : [867, 296]
  const xy = (point: Point): Point => {
    const [x, y] = project(...point)
    return [centre[0] + x * scale, centre[1] + y * scale]
  }
  ctx.save()
  ctx.fillStyle = night
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.drawImage(
    atlas,
    centre[0] - (WIDTH * scale) / 2,
    centre[1] - (HEIGHT * scale) / 2,
    WIDTH * scale,
    HEIGHT * scale,
  )
  const wash = ctx.createLinearGradient(0, 0, centre[0], 0)
  wash.addColorStop(0, night)
  wash.addColorStop(0.4, '#050f19fd')
  wash.addColorStop(0.55, '#050f19e8')
  wash.addColorStop(0.76, '#050f191e')
  wash.addColorStop(1, '#050f1900')
  ctx.fillStyle = wash
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  const shade = ctx.createLinearGradient(0, 0, 0, ctx.canvas.height)
  shade.addColorStop(0, '#03091569')
  shade.addColorStop(0.24, '#050e1800')
  shade.addColorStop(0.69, '#050e1800')
  shade.addColorStop(hour ? 0.89 : 0.99, night)
  ctx.fillStyle = shade
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height)

  const net = new Map(hour?.links.map((row) => [row.id, row.imported - row.exported]))
  for (const n of neighbours)
    for (const c of n.cables) {
      const value = net.get(c.id) ?? 0
      const colour = hour ? ink(value) : '#5af4ce'
      const { a, b, k, mid, angle, length } = curve(c, { scale, xy }, value > 0)
      ctx.save()
      ctx.shadowColor = colour
      ctx.shadowBlur = 12
      ctx.lineWidth = hour ? 3.2 : 2.6
      ctx.strokeStyle = colour
      ctx.beginPath()
      ctx.moveTo(...a)
      ctx.quadraticCurveTo(...k, ...b)
      ctx.stroke()
      port(ctx, a, colour, length < 45 ? 3.6 : 5.7)
      port(ctx, b, colour, length < 45 ? 3.6 : 5.7)
      if (Math.abs(value) > 1e-8 && length > 22) {
        ctx.translate(...mid)
        ctx.rotate((angle * Math.PI) / 180)
        const m = Math.min(1, length / 68)
        ctx.scale(m, m)
        ctx.fillStyle = colour
        ctx.strokeStyle = night
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(-11, -9)
        ctx.lineTo(12, 0)
        ctx.lineTo(-11, 9)
        ctx.lineTo(-6, 0)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
      }
      ctx.restore()
    }

  if (hour) {
    ctx.textAlign = 'center'
    ctx.shadowColor = '#010915'
    ctx.shadowBlur = 5
    const offsets: Record<string, Point> = {
      no: [97, 0],
      dk: [-1, -9],
      nl: [36, -20],
      be: [30, -10],
      fr: [39, 0],
      ie: [-50, 37],
      ni: [-48, -26],
    }
    for (const n of neighbours) {
      const flow = n.cables.reduce((total, c) => total + (net.get(c.id) ?? 0), 0)
      const [x, y] = xy(n.label),
        [dx, dy] = offsets[n.slug]
      const text =
        Math.abs(flow) < 1e-8 ? 'Balanced' : energy(flow) + ' MWh ' + (flow > 0 ? 'in' : 'out')
      ctx.fillStyle = '#061322d9'
      ctx.beginPath()
      ctx.roundRect(x + dx - 91, y + dy - 33, 182, 71, 10)
      ctx.fill()
      label(ctx, n.short, x + dx, y + dy - 5, '600 23px Inter, sans-serif', paper, 165)
      label(ctx, text, x + dx, y + dy + 23, '550 21px Inter, sans-serif', ink(flow), 164)
    }
  }
  ctx.restore()
}

export function drawHour(ctx: Pen, atlas: CanvasImageSource, hour: PricedHour) {
  const d = describeHour(hour)
  ctx.save()
  paintMap(ctx, atlas, hour)
  brand(ctx, 60, 54)
  label(ctx, 'GB ELECTRICITY', 304, 90, '500 22px Plex, monospace', muted, 310)
  label(ctx, d.stamp, 60, 169, '500 26px Plex, monospace', paper, 656)
  ctx.fillStyle = '#244055'
  ctx.fillRect(60, 200, 556, 2)
  const colour = ink(d.net)
  const verb = d.net > 0 ? 'Britain imported' : d.net < 0 ? 'Britain exported' : 'Britain’s balance'
  label(ctx, verb, 57, 284, '550 62px Space, sans-serif', paper, 606)
  ctx.letterSpacing = '-4px'
  const w = label(ctx, energy(d.net), 53, 419, '600 139px Space, sans-serif', colour, 485)
  ctx.letterSpacing = '0px'
  label(ctx, 'MWh', w + 72, 418, '550 48px Space, sans-serif', colour, 148)
  label(
    ctx,
    d.net > 0
      ? 'more than it exported'
      : d.net < 0
        ? 'more than it imported'
        : 'Imports and exports were equal',
    60,
    480,
    '450 36px Inter, sans-serif',
    paper,
    600,
  )

  const total = hour.imported + hour.exported
  const fraction = total ? hour.imported / total : 0
  ctx.fillStyle = total ? amber : '#375267'
  ctx.fillRect(60, 533, 559, 7)
  if (fraction > 0) {
    ctx.fillStyle = mint
    ctx.fillRect(60, 533, 559 * fraction, 7)
    if (fraction < 1) {
      ctx.fillStyle = night
      ctx.fillRect(59 + 559 * fraction, 533, 3, 7)
    }
  }
  for (const incoming of [true, false]) {
    const x = incoming ? 60 : 368
    label(
      ctx,
      incoming ? 'INTO BRITAIN' : 'OUT OF BRITAIN',
      x,
      598,
      '500 22px Plex, monospace',
      incoming ? mint : amber,
      248,
    )
    label(
      ctx,
      energy(incoming ? hour.imported : hour.exported) + ' MWh',
      x,
      650,
      '550 41px Space, sans-serif',
      paper,
      264,
    )
    label(
      ctx,
      valueOf(incoming ? hour.imports : hour.exports),
      x,
      703,
      '550 39px Space, sans-serif',
      incoming ? mint : amber,
      268,
    )
  }
  label(
    ctx,
    'Estimated value at GB wholesale prices',
    60,
    760,
    '450 26px Inter, sans-serif',
    muted,
    610,
  )
  label(
    ctx,
    'Figures rounded to the nearest MWh and pound.',
    60,
    862,
    '450 22px Inter, sans-serif',
    muted,
    700,
  )
  label(
    ctx,
    'Map shows the net flow for each neighbour.',
    824,
    862,
    '450 22px Inter, sans-serif',
    muted,
    695,
  )
  ctx.fillStyle = '#244055'
  ctx.fillRect(60, 888, 1480, 2)
  label(ctx, d.caveat, 60, 935, '450 26px Inter, sans-serif', paper, 1470)
  label(ctx, d.credit, 60, 976, '400 19px Inter, sans-serif', muted, 782)
  ctx.textAlign = 'right'
  label(
    ctx,
    'Map · Natural Earth & NASA Earth Observatory',
    1540,
    976,
    '400 19px Inter, sans-serif',
    muted,
    580,
  )
  ctx.restore()
}
