import { useId, type CSSProperties, type ReactNode } from 'react'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, CircleHelp, X, type LucideIcon } from 'lucide-react'
import { useVoltz, type Dialog } from '../session.tsx'
import { gbTime, num } from '../format.ts'
import type { TimedValue } from '../../shared/grid.ts'

export const css = (v: Record<string, string | number>) => v as CSSProperties
export const flowColour = (mw: number) => (mw > 0 ? 'var(--in)' : mw < 0 ? 'var(--out)' : 'var(--soft)')
export const flowDirection = (mw: number) => (mw > 0 ? 'Into GB' : mw < 0 ? 'Out of GB' : 'No net flow')
export const flowBalance = (mw: number) =>
  mw > 0 ? 'More into GB' : mw < 0 ? 'More out of GB' : 'In and out equal'
export function FlowIcon({ value, size = 16 }: { value: number; size?: number }) {
  return value > 0 ? (
    <ArrowDownLeft strokeWidth={2.2} size={size} />
  ) : value < 0 ? (
    <ArrowUpRight strokeWidth={2.2} size={size} />
  ) : null
}
export function Kicker({ children }: { children: ReactNode }) {
  return <div className="kicker">{children}</div>
}
type FigureGuide = Extract<Dialog, 'power' | 'bills' | 'trade' | 'balances' | 'cuts'>
export function HeroHeading({ label, guide }: { label: string; guide: FigureGuide }) {
  const v = useVoltz()
  return (
    <div className="hero-heading">
      <h1>{label}</h1>
      <button
        className="figure-help"
        title="What does this figure mean?"
        aria-label="What does this figure mean?"
        aria-haspopup="dialog"
        onClick={() => v.open(guide)}
      >
        <CircleHelp size={16} aria-hidden="true" />
      </button>
    </div>
  )
}
export function Hero({
  label,
  value,
  unit,
  colour,
  guide,
  children,
  compact = false,
}: {
  label: string
  value: string
  unit: string
  colour?: string
  guide: FigureGuide
  children?: ReactNode
  compact?: boolean
}) {
  return (
    <section className={'hero' + (compact ? ' compact' : '')} style={{ color: colour }}>
      <HeroHeading label={label} guide={guide} />
      <div className="hero-value">
        {value}
        <small>{unit}</small>
      </div>
      {children}
    </section>
  )
}
export function PanelHeading({
  children,
  back,
  action,
}: {
  children: ReactNode
  back?: () => void
  action?: ReactNode
}) {
  return (
    <div className="panel-heading">
      <h2>{children}</h2>
      {back ? (
        <button type="button" className="icon-btn small" aria-label="Close detail" onClick={back}>
          <X />
        </button>
      ) : (
        action
      )}
    </div>
  )
}
export function LineItem({
  label,
  value,
  note,
  colour,
}: {
  label: ReactNode
  value: ReactNode
  note?: ReactNode
  colour?: string
}) {
  return (
    <div className="line-item">
      <span>
        {label}
        {note && <small>{note}</small>}
      </span>
      <strong style={{ color: colour }}>{value}</strong>
    </div>
  )
}
export function More({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button className="more" onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  )
}
export function ResourceStatus() {
  const v = useVoltz()
  return (
    <div className="note">
      {v.resourceError ? (
        <button className="more" onClick={v.retryAssets}>
          Retry loading map data
        </button>
      ) : (
        'Loading map data…'
      )}
    </div>
  )
}
export function Tabs<T extends string>({
  items,
  selected,
  change,
  label,
}: {
  items: readonly T[]
  selected: T
  change: (next: T) => void
  label: string
}) {
  return (
    <div role="group" className="tabs" aria-label={label}>
      {items.map((item) => (
        <button key={item} aria-pressed={selected === item} onClick={() => change(item)}>
          {item}
        </button>
      ))}
    </div>
  )
}

export function Trace({
  values,
  color = 'var(--in)',
  fill = true,
}: {
  values: number[]
  color?: string
  fill?: boolean
}) {
  const id = 'trace' + useId().replace(/:/g, '')
  if (values.length < 2) return null
  let min = Math.min(...values),
    max = Math.max(...values)
  if (min === max) {
    min -= 1
    max += 1
  }
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * 100,
    26 - (22 * (v - min)) / (max - min),
  ])
  const path = 'M' + pts.map(([x, y]) => x.toFixed(2) + ',' + y.toFixed(2)).join('L')
  return (
    <svg viewBox="0 0 101 31" className="trace" preserveAspectRatio="none" aria-hidden="true">
      {fill && (
        <>
          <defs>
            <linearGradient id={id} x1="0%" x2="0%" y1="0%" y2="100%">
              <stop stopColor={color} stopOpacity=".23" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={path + 'L100 31L0 31Z'} fill={'url(#' + id + ')'} />
        </>
      )}
      <path
        d={path}
        stroke={color}
        vectorEffect="non-scaling-stroke"
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  )
}

export function Reading({
  icon: Icon,
  label,
  series,
  value,
  unit,
  colour,
  onClick,
  info,
}: {
  icon: LucideIcon
  label: string
  series: TimedValue[]
  value: string
  unit: string
  colour: string
  onClick?: () => void
  info?: string
}) {
  const last = series.at(-1)
  const inner = (
    <>
      <span className="reading-title">
        <Icon size={16} color={colour} />
        <span>
          {label}
          <small>{last ? gbTime(last.time) : 'No reading'}</small>
        </span>
      </span>
      <Trace values={series.map((s) => s.value)} color={colour} />
      <span className="reading-value">
        {value}
        <small>{unit}</small>
      </span>
    </>
  )
  return onClick ? (
    <button className="reading" title={info} onClick={onClick}>
      {inner}
    </button>
  ) : (
    <div className="reading" title={info}>
      {inner}
    </div>
  )
}
export function TickChange({ delta, label = 'over 5 min' }: { delta?: number; label?: string }) {
  if (delta === undefined) return <div className="note">No previous reading</div>
  return (
    <div className="tick-change">
      {delta === 0 ? (
        'Steady'
      ) : (
        <>
          <strong>
            {delta > 0 ? '↑' : '↓'} {num(Math.abs(delta))} MW
          </strong>
        </>
      )}{' '}
      {label}
    </div>
  )
}
