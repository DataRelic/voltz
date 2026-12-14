import { billDate } from './bills.ts'
import { priceCaps, type PriceCap } from './caps.ts'
import { euroZones } from './context.ts'
import type { MarketSeries } from './grid.ts'
import { settlementMidnight } from './settlement.ts'
import { HOUR, MINUTE, STALE, type Key, type Snapshot } from './snapshot.ts'

export type MonitorStatus = 'ok' | 'starting' | 'warning' | 'critical'
export type CheckId = Key | `market.${MarketSeries}` | 'ofgem'
type Severity = Exclude<MonitorStatus, 'ok'>
type IssueCode =
  | 'awaiting-feed'
  | 'feed-failed'
  | 'series-failed'
  | 'missing-feed'
  | 'refresh-overdue'
  | 'missing-data'
  | 'data-delayed'
  | 'coverage-ending'
  | 'rates-expiring'
  | 'rates-unavailable'

export interface MonitorIssue {
  code: IssueCode
  severity: Severity
  message: string
  action: string
}

export interface MonitorCheck {
  id: CheckId
  status: MonitorStatus
  issues: MonitorIssue[]
  updatedAt?: string
  dataAt?: string
  coverageUntil?: string
  ratesThrough?: string
  ratesExpireAt?: string
}

export interface MonitoringReport {
  status: MonitorStatus
  ready: boolean
  checkedAt: string
  checks: MonitorCheck[]
}

const DAY = 24 * HOUR
const HALF_HOUR = HOUR / 2
const priority: Record<MonitorStatus, number> = { ok: 0, starting: 1, warning: 2, critical: 3 }
const worst = (statuses: MonitorStatus[]) =>
  statuses.reduce<MonitorStatus>((a, b) => (priority[b] > priority[a] ? b : a), 'ok')
const iso = (time: number) => new Date(time).toISOString()

type Limits = readonly [warning: number, critical: number]
interface FeedPolicy {
  refresh: Limits
  grace?: number
}
const european: FeedPolicy = { refresh: [9 * HOUR, 18 * HOUR], grace: 5 * MINUTE }
const feedPolicies = {
  grid: { refresh: [5 * MINUTE, 15 * MINUTE], grace: MINUTE },
  market: { refresh: [7 * MINUTE, 20 * MINUTE] },
  plans: { refresh: [25 * MINUTE, HOUR] },
  regions: { refresh: [30 * MINUTE, 90 * MINUTE] },
  wind: { refresh: [2 * HOUR, 6 * HOUR] },
  solar: { refresh: [30 * MINUTE, 90 * MINUTE] },
  transfers: { refresh: [9 * HOUR, 18 * HOUR] },
  curtailment: { refresh: [18 * HOUR, 36 * HOUR] },
  windBids: { refresh: [20 * MINUTE, HOUR] },
  balancing: { refresh: [18 * HOUR, 36 * HOUR] },
  constraints: { refresh: [18 * HOUR, 36 * HOUR] },
  network: { refresh: [18 * HOUR, 36 * HOUR] },
  FR: european,
  NO2: european,
  DK1: european,
  BE: european,
  NL: european,
} satisfies Record<Key, FeedPolicy>
const marketSeries = [
  'demand',
  'price',
  'frequency',
  'demandForecast',
  'windForecast',
] as const satisfies readonly MarketSeries[]
const costFeeds = ['balancing', 'network', 'constraints'] as const
const checkFeed = 'Check Voltz collector logs and the upstream publication.'
const checkRates = 'Verify the next Ofgem release and update shared/caps.ts.'

function check(
  id: CheckId,
  issues: MonitorIssue[],
  details?: Omit<MonitorCheck, 'id' | 'status' | 'issues'>,
): MonitorCheck {
  return { id, status: worst(issues.map((issue) => issue.severity)), issues, ...details }
}

function ageSeverity(age: number, [warning, critical]: Limits): Severity | undefined {
  if (age >= critical) return 'critical'
  if (age >= warning) return 'warning'
}

