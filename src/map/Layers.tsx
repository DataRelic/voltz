import { useEffect, useRef, useState } from 'react'
import { ArrowUp, MapPin } from 'lucide-react'
import type { Point } from '../../shared/geo.ts'
import type { Station } from '../../shared/stations.ts'
import { regionCodes, weatherSites } from '../../shared/context.ts'
import { useVoltz, type FuelFilter } from '../session.tsx'
import { fuelOptions } from '../components/Fuels.tsx'
import { css } from '../components/Atoms.tsx'
import { clamp, clockDirection, money, unitPower } from '../format.ts'
import { names } from '../../shared/bills.ts'
import { carbonColour } from '../scenes/Demand.tsx'
import { heatColour } from '../scenes/Bills.tsx'
import { locate, type View } from './camera.ts'
import { paintWind } from './wind.ts'

interface Label {
  name: string
  location: Point
  kind: 'city' | 'country' | 'water'
  zoom?: number
}
const places: Label[] = [
  { name: 'Scotland', location: [-4.38, 57.02], kind: 'country' },
  { name: 'England', location: [-1.11, 52.61], kind: 'country' },
  { name: 'Wales', location: [-3.99, 52.37], kind: 'country' },
  { name: 'North Sea', location: [3.92, 56.82], kind: 'water' },
  { name: 'Atlantic Ocean', location: [-10.37, 58.26], kind: 'water' },
  { name: 'London', location: [-0.13, 51.509], kind: 'city', zoom: 1.55 },
  { name: 'Cardiff', location: [-3.18, 51.48], kind: 'city', zoom: 1.75 },
  { name: 'Glasgow', location: [-4.25, 55.86], kind: 'city', zoom: 1.6 },
  { name: 'Edinburgh', location: [-3.19, 55.956], kind: 'city', zoom: 2.65 },
  { name: 'Bristol', location: [-2.59, 51.45], kind: 'city', zoom: 3.3 },
  { name: 'Birmingham', location: [-1.89, 52.49], kind: 'city', zoom: 1.9 },
  { name: 'Manchester', location: [-2.24, 53.48], kind: 'city', zoom: 1.75 },
  { name: 'Aberdeen', location: [-2.09, 57.15], kind: 'city', zoom: 1.7 },
  { name: 'Newcastle', location: [-1.62, 54.98], kind: 'city', zoom: 1.8 },
  { name: 'Belfast', location: [-5.93, 54.6], kind: 'city', zoom: 2.3 },
  { name: 'Dublin', location: [-6.26, 53.34], kind: 'city', zoom: 1.8 },
  { name: 'Paris', location: [2.35, 48.86], kind: 'city', zoom: 1.95 },
  { name: 'Rotterdam', location: [4.48, 51.92], kind: 'city', zoom: 2.1 },
  { name: 'Inverness', location: [-4.22, 57.48], kind: 'city', zoom: 1.85 },
  { name: 'Plymouth', location: [-4.14, 50.38], kind: 'city', zoom: 2.1 },
  { name: 'Leeds', location: [-1.55, 53.8], kind: 'city', zoom: 2.5 },
]
export function Places({ view }: { view: View }) {
  const v = useVoltz()
  return (
    <>
      {places.map((p) => {
        const point = view.xy(p.location)
        if (!view.visible(point, 20) || view.zoom < (p.zoom ?? 0)) return null
        if (
          p.kind === 'country' &&
          (v.scene === 'Bills' || v.scene === 'Demand' || v.scene === 'Generation' || view.zoom >= 1.55)
        )
          return null
        if (p.name === 'Wales' && (v.scene === 'Wind' || view.scale < 0.34)) return null
        if (
          p.kind === 'water' &&
          (view.scale < 0.4 || v.scene === 'Bills' || v.scene === 'Demand' || v.scene === 'Wind')
        )
          return null
        return (
          <span key={p.name} className={'place ' + p.kind} style={locate(point)}>
            {p.name}
          </span>
        )
      })}
    </>
  )
}

function context(el: HTMLCanvasElement, view: View) {
  const dpi = Math.min(window.devicePixelRatio || 1, 2)
  el.width = Math.round(view.width * dpi)
  el.height = Math.round(view.height * dpi)
  const ctx = el.getContext('2d')
  ctx?.scale(dpi, dpi)
  return ctx
}

