import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { CYCLE, HOUR, STALE, type Snapshot } from '../shared/snapshot.ts'
import { useBilling } from './billing.ts'
import { findAt, historyEnding } from '../shared/power.ts'
import { compareReductions, farmLocations } from '../shared/reductions.ts'
import { latestPricedHour } from '../shared/evidence.ts'
import { assessMonitoring } from '../shared/monitor.ts'
import type { Area } from '../shared/context.ts'
import type { Station, StationFuel } from '../shared/stations.ts'
import type { GridFrame } from '../shared/grid.ts'

export const scenes = ['Generation', 'Flows', 'Demand', 'Wind', 'Costs', 'Bills'] as const
export type Scene = (typeof scenes)[number]
export type FuelFilter = StationFuel | 'all' | 'anyWind'
export type CountryFilter = Station['country'] | 'All GB'
export type CostView = 'Markets' | 'Balancing' | 'Network'
export type Dialog =
  | 'sources'
  | 'history'
  | 'share'
  | 'shareLatest'
  | 'regions'
  | 'cuts'
  | 'cables'
  | 'balances'
  | 'trade'
  | 'bills'
  | 'spending'
  | 'rates'
  | 'why'
  | 'power'
  | null
export const topics = ['Imports', 'Grid limits', 'Your bill', 'Decisions'] as const
export type Topic = (typeof topics)[number]
export const whyRoutes: Record<Topic, string> = {
  Imports: 'why',
  'Grid limits': 'why-grid',
  'Your bill': 'why-bills',
  Decisions: 'why-policy',
}
const page = () => location.hash.slice(1).toLowerCase()
const initialTopic = () => topics.find((t) => whyRoutes[t] === page())
const initialScene = () => {
  if (page() === 'reductions') return 'Wind'
  if (['network', 'balancing'].includes(page())) return 'Costs'
  return scenes.find((s) => s.toLowerCase() === page()) ?? scenes[0]
}
const initialCostView = (): CostView =>
  page() === 'network' ? 'Network' : page() === 'balancing' ? 'Balancing' : 'Markets'
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const TOUR_TIME = 30000
export function setting(name: string) {
  try {
    return localStorage.getItem('voltz-' + name)
  } catch {
    return null
  }
}
export function remember(name: string, value: string) {
  try {
    localStorage.setItem('voltz-' + name, value)
  } catch {
    /* Private browsing. */
  }
}