function latest<T>(rows: readonly T[], timestamp: (row: T) => string, upperBound: number) {
  let time = -Infinity
  for (const row of rows) {
    const candidate = Date.parse(timestamp(row))
    if (candidate <= upperBound && candidate > time) time = candidate
  }
  return time
}

const timed = (row: { time: string }) => row.time

function monitoringOfgem(now: number, caps: readonly Pick<PriceCap, 'start' | 'end'>[]) {
  const today = billDate(now)
  const issues: MonitorIssue[] = []
  let through: string | undefined
  let firstUncovered = today
  const ordered = [...caps].sort((a, b) => a.start.localeCompare(b.start))
  for (const { start, end } of ordered) {
    if (start > firstUncovered) break
    if (end < firstUncovered) continue
    through = end
    firstUncovered = iso(Date.parse(end) + DAY).slice(0, 10)
  }
  if (!through) {
    issues.push({
      code: 'rates-unavailable',
      severity: 'critical',
      message: `No bundled Ofgem rates cover ${today} in Great Britain.`,
      action: checkRates,
    })
    through = ordered
      .map(({ end }) => end)
      .filter((end) => end < today)
      .sort()
      .at(-1)
  } else if (Date.parse(through) - Date.parse(today) < 30 * DAY) {
    issues.push({
      code: 'rates-expiring',
      severity: 'warning',
      message: `Bundled Ofgem rates cover through ${through} in Great Britain.`,
      action: checkRates,
    })
  }
  return check(
    'ofgem',
    issues,
    through
      ? {
          ratesThrough: through,
          ratesExpireAt: iso(settlementMidnight(Date.parse(through) + DAY)),
        }
      : undefined,
  )
}

export interface MonitoringOptions {
  now: number
  startedAt?: number
  caps?: readonly Pick<PriceCap, 'start' | 'end'>[]
}

