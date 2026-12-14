import { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  MapPin,
  Search,
  Sun,
  X,
} from 'lucide-react'
import { stationSources, type Station } from '../../shared/stations.ts'
import { units } from '../../shared/units.ts'
import { findAt, output } from '../../shared/power.ts'
import { CYCLE, HOUR } from '../../shared/snapshot.ts'
import { atTime, gbTime, gw, num, unitPower } from '../format.ts'
import { useVoltz, type FuelFilter, type CountryFilter } from '../session.tsx'
import {
  Hero,
  Kicker,
  LineItem,
  More,
  PanelHeading,
  ResourceStatus,
  TickChange,
  Trace,
  css,
} from '../components/Atoms.tsx'
import { fuelOptions, FuelMix } from '../components/Fuels.tsx'

export function GenerationSummary() {
  const v = useVoltz()
  const total = output(v.frame)
  const pv = findAt(v.feeds.solar?.data, v.time, HOUR * 1.5)
  const then = findAt(v.history, v.time - CYCLE, CYCLE)
  const transfer = v.feeds.transfers?.data.at(-1)
  return (
    <>
      <div className="main-stat">
        <Kicker>Great Britain · 5 min average</Kicker>
        <Hero label="Power generated" value={gw(total)} unit="GW" colour="var(--in)" guide="power">
          <TickChange delta={then ? total - output(then) : undefined} />
        </Hero>
        <p className="reading-context">
          Power from stations on the main grid. This leaves out most rooftop solar and smaller
          generators.
        </p>
      </div>
      <FuelMix small />
      <div className="division">
        <LineItem
          label={
            <>
              <Sun size={15} color="var(--solar)" /> Solar estimate for GB
            </>
          }
          note={pv ? gbTime(pv.time) : 'Unavailable'}
          value={pv ? unitPower(pv.value) : '—'}
        />
        {v.frame.fuels.PS < 0 && (
          <LineItem label="Used to pump water uphill" value={unitPower(v.frame.fuels.PS)} />
        )}
        {transfer && (
          <LineItem
            label={
              transfer.scottishTransfer > 0
                ? 'From Scotland'
                : transfer.scottishTransfer < 0
                  ? 'Into Scotland'
                  : 'Across the Scottish border'
            }
            note={atTime(transfer.time)}
            value={
              <>
                {transfer.scottishTransfer > 0 ? (
                  <ArrowDown size={15} />
                ) : transfer.scottishTransfer < 0 ? (
                  <ArrowUp size={15} />
                ) : null}
                {unitPower(transfer.scottishTransfer)}
              </>
            }
          />
        )}
        <More onClick={() => v.open('regions')}>Compare the three nations</More>
      </div>
    </>
  )
}

