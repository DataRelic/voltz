import { HOUR } from './snapshot.ts'

const offsetAtMidnight = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  timeZoneName: 'shortOffset',
})

export function settlementMidnight(day: number): number {
  // British clock changes happen after local midnight. At 00:00 UTC on each
  // date, the offset is still the one that applied when that settlement day began.
  const zone = offsetAtMidnight.formatToParts(day).find((part) => part.type === 'timeZoneName')?.value
  return day - (zone === 'GMT+1' ? 3_600_000 : 0)
}

export function settlementHours(date: string) {
  const day = Date.parse(date + 'T00:00:00Z')
  return (settlementMidnight(day + 24 * HOUR) - settlementMidnight(day)) / HOUR
}
