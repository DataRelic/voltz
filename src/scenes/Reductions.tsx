import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MapPin, Radio } from 'lucide-react'
import { HOUR } from '../../shared/snapshot.ts'
import { useVoltz } from '../session.tsx'
import {
  atTime,
  clamp,
  farmName,
  gbDay,
  gbTime,
  gw,
  money,
  netWindPayment,
  num,
  unitPower,
  zone,
} from '../format.ts'
import {
  css,
  flowBalance,
  flowColour,
  Hero,
  Kicker,
  LineItem,
  More,
  PanelHeading,
} from '../components/Atoms.tsx'

export function ReductionSummary() {
  const v = useVoltz()
  const cut = v.cut
  const transfer = cut?.transfer
  const trade = cut?.trade
  const south = transfer?.scottishTransfer
  const recentTransfer = v.reductionsData.events.findLast((e) => e.transfer)
  if (!cut)
    return (
      <div className="main-stat">
        <h1>Wind reductions</h1>
        <p className="note">
          {v.feeds.curtailment || v.feeds.windBids
            ? 'No recent cuts reported.'
            : 'Waiting for wind reductions.'}
        </p>
      </div>
    )
  const amount = cut.totalMw
  return (
    <>
      <div className="main-stat">
        <Hero
          label="Wind output cut"
          guide="cuts"
          value={amount >= 1000 ? gw(amount) : num(amount)}
          unit={amount >= 1000 ? 'GW' : 'MW'}
          colour="var(--solar)"
          compact
        >
          <div className="tick-change">
            {atTime(cut.time)} {zone(cut.time)} · 30 min average
          </div>
        </Hero>
        {cut.bid ? (
          <button type="button" className="note cut-payment" onClick={() => v.open('cuts')}>
            <span>Farms agreed to produce {num(amount / 2)} MWh less.</span>
            <b>
              {netWindPayment(cut.bid)} <ChevronRight size={13} />
            </b>
          </button>
        ) : (
          <p className="note">
            Farms agreed to produce {num(amount / 2)} MWh less. Payment data unavailable.
          </p>
        )}
      </div>
      <div className="division cut-flows">
        <PanelHeading>Same half hour</PanelHeading>
        {trade ? (
          <>
            <LineItem label="Into GB" value={unitPower(trade.incoming)} colour="var(--in)" />
            <LineItem label="Out of GB" value={unitPower(trade.outgoing)} colour="var(--out)" />
            <LineItem
              label={flowBalance(trade.net)}
              value={unitPower(trade.net)}
              colour={flowColour(trade.net)}
            />
            <More onClick={() => v.open('cables')}>See the 10 cables</More>
          </>
        ) : (
          <p className="note">No complete cable readings for this half hour.</p>
        )}
      </div>
      <div className="division cut-transfer">
        <PanelHeading>
          {south === undefined && cut.bid ? 'Payments for this cut' : 'Scottish border'}
        </PanelHeading>
        {south !== undefined ? (
          <>
            <div className="detail-measure" style={{ color: 'var(--sea)' }}>
              {south > 0 ? <ArrowDown size={22} /> : south < 0 ? <ArrowUp size={22} /> : null}
              {unitPower(south)}
            </div>
            <p className="note">
              {south > 0
                ? 'Scotland to England & Wales'
                : south < 0
                  ? 'England & Wales to Scotland'
                  : 'No net transfer'}
            </p>
          </>
        ) : cut.bid ? (
          <>
            <LineItem label="To wind farms" value={money(cut.bid.received, 0)} colour="var(--out)" />
            <LineItem
              label="Paid back by farms"
              value={money(cut.bid.returned, 0)}
              colour="var(--in)"
            />
            {recentTransfer && (
              <button
                className="text-button prior-transfer"
                onClick={() => v.chooseCut(recentTransfer.time)}
              >
                Scottish border flows · {atTime(recentTransfer.time)}
              </button>
            )}
          </>
        ) : (
          <p className="note">No Scottish border reading for this half hour.</p>
        )}
        <More onClick={() => v.open('cuts')}>How to read these figures</More>
      </div>
    </>
  )
}