export type SitePoint = { x: number; y: number; r: number; site: Station }
export function mapStations(view: View, sites: Station[]): SitePoint[] {
  const list: SitePoint[] = []
  for (const s of sites) {
    const p = view.xy([s.lon, s.lat])
    if (!view.visible(p, -12)) continue
    const radius = 1.55 + Math.sqrt(s.capacity) * 0.093
    list.push({ x: p[0], y: p[1], r: radius * clamp(view.scale ** 0.32, 0.68, 1.35), site: s })
  }
  return list
}
export function closestStation(sites: SitePoint[], p: Point, touch: boolean) {
  let best = Infinity,
    choice: SitePoint | undefined
  for (const point of sites) {
    const d = Math.hypot(point.x - p[0], point.y - p[1])
    if (d < (touch ? 13 : 5) + point.r && d < best) {
      best = d
      choice = point
    }
  }
  return choice
}

export function StationLayer({
  view,
  points,
  hovered,
}: {
  view: View
  points: SitePoint[]
  hovered?: SitePoint
}) {
  const v = useVoltz()
  const ref = useRef<HTMLCanvasElement>(null)
  const active = hovered ?? points.find((p) => p.site.id === v.site?.id)
  const any = v.fuel === 'all' && !v.query && !v.withPlan
  useEffect(() => {
    const ctx = context(ref.current!, view)
    if (!ctx) return
    for (let i = points.length - 1; i >= 0; i--) {
      const { x, y, r, site } = points[i]
      const tint = fuelOptions[site.fuel].color
      if (site.capacity >= 250 || !any) {
        const radius = r * 3.1
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
        glow.addColorStop(0, tint + '7f')
        glow.addColorStop(1, tint + '00')
        ctx.fillStyle = glow
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
      }
      ctx.fillStyle = tint
      ctx.globalAlpha = any && site.capacity < 50 ? 0.76 : 1
      ctx.lineWidth = r > 2.65 ? 1 : 0.6
      ctx.strokeStyle = '#04121dd8'
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.globalAlpha = 1
      if (r > 4) {
        ctx.fillStyle = '#edffff'
        ctx.beginPath()
        ctx.arc(x, y, r * 0.33, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }, [points, view, any])
  return (
    <>
      <canvas className="map-canvas" ref={ref} aria-hidden="true" />
      {active && (
        <>
          <i
            className="pinned-marker"
            style={{ left: active.x, top: active.y, borderColor: fuelOptions[active.site.fuel].color }}
          />
          <div
            className={'site-label' + (active.y < 88 ? ' below' : '')}
            style={{ left: clamp(active.x, 88, view.width - 88), top: active.y }}
          >
            <b>{active.site.name}</b>
            <span style={{ color: fuelOptions[active.site.fuel].color }}>
              {unitPower(active.site.capacity)} maximum output
            </span>
          </div>
        </>
      )}
      <div className="station-key" role="group" aria-label="Map fuels">
        {Object.entries(fuelOptions)
          .filter(([id]) => !['all', 'anyWind'].includes(id))
          .map(([id, f]) => {
            const selected =
              v.fuel === id || (v.fuel === 'anyWind' && ['wind', 'offshore'].includes(id))
            return (
              <button
                key={id}
                style={css({ '--accent': f.color })}
                aria-pressed={selected}
                onClick={() => {
                  v.setFuel(v.fuel === id ? 'all' : (id as FuelFilter))
                  v.setSite(undefined)
                  v.setQuery('')
                  v.resetMap()
                }}
              >
                <i />
                {f.name}
              </button>
            )
          })}
      </div>
    </>
  )
}

export function WindLayer({ view }: { view: View }) {
  const v = useVoltz(),
    ref = useRef<HTMLCanvasElement>(null)
  const weather = v.weather
  useEffect(() => {
    const ctx = context(ref.current!, view)
    if (!ctx || !weather) return
    return paintWind(ctx, view, weather.field, v.motion)
  }, [view, weather, v.motion])
  return (
    <>
      <canvas className="map-canvas wind-canvas" ref={ref} aria-hidden="true" />
      {weatherSites.map((s, i) => {
        const point = view.xy([s.lon, s.lat])
        if (!view.visible(point, 0)) return null
        const w = weather?.sites[i]
        const left = [1, 4, 5].includes(i)
        const rightEdge = point[0] > view.width - 128
        const flip = point[0] >= 128 && (rightEdge || left)
        return (
          <div
            key={s.code}
            style={locate(point)}
            className={'wind-marker' + (flip ? ' west' : '') + (i === v.windSite ? ' chosen' : '')}
          >
            <i />
            <button
              className="chart-label wind-label"
              aria-pressed={i === v.windSite}
              onClick={() => {
                v.setWindSite(i)
                if (v.expanded) v.setExpanded(false)
              }}
            >
              <span>{s.name}</span>
              {w ? (
                <strong>
                  <ArrowUp
                    size={15}
                    style={{ transform: 'rotate(' + (w[1] + 180) + 'deg)' }}
                    aria-label={'Wind from ' + clockDirection(w[1])}
                  />
                  {Math.round(w[0])}
                  <small>mph</small>
                </strong>
              ) : (
                <strong>—</strong>
              )}
            </button>
          </div>
        )
      })}
    </>
  )
}

const anchors: Record<string, [number, number, 'l' | 'r', number, string]> = {
  _P: [-242, -256, 'l', -281, 'N Scotland'],
  _N: [-213, -58, 'l', -137, 'S Scotland'],
  _G: [-164, 78, 'l', -8, 'North West'],
  _D: [-227, 178, 'l', 128, 'N Wales & Mers.'],
  _K: [-251, 302, 'l', 285, 'S Wales'],
  _L: [-279, 434, 'l', 435, 'South West'],
  _F: [-88, 6, 'r', -315, 'North East'],
  _M: [-75, 116, 'r', -209, 'Yorkshire'],
  _B: [-42, 217, 'r', -102, 'E Midlands'],
  _E: [-152, 261, 'r', 4, 'W Midlands'],
  _A: [48, 274, 'r', 113, 'East'],
  _C: [-6, 348, 'r', 221, 'London'],
  _J: [40, 397, 'r', 328, 'South East'],
  _H: [-80, 396, 'r', 437, 'South'],
}

export function RegionLayer({ view }: { view: View }) {
  const v = useVoltz()
  const { rows, historical, label: priceLabel } = v.bill
  const fuel = v.bill.withGas ? 'electricity and mains gas' : 'electricity'
  const period = historical ? 'over the last 12 months' : 'per year at ' + priceLabel
  const [hover, setHover] = useState<string>()
  const marked = hover ?? v.bill.region
  const label = rows.find((b) => b.region === marked)
  const labels = view.width > 535 && view.height > 600 && view.zoom <= 1.05 && v.showPlaces
  const details = rows.map((r, i) => {
    const [x, y, side, ty, short] = anchors[r.region]
    const [px, py] = view.flat(x, y)
    const tx = side === 'l' ? 59 : view.width - 59
    const top = view.height / 2 + ty * view.scale
    return { ...r, px, py, tx, side, top, short, color: heatColour(i), selected: marked === r.region }
  })
  return (
    <>
      <svg className="map-svg regions-svg" width={view.width} height={view.height} aria-hidden="true">
        <g transform={'translate(' + view.x0 + ' ' + view.y0 + ') scale(' + view.scale + ')'}>
          {details.map((b) => (
            <path
              key={b.region}
              d={v.shapes[b.region]}
              className={'region-shape' + (b.selected ? ' selected' : '')}
              strokeWidth={b.selected ? 2 : 0.8}
              stroke={b.selected ? '#fff' : b.color}
              vectorEffect="non-scaling-stroke"
              fill={b.color}
              fillRule="evenodd"
              onPointerEnter={() => setHover(b.region)}
              onPointerLeave={() => setHover(undefined)}
              onClick={() => v.bill.setRegion(b.region)}
            >
              <title>{b.name + ' · ' + money(b.total, 0) + ' for ' + fuel + ' ' + period}</title>
            </path>
          ))}
        </g>
        {labels &&
          details.map((b) => (
            <g key={b.region} className="leader" stroke={b.color} opacity={b.selected ? 1 : 0.65}>
              <path
                d={
                  'M' +
                  b.px +
                  ',' +
                  b.py +
                  ' L' +
                  (b.tx + (b.side === 'l' ? 76 : -76)) +
                  ',' +
                  b.top +
                  ' h' +
                  (b.side === 'l' ? -25 : 25)
                }
                fill="none"
                strokeWidth={b.selected ? 1.5 : 0.85}
              />
              <circle cx={b.px} cy={b.py} r={b.selected ? 3 : 2} fill="white" />
            </g>
          ))}
      </svg>
      {labels &&
        details.map((b) => (
          <button
            key={b.region}
            style={{ left: b.tx, top: b.top, ...css({ '--accent': b.color }) }}
            title={b.name + ' · ' + money(b.total) + ' for ' + fuel + ' ' + period}
            className={'chart-label region-label' + (b.selected ? ' pinned' : '')}
            onPointerEnter={() => setHover(b.region)}
            onPointerLeave={() => setHover(undefined)}
            onClick={() => v.bill.setRegion(b.region)}
          >
            <span>{b.short}</span>
            <b>
              {money(b.total, 0)}
              <small>/yr</small>
            </b>
          </button>
        ))}
      {!labels && !label && (
        <div className="bill-key">
          <span>{historical ? 'Last 12 months' : 'Year at ' + priceLabel}</span>
          <div className="bill-ranks" aria-hidden="true">
            {rows.map((r, i) => (
              <i key={r.region} style={{ background: heatColour(rows.length - 1 - i) }} />
            ))}
          </div>
          <div>
            <span>{money(rows.at(-1)!.total, 0)}</span>
            <span>{money(rows[0].total, 0)}</span>
          </div>
        </div>
      )}
      {!labels && label && (
        <div className="region-hover">
          <MapPin size={14} />
          {label.name} · {money(label.total, 0)}
          {historical ? ' last 12 months' : '/yr'}
        </div>
      )}
    </>
  )
}
const nationLabels = [
  { name: 'Scotland', point: [-214, -185], side: -1 },
  { name: 'England', point: [-58, 199], side: 1 },
  { name: 'Wales', point: [-229, 300], side: -1 },
] as const
export function DemandLayer({ view }: { view: View }) {
  const v = useVoltz()
  const [hover, setHover] = useState<string>()
  const marked = hover ?? v.area
  const rows = v.regional?.districts
  const label = regionCodes.find((code) => code === marked)
  const info = label && rows?.[label]
  const labels = nationLabels
    .map((n) => {
      const [x, y] = view.flat(n.point[0], n.point[1])
      const length = clamp(view.width * 0.26, 100, 219)
      const tx = clamp(x + n.side * length, 51, view.width - 51)
      return { ...n, x, y, tx, data: v.regional?.nations[n.name] }
    })
    .filter((n) => view.visible([n.x, n.y], 20) && Math.abs(n.tx - n.x) > 45)
  return (
    <>
      <svg className="map-svg regions-svg" width={view.width} height={view.height} aria-hidden="true">
        <g transform={'translate(' + view.x0 + ' ' + view.y0 + ') scale(' + view.scale + ')'}>
          {regionCodes.map((code) => {
            const value = rows?.[code]?.intensity
            const color = value === undefined ? '#557684' : carbonColour(value)
            const selected = marked === code
            return (
              <path
                key={code}
                d={v.shapes[code]}
                className={'region-shape' + (selected ? ' selected' : '')}
                strokeWidth={selected ? 2 : 1}
                stroke={selected ? '#fff' : color}
                vectorEffect="non-scaling-stroke"
                fill={color}
                fillRule="evenodd"
                onPointerEnter={() => setHover(code)}
                onPointerLeave={() => setHover(undefined)}
                onClick={() => v.setArea(code)}
              >
                <title>{names[code] + (value === undefined ? '' : ' · ' + value + ' gCO₂/kWh')}</title>
              </path>
            )
          })}
        </g>
        {v.showPlaces &&
          labels.map((n) => (
            <g key={n.name}>
              <path
                stroke="#bce2ef"
                strokeWidth="1"
                opacity=".66"
                d={'M' + n.x + ' ' + n.y + 'H' + (n.tx - n.side * 37)}
              />
              <circle cx={n.x} cy={n.y} r="3" stroke="#041724" fill="#ecffff" />
            </g>
          ))}
      </svg>
      {v.showPlaces &&
        labels.map((n) => (
          <button
            key={n.name}
            className={'chart-label district-label' + (n.name === v.area ? ' pinned' : '')}
            style={{
              left: n.tx,
              top: n.y,
              ...css({ '--accent': n.data ? carbonColour(n.data.intensity) : 'var(--soft)' }),
            }}
            onClick={() => v.setArea(n.name)}
            aria-pressed={v.area === n.name}
          >
            <span className="country-name">{n.name}</span>
            <b>
              {n.data?.intensity ?? '—'}
              {n.data && <small>g CO₂</small>}
            </b>
          </button>
        ))}
      {info && label && (
        <div className="region-hover">
          <MapPin size={14} />
          {names[label]} · {info.intensity} gCO₂/kWh
        </div>
      )}
      <div className="carbon-scale">
        <span>CO₂ per unit (kWh)</span>
        <i />
        <div>
          <span>0</span>
          <span>200</span>
          <span>400+</span>
        </div>
      </div>
    </>
  )
}
