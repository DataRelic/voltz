import { useId, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Pause, Play, Radio } from 'lucide-react'
import { exchange, findAt, output } from '../../shared/power.ts'
import { CYCLE, HOUR } from '../../shared/snapshot.ts'
import { clamp, gbDay, gbTime, gw, unitPence, zone } from '../format.ts'
import { useVoltz, type Control } from '../session.tsx'
import { css, Kicker } from './Atoms.tsx'
import { BillControls } from '../scenes/Bills.tsx'
import { DailyTimeline } from '../scenes/Costs.tsx'
import { ReductionTimeline } from '../scenes/Reductions.tsx'
import type { TimedValue } from '../../shared/grid.ts'

interface Point {
  t: number
  value: number
}
function timed(d: TimedValue) {
  return { t: Date.parse(d.time), value: d.value }
}
function chartData({ scene, frames, market, first, current }: Control) {
  const wind = scene === 'Wind',
    net = scene === 'Flows',
    costs = scene === 'Costs'
  const demand = scene === 'Demand'
  const points =
    costs || demand
      ? ((demand ? market?.demand : market?.price)
          ?.map(timed)
          .filter((d) => d.t >= first && d.t <= current) ?? [])
      : frames.map((f) => ({
          t: Date.parse(f.time),
          value: net ? exchange(f).net : wind ? f.fuels.WIND : output(f),
        }))
  const ahead = wind
    ? (market?.windForecast.map(timed).filter((p) => p.t > current && p.t <= current + 24 * HOUR) ?? [])
    : []
  const end = ahead.at(-1)?.t ?? current
  const domain = Math.max(1, end - first)
  const x = (t: number) => (1000 * (t - first)) / domain
  const values = [...points, ...ahead].map((d) => d.value)
  const max = Math.max(...values, 0)
  const min = Math.min(...values, 0)
  const y = (n: number) => 4 + (56 * (max - n)) / Math.max(max - min, 1)
  const zero = y(0)
  const tickStep = wind && ahead.length ? 6 * HOUR : 3 * HOUR
  const ticks = []
  for (let t = Math.ceil(first / tickStep) * tickStep; t <= end; t += tickStep)
    if (x(t) > 19 && x(t) < 981) ticks.push({ t, x: x(t) })
  // Never connect a missing settlement interval with a synthetic reading.
  function segments(rows: Point[], gap: number) {
    const paths: Point[][] = []
    for (const p of rows) {
      const path = paths.at(-1)
      if (!path || p.t - path.at(-1)!.t > gap) paths.push([p])
      else path.push(p)
    }
    return paths.map((s) => {
      const line = 'M' + s.map((p) => x(p.t).toFixed(2) + ',' + y(p.value).toFixed(2)).join('L')
      return {
        line,
        area: line + 'L' + x(s.at(-1)!.t) + ',' + zero + 'L' + x(s[0].t) + ',' + zero + 'Z',
      }
    })
  }
  const gap = costs || demand ? HOUR / 2 : CYCLE
  const main = segments(points, gap)
  const future = segments(ahead, HOUR)
  const accent = costs ? 'var(--violet)' : demand ? 'var(--sea)' : 'var(--in)'
  const low = net ? 'var(--out)' : accent
  const valueText = (n: number) =>
    costs
      ? unitPence(n) + '/kWh'
      : gw(n) + ' GW' + (net ? (n > 0 ? ' in' : n < 0 ? ' out' : ' net') : '')
  const label = net
    ? 'In vs out'
    : wind
      ? 'Wind output'
      : costs
        ? 'GB wholesale'
        : demand
          ? 'GB demand'
          : 'GB generation'
  return {
    x,
    y,
    zero,
    first,
    end,
    domain,
    main,
    future,
    ticks,
    accent,
    low,
    valueText,
    label,
    points,
    ahead,
    costs,
    gap,
  }
}

