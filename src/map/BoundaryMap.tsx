import { useState } from 'react'
import { boundaries } from '../../shared/boundaries.ts'
import { useVoltz } from '../session.tsx'
import { gbDay, largeMoney, money } from '../format.ts'
import { css } from '../components/Atoms.tsx'
import type { View } from './camera.ts'

export function BoundaryMap({ view }: { view: View }) {
  const v = useVoltz()
  const [hover, setHover] = useState<string>()
  const marked = hover ?? v.boundary
  const rows = v.feeds.constraints?.data.filter((x) => x.date === v.network?.date) ?? []
  const points = boundaries.map((b) => {
    const route = b.path.map((p) => view.xy(p))
    const [x, y] = route[b.side === 'left' ? 0 : route.length - 1]
    const inset = Math.max(54, view.width * 0.135)
    const tx = b.side === 'left' ? inset : view.width - inset
    const ty = view.height * b.row
    const price = rows.find((r) => r.boundary === b.id)?.costGbp
    const color =
      price === undefined || price === 0 ? '#99b3c9' : price < 0 ? 'var(--in)' : 'var(--out)'
    const active = marked === b.id
    return { ...b, x, y, tx, ty, route, color, active, price, visible: view.visible([x, y]) }
  })
  function choose(id: string) {
    v.setBoundary(id)
    v.setExpanded(false)
  }
  return (
    <>
      <svg className="map-svg boundaries" width={view.width} height={view.height} aria-hidden="true">
        {points.map((b) => (
          <g
            key={b.id}
            stroke={b.color}
            className={b.active ? 'active' : ''}
            opacity={marked && !b.active ? 0.6 : 1}
          >
            <polyline
              className="boundary-line"
              strokeWidth={b.active ? 3 : 2.2}
              strokeDasharray={b.price ? '8 3' : '4 4'}
              points={b.route.map((p) => p.join(',')).join(' ')}
            />
            {b.visible && v.showPlaces && (
              <>
                <path
                  strokeOpacity=".67"
                  strokeWidth="1"
                  d={'M' + b.x + ' ' + b.y + ' L' + b.tx + ' ' + b.ty}
                  fill="none"
                />
                <circle cx={b.x} cy={b.y} r="3" fill="#06131e" strokeWidth="1.5" />
              </>
            )}
            <polyline
              className="wire-hit"
              points={b.route.map((p) => p.join(',')).join(' ')}
              onClick={() => choose(b.id)}
              onPointerEnter={() => setHover(b.id)}
              onPointerLeave={() => setHover(undefined)}
            />
          </g>
        ))}
      </svg>
      {v.showPlaces &&
        points
          .filter((b) => b.visible)
          .map((b) => (
            <button
              key={b.id}
              className={'chart-label boundary-label' + (b.active ? ' pinned' : '')}
              style={{ left: b.tx, top: b.ty, ...css({ '--accent': b.color }) }}
              aria-pressed={v.boundary === b.id}
              title={
                b.label + ' (' + b.id + ') · ' + (b.price === undefined ? 'No data' : money(b.price))
              }
              onPointerEnter={() => setHover(b.id)}
              onPointerLeave={() => setHover(undefined)}
              onClick={() => choose(b.id)}
            >
              <span>{b.label}</span>
              <b>{b.price === undefined ? '—' : largeMoney(b.price)}</b>
            </button>
          ))}
      <span className="boundary-caption">
        Power line limits
        <br />
        {v.network ? gbDay(v.network.date) : 'No data'} · approximate
      </span>
    </>
  )
}
