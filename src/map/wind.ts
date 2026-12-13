import { windLatitudes, windLongitudes, type WindReading } from '../../shared/context.ts'
import { project, projection, type Point } from '../../shared/geo.ts'
import { clamp } from '../format.ts'
import type { View } from './camera.ts'

// Interpolate vectors rather than degree values. North lies between 359°
// and 1°. Meteorological bearings identify where air comes from.
export function windSampler(field: WindReading[]) {
  const rad = Math.PI / 180
  const w = windLongitudes.length,
    h = windLatitudes.length
  const arrows = field.map(([speed, bearing]) => [
    -Math.sin(bearing * rad) * speed,
    -Math.cos(bearing * rad) * speed,
  ])
  return (lon: number, lat: number): Point | undefined => {
    const col = (lon - windLongitudes[0]) / (windLongitudes[1] - windLongitudes[0])
    const row = (lat - windLatitudes[0]) / (windLatitudes[1] - windLatitudes[0])
    if (col < 0 || col > w - 1 || row < 0 || row > h - 1 || arrows.length !== w * h) return
    const ix = clamp(Math.floor(col), 0, w - 2),
      iy = clamp(Math.floor(row), 0, h - 2)
    const start = iy * w + ix
    const dx = col - ix,
      dy = row - iy
    const component = (i: number) =>
      (1 - dy) * ((1 - dx) * arrows[start][i] + dx * arrows[start + 1][i]) +
      dy * ((1 - dx) * arrows[start + w][i] + dx * arrows[start + w + 1][i])
    const east = component(0),
      north = component(1)
    const [x, y] = project(lon, lat)
    const [x2, y2] = project(lon + (east * 0.001) / Math.cos(lat * rad), lat + north * 0.001)
    return [(x2 - x) * 10, (y2 - y) * 10]
  }
}

export function paintWind(
  ctx: CanvasRenderingContext2D,
  view: View,
  field: WindReading[],
  motion: boolean,
) {
  const sample = windSampler(field)
  const { width, height, scale, x0, y0 } = view
  const step = Math.max(9, Math.ceil(Math.sqrt((width * height) / 5600)))
  const cols = Math.ceil(width / step) + 1,
    rows = Math.ceil(height / step) + 1
  const colors = ['#68abc8', '#63d5fc', '#55fae1', '#d0f9b9', '#ffd57e']
  const matrix = Array.from({ length: cols * rows }, (_, i) => {
    const x = (i % cols) * step,
      y = Math.floor(i / cols) * step
    const p = projection.invert!([(x - x0) / scale, (y - y0) / scale])
    const v = p && sample(...p)
    if (!v) return
    const [u, w] = v
    const speed = Math.hypot(u, w)
    if (speed < 0.5) return
    const c = colors[speed < 10 ? 0 : speed < 23 ? 1 : speed < 35 ? 2 : speed < 50 ? 3 : 4]
    return { u: u * 0.041, w: w * 0.041, c }
  })
  ctx.lineWidth = 1.15
  ctx.lineCap = 'round'
  ctx.clearRect(0, 0, width, height)
  if (!motion) {
    ctx.globalAlpha = 0.6
    matrix.forEach((v, i) => {
      if (!v || (i % cols) % 3 || Math.floor(i / cols) % 3) return
      const length = clamp(Math.hypot(v.u, v.w) * 11, 4, 22)
      ctx.save()
      ctx.translate((i % cols) * step, Math.floor(i / cols) * step)
      ctx.rotate(Math.atan2(v.w, v.u))
      ctx.strokeStyle = v.c
      ctx.beginPath()
      ctx.moveTo(-length / 2, 0)
      ctx.lineTo(length / 2, 0)
      ctx.lineTo(length / 2 - 3, -2)
      ctx.moveTo(length / 2, 0)
      ctx.lineTo(length / 2 - 3, 2)
      ctx.stroke()
      ctx.restore()
    })
    return
  }
  const life = 80
  const parts = Array.from({ length: Math.min(3500, Math.floor((width * height) / 430)) }, () => ({
    x: Math.random() * width,
    y: Math.random() * height,
    age: Math.random() * life,
  }))
  function stepFrame() {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.globalAlpha = 0.088
    ctx.fillRect(0, 0, width, height)
    ctx.globalCompositeOperation = 'source-over'
    for (const part of parts) {
      const { x, y, age } = part
      const f = matrix[Math.round(y / step) * cols + Math.round(x / step)]
      if (!f || age >= life || x < 0 || x >= width || y < 0 || y >= height) {
        part.x = Math.random() * width
        part.y = Math.random() * height
        part.age = 0
        continue
      }
      part.age++
      part.x += f.u
      part.y += f.w
      ctx.globalAlpha = 0.57 * Math.min(1, age * 0.1, (life - age) * 0.1)
      ctx.strokeStyle = f.c
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(part.x, part.y)
      ctx.stroke()
    }
  }
  let raf = 0,
    last = 0
  function loop(now: number) {
    if (now - last > 32) {
      stepFrame()
      last = now
    }
    raf = requestAnimationFrame(loop)
  }
  for (let i = 0; i < 10; i++) stepFrame()
  raf = requestAnimationFrame(loop)
  return () => cancelAnimationFrame(raf)
}