export function Timeline() {
  const v = useVoltz()
  if (v.reductions) return <ReductionTimeline />
  if (v.scene === 'Bills') return <BillControls />
  if (v.scene === 'Costs' && v.costView !== 'Markets') return <DailyTimeline />
  return <Scrubber />
}
function Scrubber() {
  const v = useVoltz()
  const [hover, setHover] = useState<number>()
  const id = 'chart' + useId().replace(/:/g, '')
  const chart = useMemo(() => chartData(v), [v.scene, v.frames, v.market, v.first, v.current])
  const {
    first,
    end,
    valueText,
    domain,
    x,
    y,
    zero,
    accent,
    low,
    main,
    future,
    ticks,
    points,
    ahead,
    costs,
    gap,
  } = chart
  // Half-hour series often arrive after the grid clock. Put the live cursor
  // on the reading itself, leaving later, unpublished intervals empty.
  const report = costs ? v.price : v.scene === 'Demand' ? v.demand : undefined
  const selected = clamp(v.live && report ? Date.parse(report.time) : v.target, first, end)
  const position = (t: number) => x(t) / 10 + '%'
  const width = Math.max(1, Math.round(domain / CYCLE))
  const t = hover === undefined ? selected : clamp(hover, first, end)
  const detail =
    t > v.current
      ? ahead.findLast((p) => p.t <= t && t - p.t < HOUR)
      : points.findLast((p) => p.t <= t && t - p.t < gap)
  const currentValue = v.forecast
    ? findAt(v.market?.windForecast, selected, HOUR)?.value
    : costs
      ? findAt(v.market?.price, selected, HOUR / 2)?.value
      : points.findLast((p) => p.t <= selected && selected - p.t < gap)?.value
  const previous = v.forecast
    ? Math.max(selected - CYCLE, v.current)
    : Date.parse(v.frames.findLast((f) => Date.parse(f.time) < selected)?.time ?? v.frame.time)
  const next =
    selected >= v.current
      ? selected + CYCLE
      : Date.parse(v.frames.find((f) => Date.parse(f.time) > selected)?.time ?? v.frame.time)
  const highLabel = v.forecast ? 'Forecast' : v.live ? 'Latest' : 'Replay'
  const seek = (time: number) => {
    v.seek(clamp(time, first, end))
    setHover(undefined)
  }
  return (
    <section className="timeline playback" aria-label="Time controls">
      <div className="time-lead">
        <button
          className="play-btn"
          aria-label={v.playing ? 'Pause playback' : 'Play last 24 hours'}
          title={v.playing ? 'Pause playback' : 'Play last 24 hours'}
          onClick={v.replay}
        >
          {v.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </button>
        <div>
          <Kicker>
            {chart.label} · {ahead.length ? '48h' : '24h'}
          </Kicker>
          <div className="selected-time">
            <b>{gbTime(selected)}</b>
            <span>{gbDay(selected)}</span>
          </div>
          <span className="sr">
            {zone(selected)} · {highLabel}
          </span>
        </div>
      </div>
      <div className="chart-track">
        <svg className="chart" viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={id + 'p'} x1="0%" x2="0%" y1="0%" y2="100%">
              <stop stopColor={accent} stopOpacity=".33" />
              <stop offset="1" stopColor={accent} stopOpacity=".05" />
            </linearGradient>
            <linearGradient id={id + 'n'} x1="0%" x2="0%" y1="100%" y2="0%">
              <stop stopColor={low} stopOpacity=".32" />
              <stop offset="1" stopColor={low} stopOpacity=".05" />
            </linearGradient>
            <clipPath id={id + 'above'}>
              <rect x="-2" y="-2" width="1004" height={zero + 2} />
            </clipPath>
            <clipPath id={id + 'below'}>
              <rect x="-2" y={zero} width="1004" height={66 - zero} />
            </clipPath>
          </defs>
          {ticks.map((tick) => (
            <path
              key={tick.t}
              d={'M' + tick.x + ',0V64'}
              stroke="#597588"
              strokeOpacity=".33"
              strokeDasharray="2 4"
            />
          ))}
          <path
            d={'M0,' + zero + 'H1000'}
            stroke="#4f6e81"
            strokeWidth="1"
            strokeOpacity=".75"
            vectorEffect="non-scaling-stroke"
          />
          {['above', 'below'].map((side, i) => (
            <g key={side} clipPath={'url(#' + id + side + ')'}>
              {main.map((segment, j) => (
                <g key={j}>
                  <path d={segment.area} fill={'url(#' + id + (i ? 'n' : 'p') + ')'} />
                  <path d={segment.line} stroke={i ? low : accent} className="plot-line" />
                </g>
              ))}
            </g>
          ))}
          {future.map((seg, i) => (
            <g key={i}>
              <path d={seg.area} fill="var(--sea)" fillOpacity=".08" />
              <path d={seg.line} stroke="var(--sea)" strokeDasharray="4 4" className="plot-line" />
            </g>
          ))}
        </svg>
        {ticks.map((tick) => (
          <span key={tick.t} className="axis" style={{ left: position(tick.t) }}>
            {gbTime(tick.t)}
          </span>
        ))}
        {ahead.length > 0 && (
          <div className="forecast-marker" style={{ left: position(v.current) }}>
            <span>Forecast →</span>
          </div>
        )}
        <span
          className="cursor-line"
          style={{
            left: position(selected),
            ...css({
              '--accent': v.forecast
                ? 'var(--sea)'
                : currentValue !== undefined && currentValue < 0
                  ? low
                  : accent,
            }),
          }}
        >
          {currentValue !== undefined && <i style={{ top: (y(currentValue) / 64) * 100 + '%' }} />}
        </span>
        {(hover !== undefined || !v.live) && (
          <>
            {hover !== undefined && <span className="hover-line" style={{ left: position(t) }} />}
            <span className="chart-tip" style={{ left: 'clamp(70px,' + position(t) + ',100% - 70px)' }}>
              {gbTime(t)} · {detail ? valueText(detail.value) : 'No reading'}
            </span>
          </>
        )}
        <input
          type="range"
          min="0"
          max={width}
          step="1"
          value={Math.round((selected - first) / CYCLE)}
          aria-label={chart.label + ' timeline'}
          aria-valuetext={
            highLabel +
            ' ' +
            gbDay(selected) +
            ' ' +
            gbTime(selected) +
            ' ' +
            zone(selected) +
            (currentValue === undefined ? '' : ', ' + valueText(currentValue))
          }
          onChange={(e) => seek(first + Number(e.target.value) * CYCLE)}
          onPointerMove={(e) => {
            if (e.pointerType !== 'mouse' || e.buttons) return
            const box = e.currentTarget.getBoundingClientRect()
            setHover(first + Math.round((width * (e.clientX - box.left)) / box.width) * CYCLE)
          }}
          onPointerLeave={() => setHover(undefined)}
          onBlur={() => setHover(undefined)}
        />
      </div>
      <div className="time-actions">
        <button
          aria-label="Previous five minutes"
          title="Previous five minutes"
          disabled={selected <= first}
          onClick={() => seek(previous)}
        >
          <ChevronLeft />
        </button>
        <button
          className={'time-reset' + (v.live ? ' current-time' : '')}
          disabled={v.live}
          onClick={v.now}
        >
          <Radio size={15} />
          {v.live ? 'Latest' : 'Go live'}
        </button>
        <button
          aria-label="Next five minutes"
          title="Next five minutes"
          disabled={selected >= end || (v.live && !!report)}
          onClick={() => seek(next)}
        >
          <ChevronRight />
        </button>
      </div>
    </section>
  )
}
