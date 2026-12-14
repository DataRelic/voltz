import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { bmrsCredit, bmrsLicence, stationAttributions, stationSources } from '../../shared/stations.ts'
import { survey, typicalUsageSource, usageSource } from '../../shared/bills.ts'
import { priceCaps } from '../../shared/caps.ts'
import { benchmarkSource } from '../../shared/benchmark.ts'
import { references } from '../../shared/evidence.ts'
import { euroZones } from '../../shared/context.ts'
import type { Key } from '../../shared/snapshot.ts'
import { useVoltz } from '../session.tsx'
import { atTime, billDates, zone } from '../format.ts'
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
  ['grid', 'Elexon · Generation and power cables', elexon + 'generation-by-fuel-type'],
  ['market', 'Elexon · Demand, market and frequency', elexon + 'api-documentation/endpoint'],
  ['plans', 'Elexon · Station output plans', elexon + 'balancing-mechanism-market-view'],
  ['solar', 'Sheffield Solar · PV_Live', 'https://www.solar.sheffield.ac.uk/api/'],
  ['regions', 'NESO · Carbon Intensity', 'https://carbonintensity.org.uk/'],
  ['wind', 'Open-Meteo · 120 m wind', 'https://open-meteo.com/en/docs'],
  ['transfers', 'NESO · Demand and border flows', neso + 'daily-demand-update'],
  ['curtailment', 'NESO · Wind reductions', neso + 'wind-bmu-boa-volumes'],
  ['windBids', 'Elexon · Wind bids and payments', references.bids],
  [
    'balancing',
    'NESO · Daily balancing costs',
    // The public portal omits "of" here. The CKAN catalogue ID in server/neso.ts includes it.
    neso + 'daily-balancing-costs-balancing-services-use-system',
  ],
  ['network', 'NESO · Cost of grid limits', neso + 'constraint-breakdown'],
  ['constraints', 'NESO · Power line limits', neso + 'thermal-constraint-costs'],
  ...euroZones.map((k): [Key, string, string] => [
    k,
    'Energy-Charts · ' + k,
    'https://api.energy-charts.info/',
  ]),
]

