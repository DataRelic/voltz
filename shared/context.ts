import type { TimedValue } from './grid.ts'

export const areas = ['GB', 'Scotland', 'England', 'Wales'] as const
export type Nation = (typeof areas)[number]

export interface Consumption {
  intensity: number
  mix: Record<string, number>
}
// NESO Carbon Intensity IDs match the fourteen GB distribution licence areas.
// These use the same codes as the Ofgem tariff and boundary layers.
export const regionCodes = [
  '_P',
  '_N',
  '_G',
  '_F',
  '_M',
  '_D',
  '_K',
  '_E',
  '_B',
  '_A',
  '_L',
  '_H',
  '_C',
  '_J',
] as const
export type Area = Nation | (typeof regionCodes)[number]

export interface RegionalFrame {
  time: string
  nations: Partial<Record<Nation, Consumption>>
  districts: Partial<Record<(typeof regionCodes)[number], Consumption>>
}

// Weather samples use a regular North Atlantic grid plus selected wind farms.
// Coordinates are [longitude, latitude] and wind is reported at 120 m.
export const windLongitudes = [-12, -9, -6, -3, 0, 3, 6, 9, 12]
export const windLatitudes = [48, 50.5, 53, 55.5, 58, 60.5, 63]
export const weatherSites = [
  { name: 'Viking', place: 'Shetland', lon: -1.20843, lat: 60.33933, code: 'VKNGW' },
  { name: 'Moray East', place: 'Moray Firth', lon: -2.72073, lat: 58.18868, code: 'MOWEO' },
  { name: 'Seagreen', place: 'North Sea', lon: -1.69109, lat: 56.59711, code: 'SGRWO' },
  { name: 'Hornsea 2', place: 'Yorkshire coast', lon: 1.67218, lat: 53.93706, code: 'HOWBO' },
  { name: 'Gwynt y Môr', place: 'North Wales', lon: -3.63511, lat: 53.45929, code: 'GYMRO' },
  { name: 'Pen y Cymoedd', place: 'South Wales', lon: -3.69573, lat: 51.65554, code: 'PNYCW' },
  { name: 'London Array', place: 'Thames Estuary', lon: 1.49632, lat: 51.62556, code: 'LARYO' },
] as const
export type WindReading = [number, number] // mph, meteorological degrees from north
export interface WindFrame {
  time: string
  sites: WindReading[]
  field: WindReading[] // row-major, south to north
}

export const euroZones = ['FR', 'NO2', 'DK1', 'BE', 'NL'] as const
export type Zone = (typeof euroZones)[number]
export interface EuropeanPrices {
  zone: Zone
  interval: number
  prices: TimedValue[] // EUR/MWh per market interval
  licence: string
}
