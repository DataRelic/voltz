import { references, type PricedHour } from '../../shared/evidence.ts'
import { CYCLE, HOUR, MINUTE } from '../../shared/snapshot.ts'
import { bmrsCredit, bmrsLicence } from '../../shared/stations.ts'
import { gbTime, money, num, zone } from '../format.ts'

const days = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
const year = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric' })

/** Disambiguate both 01:00s in October. Preserve the date even after the map rolls forward. */
function times(start: number, end: number) {
  const change = zone(start) === zone(end) ? '' : ' ' + zone(start)
  return gbTime(start) + change + '–' + gbTime(end) + ' ' + zone(end)
}

export function energy(value: number) {
  return Math.abs(value) < 1e-8 ? '0' : Math.abs(value) < 1 ? '<1' : num(Math.abs(value))
}

export const valueOf = (amount: number) => money(amount, Math.abs(amount) < 1 && amount !== 0 ? 2 : 0)

// Elexon filters FUELINST by publication time, MID by delivery time.
// Include delayed publications and the entire first and last price periods.
export function hourSources(h: PricedHour) {
  const iso = (t: number) => new Date(t).toISOString().slice(0, 16) + 'Z'
  const dataset = (name: string, query: Record<string, string>) =>
    'https://data.elexon.co.uk/bmrs/api/v1/datasets/' +
    name +
    '?' +
    new URLSearchParams({ ...query, format: 'json' })
  return {
    first: iso(h.start),
    last: iso(h.end - CYCLE),
    flows: dataset('FUELINST', {
      publishDateTimeFrom: iso(h.start),
      publishDateTimeTo: iso(h.end + HOUR),
    }),
    prices: dataset('MID', {
      from: iso(Date.parse(h.rates[0].time)),
      // MID includes the end timestamp. Exclude the next half hour once it is published.
      to: iso(Date.parse(h.rates.at(-1)!.time) + HOUR / 2 - MINUTE),
      dataProviders: 'APXMIDP',
    }),
  }
}

export function describeHour(h: PricedHour) {
  const date = days.formatRange(h.start, h.end)
  const time = times(h.start, h.end)
  const stamp = date + ' · ' + time
  const difference = h.imported - h.exported
  const net = Math.abs(difference) < 1e-8 ? 0 : difference
  const flow = net > 0 ? 'imported' : 'exported'
  const other = net > 0 ? 'exported' : 'imported'
  const headline =
    net === 0
      ? 'Britain imported and exported equal amounts of electricity.'
      : 'Britain ' + flow + ' ' + energy(net) + ' MWh more than it ' + other + '.'
  const totals = 'Imports ' + energy(h.imported) + ' MWh · Exports ' + energy(h.exported) + ' MWh'
  const values =
    'At GB wholesale prices, imports were worth about ' +
    valueOf(h.imports) +
    ' and exports about ' +
    valueOf(h.exports) +
    '.'
  const caveat = 'These estimates cannot tell us what traders paid or how much could have been saved.'
  const rates = h.rates.map((p) => {
    const start = Date.parse(p.time)
    return {
      time: times(Math.max(h.start, start), Math.min(h.end, start + HOUR / 2)),
      price: money(p.value) + '/MWh',
    }
  })
  const from = year.format(h.start),
    to = year.format(h.end - 1)
  const credit = bmrsCredit(from === to ? from : from + '–' + to)
  const caption = [
    'Voltz · Great Britain · ' + stamp,
    headline,
    totals,
    values,
    'Figures are rounded. ' + caveat,
    'GB wholesale prices (APX) · ' + rates.map((r) => r.time + ' ' + r.price).join(' · '),
    'Elexon cable flows · ' + references.flows,
    'Market index · ' + references.index,
    credit + ' ' + bmrsLicence,
  ].join('\n')
  // An unambiguous UTC name also works on devices that disallow colons in filenames.
  const filename = 'voltz-gb-' + new Date(h.end).toISOString().slice(0, 16).replace(':', '') + 'Z.png'
  return { stamp, date, time, net, headline, totals, values, caveat, credit, caption, rates, filename }
}
