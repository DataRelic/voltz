import type { Zone } from './context.ts'
import type { Point } from './geo.ts'
import type { GridFrame, TimedValue } from './grid.ts'
import { CYCLE, HOUR, MINUTE } from './snapshot.ts'

export interface Cable {
  id: string
  name: string
  capacity: number
  from: Point
  to: Point
  ports: string
  bend: number
}
// MW nameplates. Schematic control points near each landfall, not surveyed
// routes. Positive Elexon values are directed from the neighbour towards GB.
export interface Neighbour {
  name: string
  short: string
  slug: string
  zone?: Zone
  zoneName: string
  label: Point
  cables: Cable[]
}
export const neighbours: Neighbour[] = [
  {
    name: 'Norway',
    short: 'Norway',
    slug: 'no',
    zone: 'NO2',
    zoneName: 'Southern Norway',
    label: [6.75, 60.02],
    cables: [
      {
        id: 'INTNSL',
        name: 'North Sea Link',
        capacity: 1400,
        from: [-1.49, 55.14],
        to: [6.81, 59.51],
        ports: 'Blyth ↔ Kvilldal',
        bend: -106,
      },
    ],
  },
  {
    name: 'Denmark',
    short: 'Denmark',
    slug: 'dk',
    zone: 'DK1',
    zoneName: 'Western Denmark',
    label: [9.56, 56.21],
    cables: [
      {
        id: 'INTVKL',
        name: 'Viking Link',
        capacity: 1400,
        from: [0.26, 53.35],
        to: [8.78, 55.49],
        ports: 'Bicker Fen ↔ Revsing',
        bend: -103,
      },
    ],
  },
  {
    name: 'Netherlands',
    short: 'Netherlands',
    slug: 'nl',
    zone: 'NL',
    zoneName: 'Netherlands',
    label: [6.29, 52.61],
    cables: [
      {
        id: 'INTNED',
        name: 'BritNed',
        capacity: 1000,
        from: [0.72, 51.45],
        to: [4.04, 51.96],
        ports: 'Isle of Grain ↔ Maasvlakte',
        bend: -85,
      },
    ],
  },
  {
    name: 'Belgium',
    short: 'Belgium',
    slug: 'be',
    zone: 'BE',
    zoneName: 'Belgium',
    label: [5.86, 50.7],
    cables: [
      {
        id: 'INTNEM',
        name: 'Nemo Link',
        capacity: 1000,
        from: [1.34, 51.31],
        to: [3.18, 51.31],
        ports: 'Richborough ↔ Zeebrugge',
        bend: -25,
      },
    ],
  },
  {
    name: 'France',
    short: 'France',
    slug: 'fr',
    zone: 'FR',
    zoneName: 'France',
    label: [1.99, 48.82],
    cables: [
      {
        id: 'INTFR',
        name: 'IFA',
        capacity: 2000,
        from: [0.95, 51.08],
        to: [1.72, 50.91],
        ports: 'Sellindge ↔ Les Mandarins',
        bend: 7,
      },
      {
        id: 'INTIFA2',
        name: 'IFA2',
        capacity: 1000,
        from: [-1.21, 50.83],
        to: [-0.31, 49.29],
        ports: 'Fareham ↔ Tourbe',
        bend: 26,
      },
      {
        id: 'INTELEC',
        name: 'ElecLink',
        capacity: 1000,
        from: [1.16, 51.1],
        to: [1.81, 50.96],
        ports: 'Folkestone ↔ Coquelles',
        bend: -9,
      },
    ],
  },
  {
    name: 'Ireland',
    short: 'Ireland',
    slug: 'ie',
    zoneName: 'All-island SEM',
    label: [-9.17, 52.82],
    cables: [
      {
        id: 'INTEW',
        name: 'East–West',
        capacity: 500,
        from: [-3.31, 53.32],
        to: [-6.1, 53.53],
        ports: 'Deeside ↔ Woodland',
        bend: 33,
      },
      {
        id: 'INTGRNL',
        name: 'Greenlink',
        capacity: 500,
        from: [-5.01, 51.69],
        to: [-6.89, 52.21],
        ports: 'Pembroke ↔ Great Island',
        bend: -19,
      },
    ],
  },
  {
    name: 'Northern Ireland',
    short: 'N. Ireland',
    slug: 'ni',
    zoneName: 'All-island SEM',
    label: [-8.56, 55.21],
    cables: [
      {
        id: 'INTIRL',
        name: 'Moyle',
        capacity: 500,
        from: [-5.0, 55.08],
        to: [-5.75, 54.86],
        ports: 'Auchencrosh ↔ Ballycronan More',
        bend: 12,
      },
    ],
  },
]
export const cables = neighbours.flatMap((n) => n.cables)
export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0)
export function exchange(frame: Pick<GridFrame, 'links'>) {
  const values = Object.values(frame.links)
  const incoming = sum(values.filter((n) => n > 0)),
    outgoing = -sum(values.filter((n) => n < 0))
  return { incoming, outgoing, net: incoming - outgoing }
}
export const netFor = (d: Pick<GridFrame, 'links'>, n: Neighbour) =>
  sum(n.cables.map((c) => d.links[c.id]))
