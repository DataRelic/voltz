import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { stationAttributions, stationSources } from '../../shared/stations.ts'
import { quarters } from '../../shared/bills.ts'
import { benchmarkSource } from '../../shared/benchmark.ts'
import { references } from '../../shared/evidence.ts'
import { euroZones } from '../../shared/context.ts'
import type { Key } from '../../shared/snapshot.ts'
import { useVoltz } from '../session.tsx'
import { atTime, zone } from '../format.ts'
import { Kicker } from './Atoms.tsx'

export function Outside({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a className="outside" href={href} target="_blank" rel="noreferrer">
      {children}
      <ExternalLink size={12} />
    </a>
  )
}
const neso = 'https://www.neso.energy/data-portal/'
const elexon = 'https://bmrs.elexon.co.uk/'
const sources: [Key, string, string][] = [
  ['grid', 'Elexon · Generation and links', elexon + 'generation-by-fuel-type'],
  ['market', 'Elexon · Demand, market and frequency', elexon + 'api-documentation/endpoint'],
  ['plans', 'Elexon · Final Physical Notifications', elexon + 'balancing-mechanism-market-view'],
  ['solar', 'Sheffield Solar · PV_Live', 'https://www.solar.sheffield.ac.uk/api/'],
  ['regions', 'NESO · Carbon Intensity', 'https://carbonintensity.org.uk/'],
  ['wind', 'Open-Meteo · 120 m wind', 'https://open-meteo.com/en/docs'],
  ['transfers', 'NESO · Demand and transfers', neso + 'daily-demand-update'],
  ['curtailment', 'NESO · Wind reductions', neso + 'wind-bmu-boa-volumes'],
  ['windBids', 'Elexon · Wind bids and payments', references.bids],
  [
    'balancing',
    'NESO · Daily balancing costs',
    neso + 'daily-balancing-costs-balancing-services-use-of-system',
  ],
  ['network', 'NESO · GB constraint breakdown', neso + 'constraint-breakdown'],
  ['constraints', 'NESO · Thermal constraints', neso + 'thermal-constraint-costs'],
  ...euroZones.map((k): [Key, string, string] => [
    k,
    'Energy-Charts · ' + k,
    'https://api.energy-charts.info/',
  ]),
]

