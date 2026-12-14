import { ChevronDown, MoveDown, MoveUp } from 'lucide-react'
import { areas, regionCodes, type Area, type Consumption } from '../../shared/context.ts'
import { names } from '../../shared/bills.ts'
import { useVoltz } from '../session.tsx'
import { atTime, gbTime, gw, unitPower } from '../format.ts'
import { css, Hero, Kicker, LineItem, More, PanelHeading, Trace } from '../components/Atoms.tsx'

const mixColours: Record<string, string> = {
  wind: '#5af4ce',
  solar: '#ffdb75',
  nuclear: '#c8abff',
  biomass: '#b6db73',
  gas: '#ffae68',
  hydro: '#5a97ff',
  coal: '#b19b99',
  other: '#91a3b4',
  imports: '#79ceff',
}
export function carbonColour(intensity: number) {
  const stops = [
    [70, 240, 198],
    [54, 185, 211],
    [90, 147, 251],
    [186, 157, 243],
    [255, 157, 85],
  ]
  const n = Math.max(0, Math.min(4, intensity / 100)),
    index = Math.min(3, Math.floor(n))
  return (
    'rgb(' +
    stops[index].map((c, i) => Math.round(c + (stops[index + 1][i] - c) * (n - index))).join(',') +
    ')'
  )
}
export function DemandSummary() {
  const v = useVoltz()
  const demand = v.demand
  const forecast = v.demandForecast
  const peak = forecast.toSorted((a, b) => b.value - a.value)[0]
  const transfer = v.feeds.transfers?.data.at(-1)
  const mw = transfer?.scottishTransfer
  return (
    <>
      <div className="main-stat">
        <Kicker>Great Britain</Kicker>
        <Hero
          label="Grid demand"
          value={demand ? gw(demand.value) : '—'}
          unit="GW"
          colour="var(--sea)"
          guide="power"
        >
          <div className="tick-change">
            {demand ? atTime(demand.time) + ' · 30 min average' : 'No recent reading'}
          </div>
        </Hero>
        <p className="reading-context">
          Power needed from the grid after homes and businesses use local generation.
        </p>
      </div>
      <div className="wind-peak">
        <PanelHeading>Next 24 hours</PanelHeading>
        {peak ? (
          <>
            <LineItem
              label="Highest demand expected"
              note={atTime(peak.time)}
              value={unitPower(peak.value)}
              colour="var(--sea)"
            />
            <Trace values={forecast.map((p) => p.value)} color="var(--sea)" />
            <div className="caption">
              <span>{gbTime(forecast[0].time)}</span>
              <span>{gbTime(forecast.at(-1)!.time)}</span>
            </div>
          </>
        ) : (
          <p className="note">Waiting for demand forecasts.</p>
        )}
      </div>
      <section className="division transfer">
        <PanelHeading>Scottish border flows</PanelHeading>
        {transfer && mw !== undefined ? (
          <>
            <div className="detail-measure" style={{ color: 'var(--in)' }}>
              {mw > 0 ? <MoveDown size={25} /> : mw < 0 ? <MoveUp size={25} /> : null}
              {gw(mw)} <small>GW</small>
            </div>
            <p className="note">
              {mw > 0
                ? 'Scotland to England & Wales'
                : mw < 0
                  ? 'England & Wales to Scotland'
                  : 'No net transfer'}
              <br />
              {atTime(transfer.time)} · updated daily
            </p>
          </>
        ) : (
          <p className="note">No transfer data available.</p>
        )}
        <More onClick={() => v.open('regions')}>Compare the three nations</More>
      </section>
    </>
  )
}

export function DemandMix() {
  const v = useVoltz()
  const area = v.area
  const district = area.startsWith('_')
  const rows: Partial<Record<Area, Consumption>> = { ...v.regional?.nations, ...v.regional?.districts }
  const data = rows[area]
  const mix = Object.entries(data?.mix ?? {})
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1])
  return (
    <section className="demand-mix">
      <PanelHeading>Power used by area</PanelHeading>
      <div className="filter-grid area-select">
        <label>
          <select
            aria-label="Electricity consumption area"
            value={area}
            onChange={(e) => {
              v.setArea(e.target.value as Area)
              v.resetMap()
            }}
          >
            {areas.map((code) => (
              <option key={code} value={code}>
                {code === 'GB' ? 'Great Britain' : code}
              </option>
            ))}
            <optgroup label="Distribution areas">
              {regionCodes.map((code) => (
                <option key={code} value={code}>
                  {names[code]}
                </option>
              ))}
            </optgroup>
          </select>
          <ChevronDown size={16} />
        </label>
      </div>
      {data ? (
        <>
          <div className="detail-measure" style={{ color: carbonColour(data.intensity) }}>
            {data.intensity}
            <small>gCO₂/kWh</small>
          </div>
          <p className="reading-context">
            Estimated CO₂ released per unit of electricity used ·{' '}
            {v.regional && atTime(v.regional.time)}
          </p>
          <div className="consumption-list">
            {mix.map(([name, pct]) => (
              <div
                key={name}
                className="consumption"
                style={css({ '--accent': mixColours[name] ?? 'var(--soft)' })}
              >
                <span>{name}</span>
                <div>
                  <i style={{ width: pct + '%' }} />
                </div>
                <b>{pct.toFixed(1)}%</b>
              </div>
            ))}
          </div>
          <p className="note">
            Each share shows where this area’s electricity came from, including power brought in from
            elsewhere.
          </p>
        </>
      ) : (
        <p className="note">No regional estimate for this half hour.</p>
      )}
      {district ? (
        <More
          onClick={() => {
            v.select('Bills')
            v.bill.setRegion(area)
          }}
        >
          See household rates here
        </More>
      ) : (
        <More onClick={() => v.open('regions')}>How to read these estimates</More>
      )}
    </section>
  )
}
