import {
  Atom,
  BatteryCharging,
  Droplets,
  Flame,
  Leaf,
  Sun,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useVoltz, type FuelFilter } from '../session.tsx'
import { output, sum } from '../../shared/power.ts'
import type { GridFrame } from '../../shared/grid.ts'
import { gw, unitPower } from '../format.ts'
import { css, More, PanelHeading } from './Atoms.tsx'

export const fuelOptions: Record<FuelFilter, { name: string; Icon: LucideIcon; color: string }> = {
  all: { name: 'All sources', Icon: Zap, color: '#e2eff5' },
  anyWind: { name: 'Wind', Icon: Wind, color: '#53efd0' },
  wind: { name: 'Onshore wind', Icon: Wind, color: '#53efd0' },
  offshore: { name: 'Offshore wind', Icon: Waves, color: '#51c9fb' },
  gas: { name: 'Gas', Icon: Flame, color: '#ffae68' },
  nuclear: { name: 'Nuclear', Icon: Atom, color: '#b396ff' },
  biomass: { name: 'Biomass', Icon: Leaf, color: '#b6db73' },
  hydro: { name: 'Hydro', Icon: Droplets, color: '#5a97ff' },
  solar: { name: 'Solar', Icon: Sun, color: '#ffdc6b' },
  storage: { name: 'Pumped storage', Icon: BatteryCharging, color: '#ed84ad' },
}
export function fuelParts(frame: GridFrame) {
  const groups: {
    id: FuelFilter
    name?: string
    codes: string[]
    color?: string
    Icon?: LucideIcon
  }[] = [
    { id: 'anyWind', name: 'Wind', codes: ['WIND'] },
    { id: 'gas', codes: ['CCGT', 'OCGT'] },
    { id: 'nuclear', codes: ['NUCLEAR'] },
    { id: 'biomass', codes: ['BIOMASS'] },
    { id: 'hydro', codes: ['NPSHYD'] },
    { id: 'storage', name: 'Storage', codes: ['PS'] },
  ]
  const allCodes = groups.flatMap((g) => g.codes)
  groups.push({
    id: 'all',
    name: 'Other',
    codes: Object.keys(frame.fuels).filter((k) => !allCodes.includes(k)),
    color: '#91a3b4',
    Icon: Zap,
  })
  return groups
    .map((g) => ({
      ...fuelOptions[g.id],
      ...g,
      mw: sum(g.codes.map((k) => Math.max(frame.fuels[k] ?? 0, 0))),
    }))
    .filter((g) => g.mw > 0)
    .sort((a, b) => b.mw - a.mw)
}
export function FuelMix({ small = false }: { small?: boolean }) {
  const v = useVoltz(),
    total = output(v.frame)
  const parts = fuelParts(v.frame)
  let degrees = -90
  function go(id: FuelFilter) {
    if (v.scene !== 'Generation') v.select('Generation')
    v.resetMap()
    v.setWithPlan(false)
    v.setFuel(id)
    v.setQuery('')
    v.setSite(undefined)
  }
  return (
    <section className={'mix' + (small ? ' mix-small' : '')}>
      <PanelHeading>{small ? 'Power by source' : 'Power made in GB'}</PanelHeading>
      {!small && (
        <button className="ring" onClick={() => go('all')}>
          <svg viewBox="0 0 206 206" aria-hidden="true">
            <circle
              cx="103"
              cy="103"
              r="100"
              pathLength={120}
              strokeWidth="3"
              stroke="#516578"
              opacity=".65"
              fill="none"
              strokeDasharray=".16 .84"
            />
            <circle cx="103" cy="103" r="69" stroke="#23404c" strokeWidth=".8" fill="none" />
            {parts.map((item) => {
              const p = item.mw / total
              const a = degrees
              degrees += p * 360
              return (
                <circle
                  key={item.id}
                  cx="103"
                  cy="103"
                  r="84"
                  fill="none"
                  pathLength="100"
                  stroke={item.color}
                  strokeWidth="17"
                  strokeDasharray={Math.max(p * 100 - 0.48, p * 45) + ' 100'}
                  transform={'rotate(' + (a + 0.86) + ' 103 103)'}
                />
              )
            })}
          </svg>
          <span className="ring-inside">
            <span>Grid output</span>
            <strong>{gw(total)}</strong>
            <span>GW</span>
          </span>
          <span className="sr">Explore generation and station map</span>
        </button>
      )}
      <div className="fuel-list">
        {parts.map(({ id, name, color, mw }) => (
          <button
            className="fuel-row"
            key={id}
            onClick={() => go(id)}
            style={css({ '--accent': color })}
          >
            <i />
            <span className="fuel-name">{name}</span>
            <b>{unitPower(mw)}</b>
            <span>{((100 * mw) / total).toFixed(1)}%</span>
          </button>
        ))}
      </div>
      {!small && <More onClick={() => go('all')}>Explore power stations</More>}
    </section>
  )
}
