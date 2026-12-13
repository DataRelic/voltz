// Ofgem benchmark maximum charges, single-rate electricity, Direct Debit.
// Each pair is the annual amount in GBP at nil kWh and at 2,500 kWh.
// Electricity VAT is zero for both quarters. Rates are never extrapolated
// to an unannounced period. See the page-four tables linked below.
export const quarters = [
  {
    label: 'Oct – Dec 2026',
    start: '2026-10-01',
    end: '2026-12-31',
    daily: 54.83,
    unit: 26.32,
    source: 'https://www.ofgem.gov.uk/sites/default/files/2026-08/17a-PDF-Cap-Tables.pdf#page=4',
  },
  {
    label: 'Jan – Mar 2027',
    start: '2027-01-01',
    end: '2027-03-31',
    daily: 54.77,
    unit: 32.69,
    source:
      'https://www.ofgem.gov.uk/sites/default/files/2026-11/energy-price-cap-levels-1-January-to-31-March-2027.pdf#page=4',
  },
] as const
export const names: Record<string, string> = {
  _G: 'North West England',
  _F: 'North East England',
  _M: 'Yorkshire',
  _P: 'Northern Scotland',
  _H: 'Southern England',
  _N: 'Southern Scotland',
  _D: 'N Wales & Merseyside',
  _C: 'London',
  _J: 'South East England',
  _A: 'Eastern England',
  _B: 'East Midlands',
  _E: 'West Midlands',
  _L: 'South West England',
  _K: 'Southern Wales',
  GB: 'GB average',
}
const charges: Record<string, [number, number][]> = {
  _G: [
    [166.72, 828.95],
    [166.53, 987.75],
  ],
  _F: [
    [224.78, 861.16],
    [224.52, 1016.72],
  ],
  _M: [
    [225.09, 865.16],
    [224.79, 1027.5],
  ],
  _P: [
    [201.25, 859.91],
    [201.01, 1010.96],
  ],
  _H: [
    [174.51, 836.17],
    [174.24, 993.66],
  ],
  _N: [
    [224.14, 876.79],
    [223.87, 1038.02],
  ],
  _D: [
    [246.95, 943.5],
    [246.72, 1107.64],
  ],
  _C: [
    [156.64, 821.53],
    [156.51, 983.47],
  ],
  _J: [
    [190.96, 862.95],
    [190.7, 1022.91],
  ],
  _A: [
    [189.2, 854.53],
    [188.91, 1015.21],
  ],
  _B: [
    [187.8, 821.68],
    [187.54, 978.87],
  ],
  _E: [
    [208.89, 848.97],
    [208.63, 1008.52],
  ],
  _L: [
    [202.87, 867.42],
    [202.61, 1024.06],
  ],
  _K: [
    [202.24, 866.09],
    [202.01, 1024.96],
  ],
}
export const regions = Object.keys(charges)
export function initialQuarter(now: Date) {
  return Math.max(
    0,
    quarters.findLastIndex((q) => q.start <= now.toISOString().slice(0, 10)),
  )
}
export function annualBill(region: string, usage: number, quarter: number) {
  const phase = quarters[quarter]
  const [fixed, base] =
    region === 'GB'
      ? [phase.daily * 3.65, phase.daily * 3.65 + phase.unit * 25]
      : charges[region][quarter]
  const rate = (base - fixed) / 2500
  return {
    region,
    name: names[region],
    standing: fixed / 3.65,
    unit: rate * 100,
    fixed,
    energy: rate * usage,
    total: fixed + usage * rate,
  }
}
