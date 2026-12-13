import { useState } from 'react'
import { MINUTE } from '../../shared/snapshot.ts'
import { findAt, neighbours, netFor, type Cable } from '../../shared/power.ts'
import type { Point } from '../../shared/geo.ts'
import { useVoltz } from '../session.tsx'
import { euros, num } from '../format.ts'
import { FlowIcon, flowColour, css } from '../components/Atoms.tsx'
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

export function CableMap({ view }: { view: View }) {
  const v = useVoltz()
  const [hover, setHover] = useState<string>()
  const picked = hover ?? v.neighbour
  const markets = v.scene === 'Costs'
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
                const mw = v.frame.links[c.id],
                  colour = flowColour(mw)
                const { d, a, b, angle, length, mid } = curve(c, view, mw > 0)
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
                        {length > 20 && (
                          <path
                            d="M-5 -3.7L4 0L-5 3.7L-3.1 0Z"
                            className="chevron"
                            transform={
                              'translate(' +
                              mid.join(' ') +
                              ') rotate(' +
                              angle +
                              ') scale(' +
                              (length < 35 ? 0.68 : tiny ? 0.86 : 1.15) +
                              ')'
                            }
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
                      onClick={() => v.showLink(n.slug)}
                    >
                      <title>
                        {c.name +
                          ' · ' +
                          num(Math.abs(mw)) +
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
        const net = netFor(v.frame, n)
        const point = view.xy(n.label)
        if (!view.visible(point, -30)) return null
        const info = n.zone && v.feeds[n.zone]?.data
        const price = info && findAt(info.prices, v.time, info.interval * MINUTE)
        const flow =
          net === 0 ? 'no net flow' : num(Math.abs(net)) + ' MW ' + (net > 0 ? 'to GB' : 'from GB')
        const offsets: Record<string, Point> = {
          no: [3, -Math.max(3, 25 - 45 * scale)],
          dk: [5, -Math.max(5, 24 - 55 * scale)],
          be: [Math.max(0, 39 - 75 * scale), 3],
          fr: [3, -5],
          ie: [-Math.max(0, 39 - 67 * scale), 0],
          ni: [-Math.max(0, 42 - 57 * scale), -6],
          nl: [Math.max(4, 43 - 66 * scale), -4],
        }
        const [x, y] = offsets[n.slug]
        const pos: Point = [
          Math.min(view.width - pad, Math.max(pad, point[0] + x)),
          Math.min(view.height - 24, Math.max(24, point[1] + y)),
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
            onClick={() => v.showLink(n.slug)}
            aria-pressed={v.neighbour === n.slug}
            style={{ ...locate(pos), ...css({ '--accent': flowColour(net) }) }}
          >
            <span className="country-name">{n.short}</span>
            {markets ? (
              <span className="map-price">{n.zone ? (price ? euros(price.value) : '—') : 'SEM ↗'}</span>
            ) : (
              <span className="map-flow">
                <FlowIcon value={net} size={14} />
                {num(Math.abs(net))}
                <small>MW</small>
              </span>
            )}
            <span className="sr">
              {n.slug === 'ni' ? 'Northern Ireland, ' : ''}
              {markets && price ? ' per MWh, ' : ', '}
              {flow}
            </span>
          </button>
        )
      })}
    </>
  )
}
