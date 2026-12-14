const numberFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 })
const gbClock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Europe/London',
})
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/London',
})
const shortDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: '2-digit',
  timeZone: 'Europe/London',
})
const fullDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/London',
})
export const billDates = (start: string, end: string, compact = false) => {
  const format = compact ? shortDate : fullDate
  const from = format.format(new Date(start))
  if (start === end) return from
  if (compact || start.slice(0, 4) !== end.slice(0, 4))
    return from + ' – ' + format.format(new Date(end))
  const first = start.slice(5, 7) === end.slice(5, 7) ? Number(start.slice(-2)) : gbDay(start)
  return first + ' – ' + format.format(new Date(end))
}
const zoneFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  timeZoneName: 'short',
})
const longFormat = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Europe/London',
})
export const gbTime = (date: Date | number | string) => gbClock.format(new Date(date))
export const gbDay = (date: Date | number | string) => dayFormat.format(new Date(date))
export const longDay = (date: Date | number | string) => longFormat.format(new Date(date))
export const zone = (date: Date | number | string) =>
  zoneFormat.formatToParts(new Date(date)).find((p) => p.type === 'timeZoneName')?.value ?? 'UK'
export const atTime = (time: Date | number | string) => gbDay(time) + ' · ' + gbTime(time)
export const timeWindow = (start: number, end: number) => {
  const sameDate = gbDay(start) === gbDay(end)
  return (
    atTime(start) +
    (zone(start) !== zone(end) ? ' ' + zone(start) : '') +
    ' – ' +
    (sameDate ? gbTime(end) : atTime(end)) +
    ' ' +
    zone(end)
  )
}
export const farmName = (code: string, published: string, site?: string) =>
  code === 'DOREW' ? 'Dorenell' : (site?.replace(/ Wind Farm$/i, '') ?? published)
export const num = (x: number) => numberFormat.format(x)
export const flowMw = (mw: number) => (mw !== 0 && Math.abs(mw) < 1 ? '<1' : num(Math.abs(mw)))
export const gw = (mw: number) => (Math.abs(mw) / 1000).toFixed(2)
export const unitPower = (mw: number) => (Math.abs(mw) < 1000 ? flowMw(mw) + ' MW' : gw(mw) + ' GW')
export const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '')
export const money = (val: number, decimal = 2) =>
  (val < 0 ? '−' : '') +
  '£' +
  Math.abs(val).toLocaleString('en-GB', {
    minimumFractionDigits: decimal,
    maximumFractionDigits: decimal,
  })
export const largeMoney = (x: number) =>
  Math.abs(x) >= 1e6 ? money(x / 1e6) + 'm' : Math.abs(x) >= 1e3 ? money(x / 1e3, 1) + 'k' : money(x, 0)
// 1 MWh = 1,000 kWh and £1 = 100p. Round only the final, displayed price.
const pence = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const unitPence = (gbpPerMwh: number) => pence.format(gbpPerMwh / 10) + 'p'
export const netWindPayment = (d: { received: number; returned: number }) => {
  const net = d.received - d.returned
  return Math.abs(net) < 0.005
    ? '£0 after repayments'
    : 'Overall, farms ' +
        (net > 0 ? 'received ' : 'paid back ') +
        money(Math.abs(net), Math.abs(net) < 1 ? 2 : 0)
}
export const euros = (x: number) => (x < 0 ? '−' : '') + '€' + Math.abs(x).toFixed(2)
export const clockDirection = (deg: number) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(deg / 45) % 8]
export const clamp = (n: number, m: number, M: number) => Math.min(M, Math.max(m, n))