export function output(d: GridFrame) {
  return sum(Object.values(d.fuels).filter((n) => n > 0))
}
export function findAt<T extends { time: string }>(
  series: T[] | undefined,
  at: number,
  tolerance = Infinity,
): T | undefined {
  if (!series?.length) return
  let lo = 0,
    hi = series.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (Date.parse(series[mid].time) <= at) lo = mid + 1
    else hi = mid
  }
  if (lo > 0 && at - Date.parse(series[lo - 1].time) < tolerance) return series[lo - 1]
}

export function linkTotals(history: GridFrame[], group?: Neighbour) {
  let imported = 0,
    exported = 0
  for (const frame of history) {
    for (const mw of group ? group.cables.map((c) => frame.links[c.id]) : Object.values(frame.links)) {
      if (mw > 0) imported += mw / 12
      if (mw < 0) exported -= mw / 12
    }
  }
  return { imported, exported } // MWh, integrated from 5-minute averages
}

export function estimateTrade(history: GridFrame[], prices: TimedValue[]) {
  let imports = 0,
    exports = 0,
    matched = 0
  for (const frame of history) {
    const price = findAt(prices, Date.parse(frame.time), 30 * MINUTE)
    if (!price) continue
    const { incoming, outgoing } = exchange(frame)
    imports += (incoming * price.value) / 12
    exports += (outgoing * price.value) / 12
    matched++
  }
  return { imports, exports, matched }
}

export function historyEnding(grid: GridFrame[], at: number, span = 24 * HOUR) {
  return grid.filter((f) => {
    const time = Date.parse(f.time)
    return time > at - span && time <= at
  })
}

export function lastChange(grid: GridFrame[]) {
  const last = grid.at(-1),
    prev = grid.at(-2)
  if (!last || !prev || Date.parse(last.time) - Date.parse(prev.time) !== CYCLE) return
  const difference = exchange(last).net - exchange(prev).net
  const ranked = cables
    .map((c) => ({ name: c.name, delta: last.links[c.id] - prev.links[c.id] }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
  return { difference, ranked }
}

// Value the last 48 observed national half-hours at the corresponding GB
// index. The latest known demand period can lag the five-minute grid clock.
export function estimateDemand(demand: TimedValue[], prices: TimedValue[]) {
  const last = demand.at(-1)
  if (!last) return
  const end = Date.parse(last.time) + HOUR / 2
  let mwh = 0,
    cost = 0,
    matched = 0
  for (const sample of demand) {
    const t = Date.parse(sample.time)
    if (t < end - 24 * HOUR || t >= end) continue
    const price = findAt(prices, t, HOUR / 2)
    if (!price || Date.parse(price.time) !== t) continue
    const energy = sample.value / 2
    mwh += energy
    cost += energy * price.value
    matched++
  }
  return { mwh, cost, matched, end }
}
