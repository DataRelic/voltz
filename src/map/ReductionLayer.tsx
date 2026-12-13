import { Wind } from 'lucide-react'
import { useVoltz } from '../session.tsx'
import { farmName, unitPower } from '../format.ts'
import type { View } from './camera.ts'

export function ReductionLayer({ view }: { view: View }) {
  const v = useVoltz()
  const cut = v.cut
  if (!cut) return null
  const points = cut.sites
    .flatMap((farm) => {
      const station = v.farms.get(farm.code)
      if (!station) return []
      const point = view.xy([station.lon, station.lat])
      if (!view.visible(point)) return []
      const r = Math.max(2.6, Math.min(11, Math.sqrt(farm.mw) * 0.3)) * (view.scale < 0.36 ? 0.82 : 1)
      return [{ farm, station, point, r, active: farm.code === v.farm?.code }]
    })
    .sort((a, b) => Number(a.active) - Number(b.active) || b.r - a.r)
  const selected = points.find((p) => p.active)
  const compact = view.width < 550
  const x = compact ? 12 : 23
  const y = compact ? 16 : 27
  const w = Math.min(compact ? 126 : 171, view.width * 0.4)
  const height = compact ? 49 : 57
  const left = x + w * 0.62
  const top = y + height - 2
  return (
    <>
      <svg className="map-svg cut-points" width={view.width} height={view.height} aria-hidden="true">
        {selected && v.showPlaces && (
          <path className="cut-pointer" d={'M' + left + ' ' + top + ' L' + selected.point.join(' ')} />
        )}
        {points.map(({ farm, point: [cx, cy], r, active }) => (
          <g
            key={farm.code}
            className={'cut-pin' + (active ? ' active' : '')}
            transform={'translate(' + cx + ' ' + cy + ')'}
            onClick={() => v.setFarmCode(farm.code)}
          >
            <title>
              {farm.name} · {unitPower(farm.mw)} turned down
            </title>
            {active && <circle r={r + 6} fill="none" stroke="#fff4ba" strokeWidth="1.5" />}
            <circle className="cut-glow" r={r + 4} />
            <circle className="cut-core" r={r} />
            <circle fill="#fffdf3" r={r * 0.42} />
          </g>
        ))}
      </svg>
      {selected && v.showPlaces && (
        <div className="cut-callout" style={{ left: x, top: y, width: w, height }}>
          <span>{farmName(selected.farm.code, selected.farm.name, selected.station.name)}</span>
          <b>
            <Wind size={14} />
            {unitPower(selected.farm.mw)} cut
          </b>
        </div>
      )}
    </>
  )
}
