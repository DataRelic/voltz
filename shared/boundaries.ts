import type { Point } from './geo.ts'

export interface Boundary {
  id: string
  label: string
  side: 'left' | 'right'
  row: number
  path: Point[]
}
// Schematic boundaries drawn from NESO's Thermal Constraint Costs reference
// map. They are wide interfaces between regions, not individual circuits.
export const boundaries: Boundary[] = [
  {
    id: 'SSE-SP',
    label: 'Central Scotland',
    side: 'left',
    row: 0.27,
    path: [
      [-5.65, 56.68],
      [-4.82, 56.94],
      [-4.21, 56.95],
      [-4.02, 56.42],
      [-3.14, 56.49],
      [-2.2, 56.58],
    ],
  },
  {
    id: 'SCOTEX',
    label: 'Scotland to England',
    side: 'right',
    row: 0.31,
    path: [
      [-3.28, 54.89],
      [-2.78, 55.06],
      [-2.1, 55.66],
      [-1.42, 55.91],
    ],
  },
  {
    id: 'SSHARN',
    label: 'Northern England',
    side: 'right',
    row: 0.5,
    path: [
      [-3.07, 54.96],
      [-2.04, 55.03],
      [-1.84, 54.56],
      [-1.21, 54.43],
      [-0.5, 54.65],
    ],
  },
  {
    id: 'SWALEX',
    label: 'South Wales',
    side: 'left',
    row: 0.69,
    path: [
      [-5.35, 52.13],
      [-3.13, 52.0],
      [-2.67, 51.83],
      [-2.83, 51.43],
      [-3.51, 51.23],
      [-5.46, 51.38],
    ],
  },
  {
    id: 'SEIMP',
    label: 'South East England',
    side: 'left',
    row: 0.86,
    path: [
      [-0.12, 50.69],
      [-0.12, 51.43],
      [0.06, 51.51],
      [-0.07, 51.76],
      [1.67, 51.9],
    ],
  },
  {
    id: 'ESTEX',
    label: 'Thames Estuary',
    side: 'right',
    row: 0.73,
    path: [
      [0.88, 50.75],
      [0.69, 51.22],
      [0.88, 51.39],
      [0.76, 51.66],
      [1.63, 51.79],
    ],
  },
]