export function ReductionSites() {
  const v = useVoltz()
  const cut = v.cut
  if (!cut)
    return (
      <div>
        <PanelHeading>Reported farms</PanelHeading>
        <p className="note">The map only shows farms with published reductions and a known location.</p>
      </div>
    )
  const chosen = v.farms.get(v.farm?.code ?? '')
  const max = cut.sites[0]?.mw || 1
  const priced = v.showBidPrices && !!cut.bid
  const peak = Math.max(1, ...(cut.bid?.sites ?? []).map((b) => Math.abs(b.received - b.returned)))
  return (
    <section className="reduction-sites">
      <div className="farm-mode">
        <PanelHeading>Largest wind cuts</PanelHeading>
        {cut.bid && (
          <div role="group" aria-label="Wind farm figures">
            <button
              aria-pressed={!priced}
              onClick={() => v.setShowBidPrices(false)}
              aria-label="Show reductions in MW"
            >
              MW
            </button>
            <button
              aria-pressed={priced}
              onClick={() => v.setShowBidPrices(true)}
              aria-label="Show net payments in pounds"
            >
              £
            </button>
          </div>
        )}
      </div>
      <p className="note">
        {priced
          ? 'Payments to farms. A minus sign means the farm paid money back.'
          : 'Average power cut per farm in MW'}
      </p>
      <div className="cut-list">
        {cut.sites.map((f) => {
          const site = v.farms.get(f.code)
          const label = farmName(f.code, f.name, site?.name)
          const entry = cut.bid?.sites.find((s) => s.code === f.code)
          const payment = entry ? entry.received - entry.returned : undefined
          const showPrice = priced && payment !== undefined
          const title =
            label +
            ' · ' +
            f.mw.toLocaleString('en-GB', { maximumFractionDigits: 3 }) +
            ' MW' +
            (payment !== undefined ? ' · Net payment ' + money(payment) : '')
          return (
            <button
              key={f.code}
              type="button"
              className="cut-row"
              style={css({
                '--share': 100 * (showPrice ? Math.abs(payment) / peak : f.mw / max) + '%',
              })}
              aria-pressed={v.farm?.code === f.code}
              onClick={() => {
                v.setFarmCode(f.code)
                v.resetMap()
              }}
              title={title + (site ? '' : ' · Location unavailable')}
            >
              <span>{label}</span>
              <b className={showPrice ? (payment < 0 ? 'refund' : 'receipt') : ''}>
                {showPrice
                  ? money(payment, Math.abs(payment) < 1 ? 2 : 0)
                  : f.mw < 1
                    ? f.mw.toFixed(2)
                    : num(f.mw)}
              </b>
            </button>
          )
        })}
      </div>
      {chosen ? (
        <More
          onClick={() => {
            v.select('Generation')
            v.showStation(chosen)
          }}
        >
          <span>
            <MapPin size={14} />
            Open station profile
          </span>
        </More>
      ) : (
        <p className="note">The selected farm has no verified map location.</p>
      )}
      <p className="note cut-limit">
        {cut.bid
          ? 'Elexon’s payments are provisional. Power bought to replace the wind costs extra.'
          : 'A reduction can coincide with imports. These readings alone cannot explain why a farm was turned down.'}
      </p>
    </section>
  )
}