export function Sources() {
  const v = useVoltz()
  const checks = v.monitoring.checks
  const rate = checks.find((c) => c.id === 'ofgem')
  const market = checks.filter((c) => c.id.startsWith('market.') && c.issues.length)
  const series: Record<string, string> = {
    'market.demand': 'demand',
    'market.frequency': 'grid frequency',
    'market.price': 'the wholesale price',
    'market.demandForecast': 'the demand forecast',
    'market.windForecast': 'the wind forecast',
  }
  return (
    <>
      <Kicker>Great Britain · All times UK</Kicker>
      <p>
        The latest five-minute grid reading starts at{' '}
        <b>
          {atTime(v.current)} {zone(v.current)}
        </b>
        . Readings usually arrive several minutes later. Live shows the latest information available.
        During replay, the time marks the start of each reading.
      </p>
      {v.delayed && (
        <p className="notice">
          The grid feed is delayed. Displaying the last complete readings. Voltz will retry
          automatically.
        </p>
      )}
      {rate && (
        <p className={rate.status !== 'ok' ? 'notice' : undefined}>
          {rate.status === 'critical' ? 'Today’s rates are unavailable. ' : ''}
          {rate.ratesThrough &&
            'Household rates from Ofgem cover dates up to ' +
              billDates(rate.ratesThrough, rate.ratesThrough) +
              '.'}
          {rate.status === 'warning' && ' The next quarter’s rates are due for an update.'}
        </p>
      )}
      <div className="source-links">
        <Outside href="/about.html#privacy">Privacy &amp; disclaimers</Outside>
        <Outside href="/about.html#credits">Licences</Outside>
        <Outside href="https://github.com/DataRelic/voltz/issues/new?template=data.yml">
          Report a figure
        </Outside>
      </div>
      <div className="data-status">
        <div className="caption">
          <span>Source</span>
          <span>Last successful check</span>
        </div>
        {sources.map(([key, title, href]) => {
          const entry = v.feeds[key],
            failed = v.data.failed.includes(key)
          const issue = checks.find((c) => c.id === key)?.issues.find((i) => i.severity !== 'starting')
          return (
            <div key={key} className="source-row">
              <Outside href={href}>{title}</Outside>
              <span className={issue ? 'notice' : ''}>
                {issue && (
                  <small>
                    {failed
                      ? 'Retrying'
                      : !entry
                        ? 'Unavailable'
                        : issue.code === 'coverage-ending'
                          ? issue.severity === 'critical'
                            ? 'Forecast expired'
                            : 'Forecast ending'
                          : 'Delayed'}
                  </small>
                )}
                {entry ? atTime(entry.updated) : !issue ? 'Pending' : '—'}
              </span>
            </div>
          )
        })}
      </div>
      {market.length > 0 && (
        <p className="notice">
          Waiting for updates to {new Intl.ListFormat('en-GB').format(market.map((c) => series[c.id]))}.
          Previous readings may still be visible.
        </p>
      )}
      <p>
        Each feed updates independently. Times above show when Voltz fetched a source. The date on each
        figure is the period it covers. Delays in one feed leave the others running.
      </p>
      <h3>Grid and generation</h3>
      <p>
        We add up the power that GB stations send to the grid, using Elexon’s five-minute figures
        (FUELINST). Gas includes both types of gas turbine (CCGT and OCGT). We count electricity
        produced by storage stations and show the electricity they use for pumping separately. Many
        smaller sites, including rooftop solar, are outside these readings.
      </p>
      <p>
        GB grid demand (INDO) leaves out exports, storage pumps and station transformers. The national
        solar estimate comes from PV_Live. We show the start of the half hour it covers. Britain’s grid
        operator, NESO, estimates the CO₂ released for each unit of electricity used in each area. Wind
        forecasts cover farms the operator monitors. Grid frequency covers the last ten minutes.
      </p>
      <p>
        Interconnectors are power cables between grids. A positive reading means power is entering Great
        Britain. The routes on the map are approximate. A cable can have less capacity available than
        its rated maximum.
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
        A station’s planned output is the average power it told the grid operator it expected to produce
        over half an hour. Elexon calls these plans Final Physical Notifications. Actual output can
        change. We only show a plan when all linked units have reported.
      </p>
      <p>
        Open-Meteo models the wind 120 metres above the surface every hour. Voltz estimates wind speed
        and direction between 63 fixed points to draw the trails. The speeds in mph at the seven wind
        farms come from separate Open-Meteo estimates for those sites.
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
        The figure beside the logo estimates the value of all electricity coming into Britain before
        subtracting exports. It uses the latest full hour with readings and matching prices, even during
        replay. Cable readings alone cannot tell us what traders paid or how much could have been saved.
      </p>
      <button className="text-button" onClick={() => v.explain()}>
        Why is electricity so expensive?
      </button>
      <p>
        We value each five-minute cable reading at the GB wholesale trading price (APX) for that half
        hour. The prices shown on the European map were agreed the previous day, in euros per MWh. They
        come from Bundesnetzagentur | SMARD.de via Fraunhofer ISE’s Energy-Charts.
      </p>
      <p>
        NESO’s daily figures cover six ways of keeping the grid in balance. They already include some
        costs of preventing power line overloads. The monthly costs and estimates come from the October
        2026 report. NESO also publishes the amount of wind power each farm agreed to cut.
      </p>
      <Outside href={benchmarkSource}>NESO monthly balancing report</Outside>
      <Outside href="https://www.smard.de/en/">Bundesnetzagentur · SMARD</Outside>
      <p>
        Bills compares one household at Ofgem’s capped Direct Debit rates. We use a single electricity
        rate all day, plus optional mains gas. Each fuel has its own unit price and daily standing
        charge, including any VAT. For the last 12 complete months and the previous year, we assume 60%
        of electricity and 70% of gas use falls between October and March. You can enter kWh for each
        period instead. Regional boundaries are approximate.
      </p>
      <Outside href={typicalUsageSource}>Ofgem · Typical household consumption</Outside>
      <Outside href={usageSource}>DESNZ · Seasonal household electricity and gas use</Outside>
      <p>
        The UK spending comparison uses mean weekly expenditure across all households from the ONS
        Living Costs and Food Survey. It includes Northern Ireland. We convert weeks to a monthly
        average using 52 weeks per year.
      </p>
      <Outside href={survey.source}>ONS · Family spending, workbook 1, table A1</Outside>
      <p>Ofgem’s regional tables list gas on page 1 and single-rate electricity on page 4.</p>
      <Outside href="https://www.gov.uk/guidance/vat-on-fuel-and-power-notice-70119">
        HMRC · Electricity VAT
      </Outside>
      {priceCaps.map((q) => (
        <Outside key={q.start} href={q.source}>
          Ofgem · {q.label}
        </Outside>
      ))}
      <Outside href={references.costs}>Ofgem · Electricity cost allowances (XLSX)</Outside>
      <Outside href={references.level}>Ofgem · Final cap adjustments (XLSX)</Outside>
      <h3>Map and data credits</h3>
      <Outside href="/LICENSES.txt">Voltz MIT licence, third-party software and fonts</Outside>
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
            {a.url === bmrsLicence && new Date(v.current).getUTCFullYear() > 2026
              ? bmrsCredit('2026–' + new Date(v.current).getUTCFullYear())
              : a.text}
          </Outside>
        ))}
        <Outside href="https://creativecommons.org/licenses/by/4.0/">
          CC BY 4.0 · Sheffield Solar PV_Live, NESO Carbon Intensity, Open-Meteo, Bundesnetzagentur |
          SMARD.de via Energy-Charts.info
        </Outside>
      </p>
    </>
  )
}
