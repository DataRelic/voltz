import type { CurtailmentFrame, TransferFrame, WindBids } from './neso.ts'
import type { GridFrame } from './grid.ts'
import type { Station } from './stations.ts'
import { cables, exchange } from './power.ts'
import { CYCLE, HOUR } from './snapshot.ts'
import { units } from './units.ts'

// Crosswalk for additional named farms in the NESO wind BOA resource.
// These matches locate reported cuts only. They do not add any BM units to
// the list used for station output plans. Leave ambiguous phases unlocated.
export const reductionSites: Record<string, string> = {
  BEATO: 'repd-2521',
  NNGAO: 'repd-2522',
  CUMHW: 'repd-3328',
  BENBW: 'repd-3503',
  GORDW: 'repd-3662',
  CMSTW: 'repd-4006',
  GRIFW: 'repd-4028',
  DOREW: 'repd-4244',
  GLNKW: 'repd-4371',
  TMNCW: 'repd-4420',
  STLGW: 'repd-4597',
  HALSW: 'repd-4636',
  EDINW: 'repd-4674',
  LIMKW: 'repd-6005',
  SAKNW: 'repd-6703',
  WDRGW: 'repd-7562',
}

export function farmLocations(stations: Station[]) {
  const byCode = new Map<string, Station>()
  const byId = new Map(stations.map((site) => [site.id, site]))
  for (const [code, id] of Object.entries(reductionSites)) {
    const site = byId.get(id)
    if (site) byCode.set(code, site)
  }
  for (const site of stations) {
    if (site.fuel !== 'wind' && site.fuel !== 'offshore') continue
    const codes = [...(units[site.id] ?? []), site.bmUnitPrefix]
    for (const unit of codes) {
      const match = unit?.match(/^([A-Z0-9]+)-\d*$/)
      if (match) byCode.set(match[1], site)
    }
  }
  return byCode
}

// A newer Elexon bid can predate the next daily NESO transfer file by many
// hours. Only derive a half hour if all six five-minute readings are available.
function meanFlows(grid: Map<number, GridFrame>, start: number) {
  const steps = HOUR / 2 / CYCLE
  const values: Record<string, number> = Object.fromEntries(cables.map((c) => [c.id, 0]))
  for (let i = 0; i < steps; i++) {
    const frame = grid.get(start + i * CYCLE)
    if (!frame) return
    for (const c of cables) {
      if (!Number.isFinite(frame.links[c.id])) return
      values[c.id] += frame.links[c.id]
    }
  }
  for (const id of Object.keys(values)) values[id] /= steps
  return values
}

// Match UTC half hours, including both occurrences of a repeated local time.
// Prefer NESO's published wind series and extend it with provisional bids.
export function compareReductions(
  cuts: CurtailmentFrame[],
  transfers: TransferFrame[],
  bids: WindBids[] = [],
  grid: GridFrame[] = [],
) {
  const byTime = new Map(transfers.map((t) => [t.time, t]))
  const readings = new Map(grid.map((g) => [Date.parse(g.time), g]))
  const payments = new Map(bids.map((b) => [b.time, b]))
  const names = new Map(cuts.flatMap((c) => c.sites.map((s) => [s.code, s.name] as const)))
  const last = cuts.at(-1)?.time ?? ''
  const newer = bids
    .filter((b) => b.totalMw > 0 && b.time > last)
    .map((b) => ({
      time: b.time,
      totalMw: b.totalMw,
      sites: b.sites
        .slice(0, 10)
        .map((s) => ({ code: s.code, name: names.get(s.code) ?? s.code, mw: s.mw })),
    }))
  const events = [...cuts, ...newer].map((cut) => {
    const transfer = byTime.get(cut.time)
    const links = transfer?.links ?? meanFlows(readings, Date.parse(cut.time))
    const trade = links ? exchange({ links }) : undefined
    const record = payments.get(cut.time)
    // Rounding in the NESO per-unit CSV can differ slightly from BOAV.
    // Never attach payment data for a materially different set of cuts.
    const bid =
      record &&
      Math.abs(record.totalMw - cut.totalMw) < 0.1 &&
      cut.sites.every((s) => record.sites.some((b) => s.code === b.code && Math.abs(s.mw - b.mw) < 0.1))
        ? record
        : undefined
    return { ...cut, transfer, trade, links, bid, provisional: cut.time > last }
  })
  const matched = events.filter((e) => e.trade)
  return {
    events,
    matched: matched.length,
    netImports: matched.filter((e) => e.trade!.net > 0).length,
    netExports: matched.filter((e) => e.trade!.net < 0).length,
  }
}