const halfHour = HOUR / 2
export function ReductionTimeline() {
  const v = useVoltz()
  const [hover, setHover] = useState<number>()
  const rows = v.reductionsData.events
  const cut = v.cut
  if (!cut)
    return (
      <section className="timeline">
        <Kicker>Waiting for half-hour data</Kicker>
      </section>
    )
  const i = rows.indexOf(cut)
  const start = Date.parse(rows[0].time)
  const end = Date.parse(rows.at(-1)!.time)
  const step = (time: string) => Math.round((Date.parse(time) - start) / halfHour)
  const maxStep = Math.round((end - start) / halfHour)
  const highest = Math.max(...rows.map((e) => e.totalMw))
  const n = Math.max(1, maxStep)
  const pos = (k: number) => (maxStep ? (100 * k) / n : 50)
  const choose = (index: number) => {
    v.chooseCut(rows[clamp(index, 0, rows.length - 1)].time)
    setHover(undefined)
  }
  function nearest(k: number) {
    const j = rows.findIndex((e) => step(e.time) >= k)
    if (j === 0) return 0
    if (j < 0) return rows.length - 1
    return step(rows[j].time) - k < k - step(rows[j - 1].time) ? j : j - 1
  }
  const slots = rows.map((e) => step(e.time))
  const stride = maxStep > 72 ? 24 : maxStep > 36 ? 12 : maxStep > 14 ? 6 : 2
  const ticks: number[] = []
  for (let k = 1; k < maxStep; k++) {
    const t = gbTime(start + k * halfHour)
    if (
      (Number(t.slice(0, 2)) * 2 + Number(t.slice(3)) / 30) % stride === 0 &&
      pos(k) > 7 &&
      pos(k) < 93
    )
      ticks.push(k)
  }
  const hit = hover === undefined ? undefined : rows[slots.indexOf(hover)]
  return (
    <section
      className="timeline cut-timeline"
      aria-label="Wind reductions by half hour"
      onPointerDownCapture={v.interrupt}
      onKeyDownCapture={v.interrupt}
    >
      <div className="time-lead">
        <div>
          <Kicker>Wind cuts · 30 min</Kicker>
          <div className="selected-time">
            <b>{gbTime(cut.time)}</b>
            <span>{gbDay(cut.time)}</span>
          </div>
        </div>
      </div>
      <div className="chart-track">
        <svg className="chart" viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0,64H1000" stroke="#647889" strokeWidth="1" />
          {ticks.map((k) => (
            <path
              key={k}
              d={'M' + pos(k) * 10 + ' 0V64'}
              stroke="#597588"
              strokeOpacity=".47"
              strokeDasharray="2 4"
            />
          ))}
          {rows.map((entry, j) => {
            const w = Math.min(25, 730 / n),
              h = Math.max(2, (entry.totalMw * 62) / highest)
            return (
              <rect
                key={entry.time}
                x={pos(slots[j]) * 10 - w / 2}
                y={64 - h}
                width={w}
                height={h}
                rx={1}
                fill={i === j ? '#fff5cd' : slots[j] === hover ? '#ffeb9c' : 'var(--solar)'}
                opacity={i === j || slots[j] === hover ? 1 : 0.59}
              />
            )
          })}
        </svg>
        {ticks.map((k) => (
          <span className="axis" key={k} style={{ left: pos(k) + '%' }}>
            {maxStep > 48 ? gbDay(start + k * halfHour) : gbTime(start + k * halfHour)}
            <span>{maxStep > 48 ? ' · ' + gbTime(start + k * halfHour) : ''}</span>
          </span>
        ))}
        <span
          className="cursor-line"
          style={{ left: pos(slots[i]) + '%', ...css({ '--accent': 'var(--solar)' }) }}
        />
        {hover !== undefined && (
          <span className="chart-tip" style={{ left: 'clamp(82px,' + pos(hover) + '%,100% - 82px)' }}>
            {atTime(start + hover * halfHour)} · {hit ? unitPower(hit.totalMw) : 'No record'}
          </span>
        )}
        <input
          type="range"
          min={0}
          max={maxStep}
          value={slots[i]}
          disabled={!maxStep}
          aria-label="Reported wind reduction"
          aria-valuetext={atTime(cut.time) + ' ' + zone(cut.time) + ', ' + unitPower(cut.totalMw)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons) return
            const rect = e.currentTarget.getBoundingClientRect()
            setHover(clamp(Math.round(((e.clientX - rect.left) / rect.width) * maxStep), 0, maxStep))
          }}
          onPointerLeave={() => setHover(undefined)}
          onBlur={() => setHover(undefined)}
          onChange={(e) => choose(nearest(Number(e.currentTarget.value)))}
          onKeyDown={(e) => {
            if (['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown'].includes(e.key)) {
              e.preventDefault()
              choose(i + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1))
            }
          }}
        />
      </div>
      <div className="time-actions">
        <button aria-label="Previous wind reduction" disabled={i === 0} onClick={() => choose(i - 1)}>
          <ChevronLeft />
        </button>
        <button
          className={'time-reset' + (i === rows.length - 1 ? ' current-time' : '')}
          disabled={i === rows.length - 1}
          onClick={() => v.chooseCut()}
        >
          <Radio size={15} />
          Latest
        </button>
        <button
          aria-label="Next wind reduction"
          disabled={i === rows.length - 1}
          onClick={() => choose(i + 1)}
        >
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
