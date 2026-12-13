import type { CurtailmentFrame, TransferFrame } from './neso.ts'
import type { Station } from './stations.ts'
import { exchange } from './power.ts'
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

// UTC keys distinguish the two UK clock hours at the end of summer time.
// A missing transfer is unknown and must never fall back to another period.
export function compareReductions(cuts: CurtailmentFrame[], transfers: TransferFrame[]) {
  const byTime = new Map(transfers.map((t) => [t.time, t]))
  const events = cuts.map((cut) => {
    const transfer = byTime.get(cut.time)
    const trade = transfer?.links ? exchange({ links: transfer.links }) : undefined
    return { ...cut, transfer, trade }
  })
  const matched = events.filter((e) => e.trade)
  return {
    events,
    matched: matched.length,
    netImports: matched.filter((e) => e.trade!.net > 0).length,
    netExports: matched.filter((e) => e.trade!.net < 0).length,
  }
}
