// Every visitor reads the same public files. No form value, location or
// identifier belongs in a data request, even on a host with other apps.
export type DataPath =
  '/api/snapshot' | '/data/stations.json' | '/data/regions.json' | '/data/history.json'

export function publicData(path: DataPath, signal: AbortSignal) {
  return fetch(path, {
    signal,
    cache: 'no-cache',
    mode: 'same-origin',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
  })
}