const fuelKeys = Object.keys(fuelOptions) as FuelFilter[]
export function StationFinder() {
  const v = useVoltz()
  const [limit, setLimit] = useState(40)
  const reset = () => {
    v.setFuel('all')
    v.setCountry('All GB')
    v.setQuery('')
    v.setWithPlan(false)
    v.resetMap()
    setLimit(40)
  }
  if (v.site) return <SiteDetail site={v.site} />
  return (
    <section className="finder">
      <PanelHeading
        action={
          <button className="text-button" onClick={reset}>
            Reset
          </button>
        }
      >
        Power stations
      </PanelHeading>
      <label className="search">
        <Search size={16} />
        <input
          type="search"
          autoComplete="off"
          spellCheck={false}
          autoCapitalize="none"
          autoCorrect="off"
          value={v.query}
          onChange={(e) => {
            v.setQuery(e.target.value)
            v.resetMap()
            setLimit(40)
          }}
          placeholder="Search stations"
          aria-label="Search stations"
        />
        {v.query && (
          <button aria-label="Clear search" onClick={() => v.setQuery('')}>
            <X size={15} />
          </button>
        )}
      </label>
      <div className="filter-grid">
        <label>
          <select
            aria-label="Fuel type"
            value={v.fuel}
            onChange={(e) => {
              v.setFuel(e.target.value as FuelFilter)
              v.resetMap()
              setLimit(40)
            }}
          >
            {fuelKeys.map((k) => (
              <option key={k} value={k}>
                {fuelOptions[k].name}
              </option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
        <label>
          <select
            aria-label="Country"
            value={v.country}
            onChange={(e) => {
              v.setCountry(e.target.value as CountryFilter)
              v.resetMap()
              setLimit(40)
            }}
          >
            {['All GB', 'Scotland', 'England', 'Wales'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <ChevronDown size={14} />
        </label>
      </div>
      {(v.plan || v.withPlan) && (
        <label className="check">
          <input
            type="checkbox"
            checked={v.withPlan}
            onChange={(e) => {
              v.setWithPlan(e.target.checked)
              v.resetMap()
              setLimit(40)
            }}
          />
          Show planned power only
        </label>
      )}
      {!v.stations.length ? (
        <ResourceStatus />
      ) : (
        <>
          <div className="caption result-count">
            <span>{num(v.filtered.length)} sites</span>
            <span>
              {v.withPlan ? 'Plan · ' + (v.plan ? gbTime(v.plan.time) : '—') : 'Maximum output'}
            </span>
          </div>
          <div className="station-list scroll-area" key={v.query + v.country + v.fuel + v.withPlan}>
            {!v.filtered.length && (
              <p className="note">
                No sites match these filters.{' '}
                <button className="text-button" onClick={reset}>
                  Show all stations
                </button>
              </p>
            )}
            {v.filtered.slice(0, limit).map((s) => {
              const { Icon, name, color } = fuelOptions[s.fuel]
              const mw = v.withPlan ? v.plan?.mw[s.id] : s.capacity
              return (
                <button
                  key={s.id}
                  className="station-row"
                  onClick={() => v.showStation(s)}
                  style={css({ '--accent': color })}
                >
                  <Icon size={16} />
                  <span>
                    <b title={s.name}>{s.name}</b>
                    <small>
                      {name} · {s.country}
                    </small>
                  </span>
                  <strong>{mw !== undefined ? (mw < 0 ? '−' : '') + unitPower(mw) : '—'}</strong>
                </button>
              )
            })}
            {v.filtered.length > limit && (
              <button className="more" onClick={() => setLimit((n) => n + 60)}>
                Show more stations
                <ChevronDown size={14} />
              </button>
            )}
          </div>
        </>
      )}
      <button className="subtle-link" onClick={() => v.open('sources')}>
        Which stations are included? <ChevronRight size={13} />
      </button>
    </section>
  )
}

function SiteDetail({ site }: { site: Station }) {
  const v = useVoltz()
  const { color, Icon, name } = fuelOptions[site.fuel]
  const source = stationSources[site.source]
  const scheduled = v.plan?.mw[site.id]
  const recent =
    v.feeds.plans?.data.filter((p) => Date.parse(p.time) <= v.time && p.mw[site.id] !== undefined) ?? []
  const cut = v.reductionsData.events.findLast((c) =>
    c.sites.some((s) => v.farms.get(s.code)?.id === site.id),
  )
  const reduction = cut?.sites.find((s) => v.farms.get(s.code)?.id === site.id)
  function close() {
    v.setSite(undefined)
    v.resetMap()
  }
  return (
    <section className="site-detail">
      <PanelHeading back={close}>Station profile</PanelHeading>
      <div className="profile-name">
        <Icon size={26} color={color} />
        <h3>{site.name}</h3>
      </div>
      <p className="note">
        {name} · {site.country}
      </p>
      <div className="division">
        <Kicker>Rated maximum output</Kicker>
        <div style={{ color }} className="detail-measure">
          {site.capacity.toLocaleString('en-GB', { maximumFractionDigits: 2 })}
          <small>MW</small>
        </div>
        <div className="note">
          <MapPin size={13} />
          {' ' + Math.abs(site.lat).toFixed(3)}° N, {Math.abs(site.lon).toFixed(3)}°{' '}
          {site.lon < 0 ? 'W' : 'E'}
        </div>
      </div>
      <div className="division">
        {scheduled !== undefined && v.plan ? (
          <>
            <LineItem
              label={scheduled < 0 ? 'Planned power use' : 'Planned output'}
              note={atTime(v.plan.time) + ' · 30 min average'}
              value={unitPower(scheduled)}
              colour="var(--in)"
            />
            {recent.length > 2 && <Trace values={recent.map((r) => r.mw[site.id])} />}
            <p className="note">
              This is the station’s plan for that half hour. Actual output can change if the grid
              operator asks it to adjust.
            </p>
            <p className="code">Unit IDs · {units[site.id]?.join(' · ')}</p>
          </>
        ) : (
          <p className="note">
            {units[site.id]
              ? 'No plan available for this period.'
              : 'We don’t have output plans for this station.'}{' '}
            The number above shows how much power the station was designed to produce.
          </p>
        )}
        {cut && reduction && (
          <button
            className="cut-detail"
            onClick={() => {
              v.select('Wind', 'Reductions')
              v.chooseCut(cut.time)
              v.setFarmCode(reduction.code)
            }}
          >
            <LineItem label="Wind power cut" note={atTime(cut.time)} value={unitPower(reduction.mw)} />
          </button>
        )}
      </div>
      <a className="more" href={source.url} target="_blank" rel="noreferrer">
        {source.name}
        <ExternalLink size={14} />
      </a>
      <More onClick={close}>Back to station list</More>
    </section>
  )
}
