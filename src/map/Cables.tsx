import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { MINUTE } from '../../shared/snapshot.ts'
import { findAt, neighbours, netFor, type Cable } from '../../shared/power.ts'
import type { Point } from '../../shared/geo.ts'
import { useVoltz } from '../session.tsx'
import { euros, flowMw } from '../format.ts'
import { flowDirection, flowColour, css } from '../components/Atoms.tsx'
import { locate, type View } from './camera.ts'

function curve(c: Cable, view: View, reverse: boolean) {
  let a = view.xy(c.from),
    b = view.xy(c.to)
  const dx = b[0] - a[0],
    dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  const bend = (view.scale * c.bend) / length
  const k = [(a[0] + b[0]) / 2 - dy * bend, (a[1] + b[1]) / 2 + dx * bend]
  if (reverse) [a, b] = [b, a]
  const mid: Point = [(a[0] + 2 * k[0] + b[0]) / 4, (a[1] + 2 * k[1] + b[1]) / 4]
  const angle = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI
  return { a, b, mid, length, angle, d: 'M' + a.join(',') + 'Q' + k.join(',') + ' ' + b.join(',') }
}

function DirectionArrows({
  route,
  load,
  motion,
}: {
  route: ReturnType<typeof curve>
  load: number
  motion: boolean
}) {
  const { d, length, angle, mid } = route
  const count = Math.min(5, Math.max(1, Math.round(length / 110)))
  const duration = Math.max(1.7, length / (46 + 30 * Math.min(1, load)))
  const size = length < 42 ? 0.62 : length < 72 ? 0.82 : 1
  const head = <path d="M-8 -7L8 0L-8 7L-4 0Z" className="chevron" transform={'scale(' + size + ')'} />
  if (!motion || length < 118)
    return <g transform={'translate(' + mid.join(' ') + ') rotate(' + angle + ')'}>{head}</g>
  return Array.from({ length: count }, (_, index) => {
    const begin = (-duration * (index + 0.5)) / count + 's'
    return (
      <g key={index}>
        <animateMotion
          path={d}
          rotate="auto"
          dur={duration + 's'}
          begin={begin}
          repeatCount="indefinite"
        />
        <animate
          attributeName="opacity"
          values="0;1;1;0"
          keyTimes="0;0.12;0.88;1"
          dur={duration + 's'}
          begin={begin}
          repeatCount="indefinite"
        />
        {head}
      </g>
    )
  })
}