/** Evaluate a snapshot with an explicit clock. Pass startedAt to allow server startup grace. */
export function assessMonitoring(
  snapshot: Snapshot,
  { now, startedAt, caps = priceCaps }: MonitoringOptions,
): MonitoringReport {
  const { feeds, failed } = snapshot
  const checks: MonitorCheck[] = []
  const uptime = startedAt === undefined ? Infinity : now - startedAt

  function missingSeverity(key: Key): Severity {
    const policy: FeedPolicy = feedPolicies[key]
    if (uptime < (policy.grace ?? 3 * MINUTE)) return 'starting'
    return key === 'grid' || uptime >= policy.refresh[1] ? 'critical' : 'warning'
  }

  function feedIssues(key: Key): MonitorIssue[] {
    const entry = feeds[key]
    const issues: MonitorIssue[] = []
    if (failed.includes(key))
      issues.push({
        code: 'feed-failed',
        severity: 'warning',
        message: 'The latest collector refresh failed.',
        action: checkFeed,
      })
    if (!entry) {
      const severity = missingSeverity(key)
      issues.push(
        severity === 'starting'
          ? {
              code: 'awaiting-feed',
              severity,
              message: 'Waiting for the first collector response.',
              action: 'Allow the startup grace period to finish.',
            }
          : {
              code: 'missing-feed',
              severity,
              message: 'No usable collector response is available.',
              action: checkFeed,
            },
      )
      return issues
    }
    const updated = Date.parse(entry.updated)
    const severity =
      Number.isFinite(updated) && updated <= now + MINUTE
        ? ageSeverity(now - updated, feedPolicies[key].refresh)
        : 'critical'
    if (severity)
      issues.push({
        code: 'refresh-overdue',
        severity,
        message: 'The last accepted collector refresh is overdue or has an invalid timestamp.',
        action: checkFeed,
      })
    return issues
  }

  function dataCheck(
    id: CheckId,
    key: Key,
    issues: MonitorIssue[],
    time: number,
    limits: Limits,
    basis: { interval?: number; calendar?: boolean } = {},
  ) {
    const entry = feeds[key]
    const updatedAt = entry?.updated
    if (!entry) return check(id, issues)
    if (!Number.isFinite(time)) {
      const severity = missingSeverity(key)
      issues.push({
        code: 'missing-data',
        severity: severity === 'starting' ? 'warning' : severity,
        message: 'No usable data timestamp is available.',
        action: checkFeed,
      })
      return check(id, issues, { updatedAt })
    }
    const coverageUntil = basis.interval === undefined ? undefined : time + basis.interval
    const clock = basis.calendar ? Date.parse(billDate(now)) : now
    const severity = ageSeverity(clock - (coverageUntil ?? time), limits)
    if (severity)
      issues.push({
        code: coverageUntil === undefined ? 'data-delayed' : 'coverage-ending',
        severity,
        message:
          coverageUntil === undefined
            ? 'The newest data is older than expected for this publication.'
            : 'Forecast coverage is ending or has expired.',
        action: checkFeed,
      })
    return check(id, issues, {
      updatedAt,
      dataAt: basis.calendar ? iso(time).slice(0, 10) : iso(time),
      coverageUntil: coverageUntil === undefined ? undefined : iso(coverageUntil),
    })
  }

  function observation(key: Key, rows: readonly { time: string }[], limits: Limits) {
    return dataCheck(key, key, feedIssues(key), latest(rows, timed, now), limits)
  }

  const grid = observation('grid', feeds.grid?.data ?? [], [STALE, 45 * MINUTE])
  checks.push(grid, check('market', feedIssues('market'), { updatedAt: feeds.market?.updated }))
  const market = feeds.market?.data
  if (market)
    for (const series of marketSeries) {
      const issues: MonitorIssue[] = []
      if (market.warnings.some((warning) => warning?.series === series))
        issues.push({
          code: 'series-failed',
          severity: 'warning',
          message: 'The latest refresh reported this market series unavailable.',
          action: 'Inspect the market warning in /api/snapshot and check the Elexon series.',
        })
      const interval =
        series === 'windForecast' ? HOUR : series === 'demandForecast' ? HALF_HOUR : undefined
      const limits: Limits =
        interval !== undefined
          ? [-2 * HOUR, 0]
          : series === 'frequency'
            ? [5 * MINUTE, 15 * MINUTE]
            : [2 * HOUR, 4 * HOUR]
      checks.push(
        dataCheck(
          `market.${series}`,
          'market',
          issues,
          latest(market[series], timed, now + (interval === undefined ? 0 : DAY)),
          limits,
          { interval },
        ),
      )
    }
  checks.push(
    observation('plans', feeds.plans?.data ?? [], [45 * MINUTE, 90 * MINUTE]),
    observation('solar', feeds.solar?.data ?? [], [90 * MINUTE, 3 * HOUR]),
    observation('transfers', feeds.transfers?.data ?? [], [36 * HOUR, 60 * HOUR]),
    observation('windBids', feeds.windBids?.data ?? [], [90 * MINUTE, 3 * HOUR]),
    // Wind reductions include only nonzero events. Their last timestamp cannot date the publication.
    check('curtailment', feedIssues('curtailment'), { updatedAt: feeds.curtailment?.updated }),
  )
  for (const key of ['regions', 'wind'] as const) {
    const wind = key === 'wind'
    checks.push(
      dataCheck(
        key,
        key,
        feedIssues(key),
        latest(feeds[key]?.data ?? [], timed, now + (wind ? 34 : 27) * HOUR),
        [-2 * HOUR, 0],
        { interval: wind ? HOUR : HALF_HOUR },
      ),
    )
  }
  // Compare settlement calendar dates so DST does not change the weekly limits.
  const today = Date.parse(billDate(now))
  for (const key of costFeeds) {
    checks.push(
      dataCheck(
        key,
        key,
        feedIssues(key),
        latest<{ date: string }>(feeds[key]?.data ?? [], (row) => row.date, today),
        [10 * DAY, 17 * DAY],
        { calendar: true },
      ),
    )
  }
  for (const zone of euroZones) {
    checks.push(observation(zone, feeds[zone]?.data.prices ?? [], [2 * HOUR, 6 * HOUR]))
  }
  checks.push(monitoringOfgem(now, caps))
  const status = worst(checks.map((entry) => entry.status))
  return {
    status,
    ready: status !== 'critical' && grid.dataAt !== undefined,
    checkedAt: iso(now),
    checks,
  }
}
