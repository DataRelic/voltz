import type { Scene } from '../session.tsx'
import { project, type Point } from '../../shared/geo.ts'
import type { Cable } from '../../shared/power.ts'
import { clamp } from '../format.ts'

export interface Dimensions {
  width: number
  height: number
}
export interface Camera {
  cx: number
  cy: number
  zoom: number
}
export interface View extends Camera, Dimensions {
  scale: number
  x0: number
  y0: number
  xy: (p: Point) => Point
  flat: (x: number, y: number) => Point
  visible: (p: Point, pad?: number) => boolean
}
export function home(scene: Scene): Camera {
  return ['Generation', 'Bills', 'Wind', 'Demand'].includes(scene)
    ? { cx: -142, cy: -8, zoom: 1 }
    : { cx: -8, cy: 40, zoom: 1 }
}
export const constrained = ({ cx, cy, zoom }: Camera): Camera => ({
  cx: clamp(cx, -1130, 1130),
  cy: clamp(cy, -748, 748),
  zoom: clamp(zoom, 0.82, 8),
})
export function viewport({ width, height }: Dimensions, scene: Scene, cam: Camera): View {
  const local = ['Generation', 'Bills', 'Wind', 'Demand'].includes(scene)
  const small = width < 500
  const base = local
    ? Math.min((height - (small ? 76 : 34)) / 1110, (width - (small ? 35 : 124)) / 755)
    : Math.min((height - (small ? 58 : 80)) / 1134, (width - (small ? 85 : 106)) / 1110)
  const scale = Math.max(0.15, base) * cam.zoom
  const x0 = width / 2 - cam.cx * scale,
    y0 = height / 2 - cam.cy * scale - (local && small ? 16 : 0)
  const flat = (x: number, y: number): Point => [x0 + x * scale, y0 + y * scale]
  const xy = (p: Point) => flat(...project(...p))
  const visible = ([x, y]: Point, pad = 0) =>
    x >= pad && x <= width - pad && y >= pad && y <= height - pad
  return { ...cam, width, height, x0, y0, scale, flat, xy, visible }
}
export function zoomAt(
  view: View,
  factor: number,
  p: Point = [view.width / 2, view.height / 2],
): Camera {
  const zoom = clamp(view.zoom * factor, 0.82, 8)
  const correction = (1 - view.zoom / zoom) / view.scale
  return constrained({
    zoom,
    cx: view.cx + (p[0] - view.width / 2) * correction,
    cy: view.cy + (p[1] - view.height / 2) * correction,
  })
}
export function locate([left, top]: Point) {
  return { left, top }
}

// Use the same cable geometry on the interactive map and shared PNGs.
export function curve(c: Cable, view: Pick<View, 'xy' | 'scale'>, reverse: boolean) {
  let a = view.xy(c.from),
    b = view.xy(c.to)
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  const bend = (view.scale * c.bend) / length
  const k: Point = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend]
  if (reverse) [a, b] = [b, a]
  const mid: Point = [(a[0] + 2 * k[0] + b[0]) / 4, (a[1] + 2 * k[1] + b[1]) / 4]
  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  return { a, b, k, mid, length, angle, d: 'M' + a.join(',') + 'Q' + k.join(',') + ' ' + b.join(',') }
}
