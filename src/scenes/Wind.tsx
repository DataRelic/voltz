import { ArrowUp, ChevronRight, Wind } from 'lucide-react'
import { weatherSites } from '../../shared/context.ts'
import { findAt } from '../../shared/power.ts'
import { CYCLE, HOUR } from '../../shared/snapshot.ts'
import { units } from '../../shared/units.ts'
import { atTime, clockDirection, gbTime, gw, num, unitPower } from '../format.ts'
import { useVoltz } from '../session.tsx'
import {
  Hero,
  Kicker,
  LineItem,
  More,
  PanelHeading,
  Tabs,
  TickChange,
  Trace,
} from '../components/Atoms.tsx'
import { ReductionSummary } from './Reductions.tsx'

export function WindSummary() {
  const v = useVoltz()
  return (
    <>
      <Tabs
        label="Wind view"
        items={['Wind & forecast', 'Reductions'] as const}
        selected={v.reductions ? 'Reductions' : 'Wind & forecast'}
        change={(t) => v.select('Wind', t === 'Reductions' ? 'Reductions' : undefined)}
      />
      {v.reductions ? <ReductionSummary /> : <WindForecast />}
    </>
  )
}

function WindForecast() {
  const v = useVoltz()
  const fc = v.market?.windForecast ?? []
  const next = fc.filter(
    (p) => Date.parse(p.time) > v.current && Date.parse(p.time) <= v.current + 24 * HOUR,
  )
  const peak = next.toSorted((a, b) => b.value - a.value)[0]
  const at = v.windAtTarget
  const wind = v.forecast ? at?.value : v.frame.fuels.WIND
  const then = findAt(v.history, v.time - CYCLE, CYCLE)
  const cut = v.reductionsData.events.at(-1)
  return (
    <>
      <div className="main-stat">
        <Hero
          label={v.forecast ? 'Wind forecast' : 'Wind power in GB'}
          guide="power"
          value={wind !== undefined ? gw(wind) : '—'}
          unit="GW"
          colour="var(--in)"
        >
          {v.forecast ? (
            <div className="tick-change">
              {at ? 'Forecast for ' + atTime(at.time) : 'No forecast for this hour'}
            </div>
          ) : (
            <TickChange delta={then ? v.frame.fuels.WIND - then.fuels.WIND : undefined} />
          )}
        </Hero>
        <p className="reading-context">
          {v.forecast
            ? 'Power expected from the GB wind farms the grid operator monitors.'
            : 'Power from monitored wind farms. The map shows wind speed.'}
        </p>
      </div>
      <section className="wind-peak">
        <PanelHeading>Next 24 hours</PanelHeading>
        {peak ? (
          <>
            <LineItem
              label="Expected peak output"
              note={atTime(peak.time)}
              value={unitPower(peak.value)}
              colour="var(--sea)"
            />
            <Trace values={next.map((p) => p.value)} color="var(--sea)" />
            <div className="caption">
              <span>{gbTime(next[0].time)}</span>
              <span>{gbTime(next.at(-1)!.time)}</span>
            </div>
            <More onClick={() => v.seek(Date.parse(peak.time))}>See peak on map</More>
          </>
        ) : (
          <p className="note">Waiting for the wind generation forecast.</p>
        )}
      </section>
      <section className="division">
        <PanelHeading>Wind output reduced</PanelHeading>
        {cut ? (
          <>
            <LineItem
              label="Latest cut · 30 min average"
              note={atTime(cut.time)}
              value={unitPower(cut.totalMw)}
              colour="var(--out)"
            />
            <More onClick={() => v.select('Wind', 'Reductions')}>Which farms were affected?</More>
          </>
        ) : (
          <p className="note">No recent wind reductions available.</p>
        )}
      </section>
    </>
  )
}

export function WindSites() {
  const v = useVoltz()
  const selected = weatherSites[v.windSite]
  const reading = v.weather?.sites[v.windSite]
  const hours = v.feeds.wind?.data.filter((f) => Date.parse(f.time) > v.target).slice(0, 12) ?? []
  const station = v.stations.find((s) =>
    units[s.id]?.some((key) => key.startsWith(selected.code + '-')),
  )
  return (
    <section className="wind-sites">
      <PanelHeading>Wind at turbine height</PanelHeading>
      <p className="note">
        <a className="weather-source" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
          Open-Meteo
        </a>
        {' · '}120 m · {v.weather ? atTime(v.weather.time) : 'unavailable'}
      </p>
      <div className="wind-list">
        {weatherSites.map((place, i) => {
          const w = v.weather?.sites[i]
          return (
            <button
              key={i}
              aria-pressed={i === v.windSite}
              className="wind-row"
              onClick={() => {
                v.setWindSite(i)
                v.resetMap()
              }}
            >
              <Wind size={16} />
              <span>{place.name}</span>
              {w ? (
                <>
                  <ArrowUp
                    size={16}
                    aria-label={'From ' + clockDirection(w[1])}
                    style={{ transform: 'rotate(' + (w[1] + 180) + 'deg)' }}
                  />
                  <strong>
                    {w[0].toFixed(1)} <small>mph</small>
                  </strong>
                </>
              ) : (
                <span>—</span>
              )}
            </button>
          )
        })}
      </div>
      <div className="division">
        <Kicker>{selected.place}</Kicker>
        {reading ? (
          <p className="wind-sentence">
            From {clockDirection(reading[1])} at <strong>{reading[0].toFixed(1)} mph</strong>
          </p>
        ) : (
          <p className="note">Wind speed unavailable</p>
        )}
        <div className="hourly">
          {hours
            .filter((_, index) => index % 3 === 0)
            .map((f) => (
              <button
                key={f.time}
                onClick={() => v.seek(Date.parse(f.time))}
                title={'Wind from ' + clockDirection(f.sites[v.windSite][1]) + ' at ' + atTime(f.time)}
              >
                <span>{gbTime(f.time)}</span>
                <ArrowUp
                  size={15}
                  style={{ transform: 'rotate(' + (f.sites[v.windSite][1] + 180) + 'deg)' }}
                />
                <b>
                  {num(f.sites[v.windSite][0])} <small>mph</small>
                </b>
              </button>
            ))}
        </div>
        {station && (
          <button
            className="more"
            onClick={() => {
              v.select('Generation')
              v.showStation(station)
            }}
          >
            {selected.name} station profile
            <ChevronRight size={14} />
          </button>
        )}
      </div>
    </section>
  )
}