async function json<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal, cache: 'no-cache' })
  if (!response.ok) throw new Error('HTTP ' + response.status)
  return response.json()
}
export function useSnapshot() {
  const [data, setData] = useState<Snapshot>()
  const [offline, setOffline] = useState(false)
  const [clock, setClock] = useState(Date.now)
  const [nonce, setNonce] = useState(0)
  useEffect(() => {
    let timer: number,
      ctrl: AbortController | undefined,
      disposed = false
    let startup = 0,
      previous = ''
    const load = async () => {
      window.clearTimeout(timer)
      ctrl?.abort()
      const current = new AbortController()
      ctrl = current
      let delay = 25_000
      try {
        const res = await fetch('/api/snapshot', {
          signal: AbortSignal.any([current.signal, AbortSignal.timeout(12000)]),
          cache: 'no-cache',
        })
        if (!res.ok) throw new Error('HTTP ' + res.status)
        const etag = res.headers.get('etag')
        if (!etag || etag !== previous) {
          const state: Snapshot = await res.json()
          if (!state.feeds || !Array.isArray(state.failed)) throw new Error('Invalid snapshot')
          if (current.signal.aborted) return
          setData(state)
          if (!state.feeds.grid?.data.length || !state.feeds.market) {
            delay = Math.min(12000, 1000 * 2 ** startup++)
            previous = ''
          } else previous = etag ?? ''
        } else await res.body?.cancel()
        setOffline(false)
      } catch {
        if (current.signal.aborted) return
        setOffline(true)
        delay = 10_000
      }
      if (!disposed && !current.signal.aborted) {
        setClock(Date.now())
        if (!document.hidden) timer = window.setTimeout(load, delay)
      }
    }
    const resume = () => {
      if (!document.hidden) void load()
      else window.clearTimeout(timer)
    }
    void load()
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      disposed = true
      ctrl?.abort()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [nonce])
  return { data, offline, clock, retry: () => setNonce((n) => n + 1) }
}

export type Loaded = {
  data: Snapshot
  offline: boolean
  clock: number
  retry: () => void
  latest: GridFrame
}
export function useController({ data, offline, clock, retry, latest }: Loaded) {
  const [scene, setScene] = useState<Scene>(initialScene)
  const [dialog, setDialog] = useState<Dialog>(() =>
    page() === 'history' ? 'history' : initialTopic() ? 'why' : null,
  )
  const [topic, setTopic] = useState<Topic>(() => initialTopic() ?? 'Imports')
  const [tour, setTour] = useState(
    () => !location.hash && !reducedMotion() && setting('tour') !== 'off',
  )
  const [cursor, setCursor] = useState<number | null>(null)
  const [playing, setPlaying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [neighbour, setNeighbour] = useState<string>()
  const [stations, setStations] = useState<Station[]>([])
  const [shapes, setShapes] = useState<Record<string, string>>({})
  const [resourceError, setResourceError] = useState(false)
  const [assetAttempt, setAssetAttempt] = useState(0)
  const [site, setSite] = useState<Station>()
  const [fuel, setFuel] = useState<FuelFilter>('all')
  const [country, setCountry] = useState<CountryFilter>('All GB')
  const [withPlan, setWithPlan] = useState(false)
  const [query, setQuery] = useState('')
  const [windSite, setWindSite] = useState(1)
  const [costView, setCostView] = useState<CostView>(initialCostView)
  const [reductions, setReductions] = useState(() => page() === 'reductions')
  const [cutTime, setCutTime] = useState<string>()
  const [farmCode, setFarmCode] = useState<string>()
  const [showBidPrices, setShowBidPrices] = useState(false)
  const [costDate, setCostDate] = useState<string>()
  const [boundary, setBoundary] = useState<string>()
  const [month, setMonth] = useState<number>()
  const [area, setArea] = useState<Area>('GB')
  const bill = useBilling(clock)
  const [mapKey, setMapKey] = useState(0)
  const [showPlaces, setShowPlaces] = useState(true)
  const [showRoutes, setShowRoutes] = useState(true)
  const [motion, setMotion] = useState(() => !reducedMotion() && setting('motion') !== 'off')
  const [focus, setFocus] = useState<{ lon: number; lat: number; zoom: number } | null>(null)
  const feeds = data.feeds
  const [openedAt] = useState(clock)
  const monitoring = useMemo(
    () => assessMonitoring(data, { now: clock, startedAt: openedAt }),
    [data, clock, openedAt],
  )
  const reductionsData = useMemo(
    () =>
      compareReductions(
        feeds.curtailment?.data ?? [],
        feeds.transfers?.data ?? [],
        feeds.windBids?.data,
        feeds.grid?.data,
      ),
    [feeds.curtailment, feeds.transfers, feeds.windBids, feeds.grid],
  )
  const farms = useMemo(() => farmLocations(stations), [stations])
  const cut = reductionsData.events.find((c) => c.time === cutTime) ?? reductionsData.events.at(-1)
  const farm = cut?.sites.find((s) => s.code === farmCode) ?? cut?.sites[0]
  const grid = feeds.grid!.data
  const hour = useMemo(
    () => latestPricedHour(grid, feeds.market?.data.price ?? []),
    [grid, feeds.market],
  )
  const current = Date.parse(latest.time)
  const frames = useMemo(() => historyEnding(grid, current), [grid, current])
  const first = Date.parse(frames[0].time)
  const requested = cursor === null ? current : Math.max(first, cursor)
  const frame = findAt(frames, requested) ?? latest
  const time = Date.parse(frame.time)
  const target = scene === 'Wind' && requested > current ? requested : time
  const history = useMemo(() => historyEnding(grid, time), [grid, time])
  const forecast = scene === 'Wind' && target > current
  const delayed = clock - current > STALE || offline
  const savedHour = !!hour && (delayed || clock - hour.end > STALE)
  const live = cursor === null
  useEffect(() => {
    const controller = new AbortController()
    setResourceError(false)
    Promise.all([
      json<Station[]>('/data/stations.json', controller.signal).then(setStations),
      json<Record<string, string>>('/data/regions.json', controller.signal).then(setShapes),
    ]).catch(() => {
      if (!controller.signal.aborted) setResourceError(true)
    })
    return () => controller.abort()
  }, [assetAttempt])

  const resetMap = useCallback(() => {
    setFocus(null)
    setMapKey((x) => x + 1)
  }, [])
  const interrupt = useCallback(() => {
    setTour(false)
    setPlaying(false)
  }, [])
  const now = useCallback(() => {
    setCursor(null)
    setPlaying(false)
  }, [])
  const select = useCallback(
    (next: Scene, subview?: 'Reductions' | CostView) => {
      setTour(false)
      setPlaying(false)
      setScene(next)
      setDialog(null)
      setExpanded(false)
      setNeighbour(undefined)
      setSite(undefined)
      resetMap()
      setCountry('All GB')
      setWithPlan(false)
      setFuel('all')
      setQuery('')
      setMonth(undefined)
      setCostDate(undefined)
      setBoundary(undefined)
      setReductions(subview === 'Reductions')
      setShowBidPrices(false)
      setCutTime(undefined)
      setFarmCode(undefined)
      setCostView(subview && subview !== 'Reductions' ? subview : 'Markets')
      if (next === 'Bills' || subview || (cursor !== null && cursor > current)) setCursor(null)
      if (window.innerWidth <= 960) window.scrollTo(0, 0)
      const path = (subview && subview !== 'Markets' ? subview : next).toLowerCase()
      if (location.hash !== '#' + path) window.history.replaceState(null, '', '#' + path)
    },
    [current, cursor, resetMap],
  )
  useEffect(() => {
    function handle() {
      if (page() === 'history') {
        interrupt()
        setDialog('history')
        return
      }
      const read = initialTopic()
      if (read) {
        interrupt()
        setTopic(read)
        setDialog('why')
        return
      }
      const route = initialScene()
      select(
        route,
        page() === 'reductions' ? 'Reductions' : route === 'Costs' ? initialCostView() : undefined,
      )
    }
    window.addEventListener('hashchange', handle)
    return () => window.removeEventListener('hashchange', handle)
  }, [select, interrupt])
  useEffect(() => {
    if (dialog === 'history') {
      window.history.replaceState(null, '', '#history')
    } else if (dialog === 'why' || dialog === 'shareLatest') {
      window.history.replaceState(null, '', '#' + whyRoutes[topic])
    } else if (initialTopic() || page() === 'history') {
      const path = reductions
        ? 'reductions'
        : scene === 'Costs' && costView !== 'Markets'
          ? costView.toLowerCase()
          : scene.toLowerCase()
      window.history.replaceState(null, '', '#' + path)
    }
  }, [dialog, topic, scene, costView, reductions])

  function tourSwitch() {
    if (!tour) {
      if (location.hash) window.history.replaceState(null, '', location.pathname + location.search)
      window.scrollTo(0, 0)
      setArea('GB')
      now()
      setDialog(null)
      setExpanded(false)
      setSite(undefined)
      setNeighbour(undefined)
      setFuel('all')
      setCountry('All GB')
      setWithPlan(false)
      setQuery('')
      setMonth(undefined)
      setCostDate(undefined)
      setBoundary(undefined)
      setCostView('Markets')
      setReductions(false)
      setShowBidPrices(false)
      setCutTime(undefined)
      setFarmCode(undefined)
      resetMap()
    }
    remember('tour', tour ? 'off' : 'on')
    setTour(!tour)
  }
  useEffect(() => {
    if (!tour) return
    const onScroll = () => {
      if (window.scrollY > 16) setTour(false)
    }
    window.addEventListener('scroll', onScroll)
    const handle = window.setTimeout(() => {
      if (scene === 'Wind' && !reductions && reductionsData.events.length) {
        setReductions(true)
        resetMap()
        return
      }
      if (scene === 'Costs' && costView === 'Markets') {
        setCostView('Balancing')
        return
      }
      if (scene === 'Costs' && costView === 'Balancing') {
        setCostView('Network')
        return
      }
      const next = scenes[(scenes.indexOf(scene) + 1) % scenes.length]
      setScene(next)
      setReductions(false)
      resetMap()
      setCostView('Markets')
    }, TOUR_TIME)
    return () => {
      window.clearTimeout(handle)
      window.removeEventListener('scroll', onScroll)
    }
  }, [scene, costView, tour, resetMap, reductions, reductionsData.events.length])

  useEffect(() => {
    if (!playing) return
    const id = window.setInterval(() => {
      setCursor((prev) => {
        if (prev === null) return null
        const now = Math.max(prev, first)
        return now + 3 * CYCLE >= current ? null : now + 3 * CYCLE
      })
    }, 800)
    return () => window.clearInterval(id)
  }, [playing, first, current])
  useEffect(() => {
    if (playing && cursor === null) setPlaying(false)
  }, [cursor, playing])
  function replay() {
    setTour(false)
    if (!playing && (cursor === null || cursor >= current)) setCursor(first)
    setPlaying(!playing)
  }
  function seek(t: number) {
    interrupt()
    setCursor(t >= current && scene !== 'Wind' ? null : t === current ? null : Math.max(first, t))
  }
  function open(next: Dialog) {
    interrupt()
    setDialog(next)
  }
  function showStation(s: Station, zoom = true) {
    interrupt()
    setSite(s)
    setExpanded(false)
    if (zoom) setFocus({ lon: s.lon, lat: s.lat, zoom: 2.55 })
  }
  function showLink(code: string) {
    interrupt()
    setExpanded(false)
    setNeighbour(code)
    setDialog(null)
  }
  function toggleMotion() {
    remember('motion', motion ? 'off' : 'on')
    setMotion(!motion)
  }
  const plan = findAt(feeds.plans?.data, time, HOUR / 2)
  const filtered = useMemo(() => {
    const text = query
      .toLowerCase()
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    return stations
      .filter(
        (s) =>
          (!withPlan || plan?.mw[s.id] !== undefined) &&
          (fuel === 'all' ||
            s.fuel === fuel ||
            (fuel === 'anyWind' && (s.fuel === 'offshore' || s.fuel === 'wind'))) &&
          (country === 'All GB' || s.country === country) &&
          (!text ||
            s.name
              .toLowerCase()
              .normalize('NFD')
              .replace(/[\u0300-\u036f]/g, '')
              .includes(text)),
      )
      .sort((a, b) => b.capacity - a.capacity)
  }, [stations, query, country, fuel, withPlan, plan])

  const network = feeds.network?.data.find((d) => d.date === costDate) ?? feeds.network?.data.at(-1)
  const state = {
    data,
    feeds,
    monitoring,
    // The latest published half hour can trail the five-minute grid clock.
    // Replay and all monetary calculations require the exact matching period.
    price: findAt(feeds.market?.data.price, time, live ? 2 * HOUR : HOUR / 2),
    demand: findAt(feeds.market?.data.demand, time, live ? 2 * HOUR : HOUR / 2),
    demandForecast: (feeds.market?.data.demandForecast ?? []).filter(
      (f) => Date.parse(f.time) > current && Date.parse(f.time) <= current + 24 * HOUR,
    ),
    windAtTarget: forecast ? findAt(feeds.market?.data.windForecast, target, HOUR) : undefined,
    balance: feeds.balancing?.data.find((d) => d.date === costDate) ?? feeds.balancing?.data.at(-1),
    network,
    offline,
    clock,
    retry,
    current,
    frames,
    first,
    frame,
    time,
    history,
    forecast,
    target,
    live,
    delayed,
    latest,
    scene,
    select,
    dialog,
    open,
    setDialog,
    tour,
    tourSwitch,
    cursor,
    now,
    playing,
    replay,
    seek,
    interrupt,
    expanded,
    setExpanded,
    neighbour,
    setNeighbour,
    showLink,
    stations,
    shapes,
    resourceError,
    retryAssets: () => setAssetAttempt((v) => v + 1),
    plan,
    site,
    setSite,
    showStation,
    withPlan,
    setWithPlan,
    fuel,
    setFuel,
    filtered,
    country,
    setCountry,
    query,
    setQuery,
    windSite,
    setWindSite,
    costView,
    setCostView: (next: CostView) => {
      interrupt()
      setCostView(next)
      window.history.replaceState(null, '', '#' + (next === 'Markets' ? 'costs' : next.toLowerCase()))
    },
    reductions,
    reductionsData,
    showBidPrices,
    setShowBidPrices,
    cut,
    farms,
    farm,
    setFarmCode,
    chooseCut: (time?: string) => {
      interrupt()
      setCutTime(time)
      setFarmCode(undefined)
      setNeighbour(undefined)
    },
    costDate,
    setCostDate,
    boundary,
    setBoundary,
    month,
    setMonth,
    area,
    setArea,
    bill,
    focus,
    setFocus,
    mapKey,
    resetMap,
    showPlaces,
    setShowPlaces,
    showRoutes,
    setShowRoutes,
    motion,
    toggleMotion,
    market: feeds.market?.data,
    hour,
    savedHour,
    topic,
    explain: (view: Topic = 'Imports') => {
      setTopic(view)
      open('why')
    },
    regional: findAt(feeds.regions?.data, time, HOUR / 2),
    weather: findAt(feeds.wind?.data, target, HOUR),
  }
  return state
}
export type Control = ReturnType<typeof useController>
export const Session = createContext<Control | null>(null)
export function useVoltz() {
  const state = useContext(Session)
  if (!state) throw new Error('Session is missing')
  return state
}