export function Sources() {
  const v = useVoltz()
  const market = v.market
  return (
    <>
      <Kicker>Great Britain · All times UK</Kicker>
      <p>
        Latest complete grid interval starts at{' '}
        <b>
          {atTime(v.current)} {zone(v.current)}
        </b>
        . Live follows the latest publication. Power readings average five minutes and typically arrive
        several minutes later. Replay follows interval start times.
      </p>
      {v.delayed && (
        <p className="notice">
          The grid feed is delayed. Displaying the last complete readings. Voltz will retry
          automatically.
        </p>
      )}
      <div className="data-status">
        <div className="caption">
          <span>Source</span>
          <span>Last successful check</span>
        </div>
        {sources.map(([key, title, href]) => {
          const entry = v.feeds[key],
            failed = v.data.failed.includes(key)
          return (
            <div key={key} className="source-row">
              <Outside href={href}>{title}</Outside>
              <span className={failed ? 'notice' : ''}>
                {failed ? 'Retrying ' : ''}
                {entry ? atTime(entry.updated) : !failed ? 'Pending' : '—'}
              </span>
            </div>
          )
        })}
      </div>
      {!!market?.warnings.length && (
        <p className="notice">
          Waiting for fresh {market.warnings.map((x) => x.series).join(', ')} data. Previous readings
          may still be visible.
        </p>
      )}
      <p>
        Each feed updates independently. Times above show when Voltz fetched a source. The date on each
        figure is the period it covers. Delays in one feed leave the others running.
      </p>
      <h3>Grid and generation</h3>
      <p>
        Generation comes from Elexon’s FUELINST series. We sum positive domestic readings. Gas combines
        CCGT and OCGT. Storage contributes while discharging. Pumping is shown as a load. Embedded
        generation is often outside these meters, especially rooftop solar.
      </p>
      <p>
        INDO demand excludes interconnector, pumping and station transformer demand. Solar is a separate
        national PV_Live estimate, time-shifted from interval end to start. Carbon intensity is NESO’s
        regional consumption forecast. Wind forecasts cover farms with operational meters. Frequency
        only has a recent ten-minute trace.
      </p>
      <p>
        Interconnector flows are positive into GB. Arrows trace schematic routes. A cable’s rated
        maximum can differ from its available capacity.
      </p>
      <Outside href="https://www.ofgem.gov.uk/sites/default/files/2026-01/State-of-the-Market-Energy-Infrastructure-Highlights-January-2026.pdf#page=25">
        Ofgem interconnector ratings
      </Outside>
      <h3>Stations and weather</h3>
      <p>
        The atlas includes operational renewable sites from 5 MW, gas stations from 100 MW, nuclear
        stations and pumped storage. It omits batteries and many small generators. Published solar
        capacities may use different AC or DC ratings. Locations are approximate.
      </p>
      <p>
        Where available, planned output is the half-hour average of the final notifications for matched
        generating units. Any subsequent balancing action can change actual production. We omit a site
        if a linked unit is missing.
      </p>
      <p>
        Open-Meteo supplies hourly 120 m wind models. The animated field interpolates direction and
        speed across 63 points. Each of seven farms has a separate local model sample. Particle speed is
        illustrative.
      </p>
      <details>
        <summary>Station catalogues and operator sources</summary>
        {Object.values(stationSources).map((s) => (
          <Outside key={s.url} href={s.url}>
            {s.name}
          </Outside>
        ))}
        <Outside href="https://data.elexon.co.uk/bmrs/api/v1/reference/bmunits/all">
          Elexon BM unit register
        </Outside>
      </details>
      <h3>Costs and household bills</h3>
      <p>
        Elexon’s provisional wind bids extend the daily NESO report. Voltz matches accepted bid volumes
        to one payment per registered wind unit, half hour and calculation run. Positive payments go to
        the wind unit. Negative amounts go back to the system. These exclude the cost of replacement
        power.
      </p>
      <Outside href={references.acceptances}>Elexon · Accepted bid volumes (BOAV)</Outside>
      <Outside href={references.cashflows}>Elexon · Indicative payments (EBOCF)</Outside>
      <Outside href={references.bidSign}>Elexon · Payment directions</Outside>
      <p>
        The estimate by the logo values gross imports in the latest hour with twelve consecutive
        readings and matching prices. It always follows new publications, even during replay. Public
        cable data cannot measure the cost of a cheaper alternative.
      </p>
      <button className="text-button" onClick={() => v.explain()}>
        Why is electricity so expensive?
      </button>
      <p>
        APX is a short-term wholesale index in £/MWh. The trade estimate uses this index to value
        individual five-minute flows. European day-ahead prices from Bundesnetzagentur | SMARD.de via
        Fraunhofer ISE’s Energy-Charts use €/MWh. European data is filtered to the displayed time range.
      </p>
      <p>
        NESO daily figures cover six balancing categories. Thermal constraints can overlap with that
        subtotal. The separately dated monthly benchmark is transcribed from the October 2026 report.
        Wind reductions use accepted negative volumes by farm, published separately from cost data.
      </p>
      <Outside href={benchmarkSource}>NESO monthly balancing report</Outside>
      <Outside href="https://www.smard.de/en/">Bundesnetzagentur · SMARD</Outside>
      <p>
        Electricity-only estimates annualise Ofgem’s single-rate Direct Debit price cap at your chosen
        usage. The rates apply to their displayed quarters. Distribution areas use approximate
        boundaries.
      </p>
      {quarters.map((q) => (
        <Outside key={q.start} href={q.source}>
          Ofgem · {q.label}
        </Outside>
      ))}
      <Outside href={references.costs}>Ofgem · Electricity cost allowances (XLSX)</Outside>
      <Outside href={references.level}>Ofgem · Final cap adjustments (XLSX)</Outside>
      <h3>Map and data credits</h3>
      <Outside href="/LICENSES.txt">Software and font licences</Outside>
      <p>
        Geography combines Natural Earth coastlines and shaded relief with NASA’s 2016 Black Marble
        lights, reprojected and recoloured for this map. The lights are a static geographic reference.
      </p>
      <Outside href="https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/">
        NASA Earth Observatory · Black Marble
      </Outside>
      <Outside href="https://www.naturalearthdata.com/">Natural Earth</Outside>
      <Outside href={neso + 'gis-boundaries-gb-dno-license-areas'}>
        NESO · Distribution boundaries
      </Outside>
      <p className="credits">
        <Outside href={neso + 'neso-open-licence'}>Supported by National Energy SO Open Data</Outside>
        {stationAttributions.map((a) => (
          <Outside key={a.url} href={a.url}>
            {a.text}
          </Outside>
        ))}
        <Outside href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0 · Sheffield Solar PV_Live, NESO Carbon Intensity, Open-Meteo, Bundesnetzagentur |
          SMARD.de via Energy-Charts
        </Outside>
      </p>
    </>
  )
}
