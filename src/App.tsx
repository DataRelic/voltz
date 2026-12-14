import { useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  CircleAlert,
  CircleHelp,
  CodeXml,
  Database,
  PlugZap,
  House,
  History,
  Info,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCw,
  Share2,
  Wind,
  Zap,
} from 'lucide-react'
import { lastChange, neighbours, netFor } from '../shared/power.ts'
import { atTime, gbTime, longDay, num, unitPower, zone } from './format.ts'
import {
  scenes,
  Session,
  TOUR_TIME,
  useController,
  useSnapshot,
  useVoltz,
  type Loaded,
} from './session.tsx'
import { css } from './components/Atoms.tsx'
import { Dialogs } from './components/Dialogs.tsx'
import { ImportValue } from './components/ImportValue.tsx'
import { Timeline } from './components/Timeline.tsx'
import { Atlas } from './map/Atlas.tsx'
import { FlowRight, FlowSummary } from './scenes/Flows.tsx'
import { GenerationSummary, StationFinder } from './scenes/Generation.tsx'
import { DemandMix, DemandSummary } from './scenes/Demand.tsx'
import { WindSites, WindSummary } from './scenes/Wind.tsx'
import { ReductionSites } from './scenes/Reductions.tsx'
import { NetworkDetails, CostSummary, DailyCosts, MarketRight, MonthlyChart } from './scenes/Costs.tsx'
import { BillRanking, BillSummary } from './scenes/Bills.tsx'

const panels = {
  Flows: { summary: FlowSummary, detail: FlowRight, icon: ArrowLeftRight },
  Generation: { summary: GenerationSummary, detail: StationFinder, icon: Zap },
  Demand: { summary: DemandSummary, detail: DemandMix, icon: PlugZap },
  Wind: { summary: WindSummary, detail: WindSites, icon: Wind },
  Costs: { summary: CostSummary, detail: MarketRight, icon: ChartNoAxesCombined },
  Bills: { summary: BillSummary, detail: BillRanking, icon: House },
}

function Logo() {
  return (
    <div className="brand" aria-label="Voltz">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M5 10h15l8.4 24.9L45 10h15L23.5 59l2-18.2L19 44 5 10Z" fill="currentColor" />
      </svg>
      <span>voltz</span>
    </div>
  )
}

function Clock() {
  const [stamp, setStamp] = useState(Date.now)
  useEffect(() => {
    const tick = () => setStamp(Date.now())
    const handle = window.setInterval(tick, 1000)
    return () => clearInterval(handle)
  }, [])
  return (
    <time className="clock" title={longDay(stamp) + ' · UK time'}>
      {gbTime(stamp)}
      <span>:{String(new Date(stamp).getUTCSeconds()).padStart(2, '0')}</span>
      <small>{zone(stamp)}</small>
    </time>
  )
}

function FullScreen() {
  const [full, setFull] = useState(!!document.fullscreenElement)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const handle = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', handle)
    return () => document.removeEventListener('fullscreenchange', handle)
  }, [])
  if (!document.fullscreenEnabled || failed) return null
  return (
    <button
      className="icon-btn full"
      aria-label={full ? 'Exit fullscreen' : 'Fullscreen'}
      title={full ? 'Exit fullscreen' : 'Fullscreen'}
      onClick={async () => {
        try {
          if (document.fullscreenElement) await document.exitFullscreen()
          else await document.documentElement.requestFullscreen()
        } catch {
          setFailed(true)
        }
      }}
    >
      {full ? <Minimize /> : <Maximize />}
    </button>
  )
}