export function CableMap({ view }: { view: View }) {
  const v = useVoltz()
  const [hover, setHover] = useState<string>()
  const picked = hover ?? v.neighbour
  const markets = v.scene === 'Costs'
  const links = v.reductions ? v.cut?.links : v.frame.links
  if (!links) return null
  const choose = (slug: string) => {
    if (v.reductions) {
      v.setNeighbour(slug)
      v.open('cables')
    } else v.showLink(slug)
  }
  const scale = view.scale
  const tiny = scale < 0.36
  const pad = tiny ? 40 : 48
  return (
    <>
      {v.showRoutes && (
        <svg width={view.width} height={view.height} className="map-svg cable-map" aria-hidden="true">
          {neighbours.map((n) => (
            <g key={n.slug} className={picked && picked !== n.slug ? 'dimmed' : ''}>
              {n.cables.map((c) => {
                const mw = links[c.id],
                  colour = flowColour(mw)
                const route = curve(c, view, mw > 0)
                const { d, a, b, length } = route
                const stroke = (tiny ? 1.05 : 1.45) + Math.min(1.7, Math.sqrt(Math.abs(mw) / 1000))
                const selected = picked === n.slug
                const r = length < 36 ? 1.85 : tiny ? 2.45 : 3.05
                return (
                  <g
                    key={c.id}
                    style={css({
                      '--line': colour,
                      '--size': stroke + 'px',
                      '--speed': 2.4 - 1.6 * Math.min(1, Math.abs(mw) / c.capacity) + 's',
                    })}
                    className={'cable' + (mw === 0 ? ' idle' : '') + (selected ? ' selected' : '')}
                  >
                    <path d={d} className="wire-halo" />
                    <path d={d} className="wire" />
                    {mw !== 0 && (
                      <>
                        {v.motion && <path d={d} className="current" />}
                        {length > 15 && (
                          <DirectionArrows
                            route={route}
                            load={Math.abs(mw) / c.capacity}
                            motion={v.motion}
                          />
                        )}
                      </>
                    )}
                    {[a, b].map(([x, y], i) => (
                      <g key={i}>
                        <circle cx={x} cy={y} r={r * 2.7} className="pulse" />
                        <circle cx={x} cy={y} r={r + 1} className="port" />
                        <circle cx={x} cy={y} r={r * 0.57} className="port-core" />
                      </g>
                    ))}
                    <path
                      className="wire-hit"
                      d={d}
                      onPointerEnter={() => setHover(n.slug)}
                      onPointerLeave={() => setHover(undefined)}
                      onClick={() => choose(n.slug)}
                    >
                      <title>
                        {c.name +
                          ' · ' +
                          flowMw(mw) +
                          ' MW ' +
                          (mw > 0 ? 'to GB' : mw < 0 ? 'from GB' : '')}
                      </title>
                    </path>
                  </g>
                )
              })}
            </g>
          ))}
        </svg>
      )}
      {neighbours.map((n) => {
        const net = netFor({ links }, n)
        const point = view.xy(n.label)
        if (!view.visible(point, -30)) return null
        const info = n.zone && v.feeds[n.zone]?.data
        const price = info && findAt(info.prices, v.time, info.interval * MINUTE)
        const flow = net === 0 ? 'no net flow' : flowMw(net) + ' MW ' + (net > 0 ? 'to GB' : 'from GB')
        const offsets: Record<string, Point> = {
          no: !markets && view.width >= 480 ? [61, 18] : [3, -Math.max(3, 25 - 45 * scale)],
          dk: [5, -Math.max(5, 24 - 55 * scale)],
          be: [Math.max(0, 39 - 75 * scale), !markets && tiny ? 8 : 3],
          fr: [view.width < 380 && markets ? -21 : 3, view.width < 380 ? -15 : -5],
          ie: [-Math.max(0, 39 - 67 * scale), 0],
          ni: [-Math.max(0, 42 - 57 * scale), -6],
          nl: [Math.max(4, 43 - 66 * scale), !markets && tiny ? -8 : -4],
        }
        const [x, y] = offsets[n.slug]
        const centre = view.xy([-2, 54])
        const bearing =
          (Math.atan2(centre[1] - point[1], centre[0] - point[0]) * 180) / Math.PI + (net < 0 ? 180 : 0)
        const border = markets ? 24 : tiny ? 30 : 36
        const pos: Point = [
          Math.min(view.width - pad, Math.max(pad, point[0] + x)),
          Math.min(
            view.height - border,
            Math.max(border, point[1] + y + (markets ? 0 : n.slug === 'no' ? -9 : 0)),
          ),
        ]
        return (
          <button
            key={n.slug}
            className={
              'chart-label country-label ' +
              n.slug +
              (v.neighbour === n.slug ? ' pinned' : '') +
              (picked && picked !== n.slug ? ' quiet' : '')
            }
            title={n.name + ' · ' + flow}
            onFocus={() => setHover(n.slug)}
            onBlur={() => setHover(undefined)}
            onPointerEnter={() => setHover(n.slug)}
            onPointerLeave={() => setHover(undefined)}
            onClick={() => choose(n.slug)}
            aria-pressed={v.neighbour === n.slug}
            style={{ ...locate(pos), ...css({ '--accent': flowColour(net) }) }}
          >
            <span className="country-name">{n.short}</span>
            {markets ? (
              <span className="map-price">
                {n.zone ? (
                  price ? (
                    <>
                      {euros(price.value)}
                      <small>/MWh</small>
                    </>
                  ) : (
                    '—'
                  )
                ) : (
                  'Details ›'
                )}
              </span>
            ) : (
              <>
                <span className="map-flow">
                  {flowMw(net)}
                  <small>MW</small>
                </span>
                <span className="flow-direction">
                  {net !== 0 && (
                    <ArrowRight
                      aria-hidden="true"
                      size={13}
                      strokeWidth={2.6}
                      style={{ transform: 'rotate(' + bearing + 'deg)' }}
                    />
                  )}
                  {flowDirection(net)}
                </span>
              </>
            )}
            <span className="sr">
              {n.slug === 'ni' ? 'Northern Ireland, ' : ''}
              {markets ? ', ' + flow : ''}
            </span>
          </button>
        )
      })}
    </>
  )
}
