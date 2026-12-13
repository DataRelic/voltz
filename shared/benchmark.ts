// NESO Monthly Balancing Costs Report, October 2026 p.5. Rounded £m.
// Reconciliation changes previously reported months, so version as one set.
export const benchmarkSource = 'https://www.neso.energy/document/391496/download#page=5'
export const benchmarkYear = 2026
export const months = [
  { name: 'April', benchmark: 299, actual: 307 },
  { name: 'May', benchmark: 262, actual: 239 },
  { name: 'June', benchmark: 278, actual: 319 },
  { name: 'July', benchmark: 257, actual: 301 },
  { name: 'August', benchmark: 266, actual: 242 },
  { name: 'September', benchmark: 455, actual: 553 },
  { name: 'October', benchmark: 455, actual: 745 },
] as const