function Header() {
  const v = useVoltz()
  const published =
    v.reductions || v.scene === 'Bills' || (v.scene === 'Costs' && v.costView !== 'Markets')
  const status = v.offline
    ? 'Offline'
    : v.forecast
      ? 'Forecast'
      : !v.live
        ? 'Replay'
        : v.delayed
          ? 'Delayed'
          : published
            ? 'Report'
            : 'Live'
  return (
    <header className="top">
      <div className="mast">
        <button
          className="brand-link"
          onClick={() => {
            v.select(scenes[0])
            v.now()
          }}
          aria-label="Voltz home"
        >
          <Logo />
        </button>
        <ImportValue />
      </div>
      <nav aria-label="Views">
        {scenes.map((scene) => {
          const Icon = panels[scene].icon
          return (
            <button
              key={scene}
              aria-current={scene === v.scene ? 'page' : undefined}
              onClick={() => v.select(scene)}
            >
              <Icon />
              {scene}
            </button>
          )
        })}
      </nav>
      <div className="tools">
        <button
          className={'health ' + status.toLowerCase()}
          onClick={() => (v.live ? v.open('sources') : v.now())}
          title={
            v.reductions
              ? 'Reported half hours · View data sources'
              : published
                ? 'View report sources and dates'
                : v.live
                  ? 'Source status · grid period ' + atTime(v.current)
                  : 'Return to the latest reading'
          }
        >
          <i />
          {status}
        </button>
        <Clock />
        <span className="separator" />
        <button
          className="tour"
          title={v.tour ? 'Pause 30-second auto tour' : 'Cycle through views every 30 seconds'}
          aria-label={v.tour ? 'Pause auto tour' : 'Start auto tour'}
          aria-pressed={v.tour}
          onClick={v.tourSwitch}
        >
          <span className="tour-icon">
            <svg
              key={v.scene + v.costView + v.reductions + v.tour}
              viewBox="0 0 26 26"
              className="tour-clock"
              style={css({ '--duration': TOUR_TIME + 'ms' })}
              aria-hidden="true"
            >
              <circle
                cx="13"
                cy="13"
                r="11.5"
                stroke="currentColor"
                opacity=".38"
                strokeWidth="1.5"
                fill="none"
              />
              {v.tour && (
                <circle
                  cx="13"
                  cy="13"
                  r="11.5"
                  pathLength="100"
                  stroke="var(--in)"
                  strokeWidth="1.65"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray="100"
                  className="tour-progress"
                />
              )}
            </svg>
            {v.tour ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </span>
          <span>Tour</span>
        </button>
        <FullScreen />
        <button
          aria-label="About the data"
          className="icon-btn header-help"
          onClick={() => v.open('sources')}
        >
          <CircleHelp />
        </button>
      </div>
    </header>
  )
}

function Insight() {
  const v = useVoltz()
  const latest = v.feeds.transfers?.data.at(-1)
  const cuts = v.reductionsData.events.at(-1)
  if (v.offline || v.delayed)
    return (
      <button className="insight notice" onClick={v.retry}>
        <CircleAlert />
        Showing saved data from {atTime(v.current)}. Retry connection
      </button>
    )
  if (v.scene === 'Bills')
    return (
      <button className="insight" onClick={() => v.open('bills')}>
        <Info />
        {v.bill.past
          ? 'Why can gas prices raise my electricity bill, even without gas at home?'
          : 'Change yearly use to compare one home in all 14 regions.'}
      </button>
    )
  if (v.reductions) {
    const { matched, netImports } = v.reductionsData
    return (
      <button className="insight" onClick={() => v.open('cuts')}>
        <Wind />
        {matched
          ? 'GB imported more than it exported in ' +
            netImports +
            ' of ' +
            matched +
            ' half hours with wind cuts and cable readings.'
          : 'Wind reductions are reported after delivery. View the method.'}
      </button>
    )
  }
  if (v.scene === 'Wind' && cuts)
    return (
      <button className="insight" onClick={() => v.select('Wind', 'Reductions')}>
        <Wind />
        {cuts.provisional ? 'Elexon' : 'NESO'} recorded a {unitPower(cuts.totalMw)} wind reduction for
        the half hour starting {atTime(cuts.time)}.
      </button>
    )
  if (v.scene === 'Costs')
    return (
      <button
        className="insight"
        onClick={() => v.open(v.costView === 'Markets' ? 'trade' : 'balances')}
      >
        <Info />
        {v.costView === 'Markets'
          ? 'What connects wholesale electricity prices to my home bill?'
          : v.costView === 'Network'
            ? 'The map shows where the grid operator paid to keep lines within their limits.'
            : 'Select a month in the chart or a separate day on the bottom row.'}
      </button>
    )
  if ((v.scene === 'Generation' || v.scene === 'Demand') && latest)
    return (
      <button className="insight" onClick={() => v.open('regions')}>
        <ArrowLeftRight />
        {unitPower(latest.scottishTransfer)}{' '}
        {latest.scottishTransfer > 0
          ? 'from Scotland to England & Wales'
          : latest.scottishTransfer < 0
            ? 'from England & Wales to Scotland'
            : 'across the Scottish boundary'}{' '}
        · {atTime(latest.time)}
      </button>
    )
  const change = lastChange(v.history)?.ranked[0]
  if (change && Math.abs(change.delta) >= 25) {
    return (
      <button className="insight" onClick={() => v.open('cables')}>
        <ArrowLeftRight />
        {change.name} had the biggest swing in 5 minutes, {num(Math.abs(change.delta))} MW towards{' '}
        {change.delta > 0 ? 'imports' : 'exports'}.
      </button>
    )
  }
  const n = neighbours.toSorted(
    (a, b) => Math.abs(netFor(v.frame, b)) - Math.abs(netFor(v.frame, a)),
  )[0]
  const net = netFor(v.frame, n)
  return (
    <button className="insight" onClick={() => v.showLink(n.slug)}>
      <ArrowLeftRight />
      Largest net flow · {unitPower(net)} {net > 0 ? 'from' : 'to'} {n.name}
    </button>
  )
}

function ReadingStamp() {
  const v = useVoltz()
  if (v.scene === 'Bills')
    return (
      <>
        Ofgem rates <strong>{v.bill.historical ? 'Last 12 months' : v.bill.cap.label}</strong>
      </>
    )
  if (v.scene === 'Costs' && v.costView !== 'Markets') {
    const report = v.costView === 'Network' ? v.network : v.balance
    return (
      <>
        Daily costs <strong>{report ? longDay(report.date) : 'Pending'}</strong>
      </>
    )
  }
  const reading = v.reductions
    ? { label: v.cut?.provisional ? 'Elexon' : 'NESO', time: v.cut?.time, period: '30 min' }
    : v.scene === 'Costs'
      ? { label: 'GB price', time: v.price?.time, period: '30 min' }
      : v.scene === 'Demand'
        ? { label: 'GB demand', time: v.demand?.time, period: '30 min' }
        : v.forecast
          ? { label: 'Wind forecast', time: v.windAtTarget?.time, period: '1 hour' }
          : { label: 'GB grid', time: v.frame.time, period: '5 min' }
  return (
    <>
      {reading.label}{' '}
      <strong>{reading.time ? atTime(reading.time) + ' ' + zone(reading.time) : 'Pending'}</strong>
      {reading.time && <span>· {reading.period}</span>}
    </>
  )
}

function RepositoryLink() {
  return (
    <a
      className="repository-link"
      href="https://github.com/DataRelic/voltz"
      target="_blank"
      rel="noreferrer"
      title="View the Voltz source code on GitHub (opens in a new tab)"
    >
      <CodeXml size={16} aria-hidden="true" />
      GitHub
    </a>
  )
}

function Footer() {
  const v = useVoltz()
  const issues =
    v.offline || v.delayed || v.resourceError || ['critical', 'warning'].includes(v.monitoring.status)
  return (
    <footer>
      <div className="period-tools">
        <span className="stamp">
          <span className="dot" />
          <ReadingStamp />
        </span>
        <button className="history-trigger" onClick={() => v.open('history')} aria-haspopup="dialog">
          <History size={15} /> History
        </button>
      </div>
      <Insight />
      <div className="footer-actions">
        <button className="share-trigger" onClick={() => v.open('share')} aria-haspopup="dialog">
          <Share2 size={14} /> Share this hour
        </button>
        <button
          className={'sources-button' + (issues ? ' notice' : '')}
          onClick={() => v.open('sources')}
          title="Sources, update times and methods"
        >
          {issues ? <CircleAlert /> : <Database />}Data sources
        </button>
        <a href="/about.html#privacy" target="_blank" rel="noreferrer">
          Privacy
        </a>
        <RepositoryLink />
      </div>
    </footer>
  )
}

function Display(props: Loaded) {
  const v = useController(props)
  const right = useRef<HTMLElement>(null)
  const balance = v.scene === 'Costs' && v.costView === 'Balancing'
  const { summary: Summary, detail } = panels[v.scene]
  const network = v.scene === 'Costs' && v.costView === 'Network'
  const Detail = v.reductions
    ? ReductionSites
    : balance
      ? DailyCosts
      : network
        ? NetworkDetails
        : detail
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || v.dialog) return
      if (v.expanded) v.setExpanded(false)
      else if (v.neighbour) v.setNeighbour(undefined)
      else if (v.site) {
        v.setSite(undefined)
        v.resetMap()
      } else if (!v.live) v.now()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [v.dialog, v.expanded, v.neighbour, v.site, v.live, v.now, v.resetMap])
  useEffect(() => {
    if (v.reductions || (!v.neighbour && !v.site)) return
    if (window.innerWidth <= 960)
      right.current?.scrollIntoView({ behavior: v.motion ? 'smooth' : 'instant', block: 'nearest' })
    if (right.current) right.current.scrollTop = 0
  }, [v.neighbour, v.site, v.reductions])
  return (
    <Session.Provider value={v}>
      <div
        className={
          'monitor scene-' +
          v.scene +
          (v.expanded ? ' expanded' : '') +
          (v.reductions ? ' reductions' : '') +
          (balance ? ' balances' : network ? ' constraints' : '') +
          (v.motion ? '' : ' still')
        }
      >
        <Header />
        <main
          className="stage"
          key={v.scene + (v.reductions ? 'Reductions' : balance ? 'Balance' : network ? 'Network' : '')}
          onPointerDownCapture={v.interrupt}
          onKeyDownCapture={v.interrupt}
        >
          {!v.expanded && (
            <aside className="side left-side scroll-area" aria-label={v.scene + ' summary'}>
              <Summary />
            </aside>
          )}
          {balance ? <MonthlyChart /> : <Atlas />}
          {!v.expanded && (
            <aside
              className="side right-side scroll-area"
              aria-label={v.scene + ' details'}
              ref={right}
            >
              <Detail />
            </aside>
          )}
        </main>
        <Timeline />
        <Footer />
        {v.dialog && <Dialogs />}
      </div>
    </Session.Provider>
  )
}

export default function App() {
  const state = useSnapshot()
  const latest = state.data?.feeds.grid?.data.at(-1)
  if (!latest || !state.data) {
    const waiting = state.offline || state.data?.failed.includes('grid')
    return (
      <main className="launch">
        <Logo />
        <div className="loader" />
        <p role="status">
          {waiting
            ? 'Waiting for a complete GB grid reading. Retrying automatically.'
            : 'Connecting to the GB grid…'}
        </p>
        {waiting && (
          <button className="more" onClick={state.retry}>
            <RotateCw size={15} /> Try again
          </button>
        )}
        <div className="launch-links">
          <a href="/about.html" target="_blank" rel="noreferrer">
            Privacy &amp; credits
          </a>
          <RepositoryLink />
        </div>
      </main>
    )
  }
  return <Display {...state} data={state.data} latest={latest} />
}
