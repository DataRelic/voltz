import { geoAzimuthalEqualArea } from 'd3-geo'

// Shared by the offline atlas builder and the live overlays. Coordinates are
// centred on the North Sea, with 100 map units per degree at the origin.
export const WIDTH = 3600
export const HEIGHT = 1920
export const projection = geoAzimuthalEqualArea()
  .rotate([0, -55])
  .scale(18000 / Math.PI)
  .translate([0, 0])

export type Point = [number, number]
export function project(lon: number, lat: number): Point {
  return projection([lon, lat])!
}
