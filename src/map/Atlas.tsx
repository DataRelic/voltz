import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Crosshair, Expand, Layers3, Minus, Plus, Shrink, X } from 'lucide-react'
import { HEIGHT, WIDTH, project, type Point } from '../../shared/geo.ts'
import { useVoltz } from '../session.tsx'
import { ResourceStatus } from '../components/Atoms.tsx'
import { constrained, home, locate, viewport, zoomAt, type Camera, type Dimensions } from './camera.ts'
import { BoundaryMap } from './BoundaryMap.tsx'
import { CableMap } from './Cables.tsx'
import { ReductionLayer } from './ReductionLayer.tsx'
import {
  closestStation,
  DemandLayer,
  mapStations,
  Places,
  RegionLayer,
  type SitePoint,
  StationLayer,
  WindLayer,
} from './Layers.tsx'

function useSize() {
  const ref = useRef<HTMLElement>(null)
  const [dimensions, set] = useState<Dimensions>({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      set({ width, height })
    })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return { ref, dimensions }
}

interface Drag {
  points: Map<number, Point>
  distance: number
}
function local(el: HTMLElement, x: number, y: number): Point {
  const r = el.getBoundingClientRect()
  return [x - r.left, y - r.top]
}
const distance = ([x, y]: Point, [a, b]: Point) => Math.hypot(x - a, y - b)
const centre = ([x, y]: Point, [a, b]: Point): Point => [(x + a) / 2, (y + b) / 2]

export function Atlas() {
  const v = useVoltz()
  const network = v.scene === 'Costs' && v.costView === 'Network'
  const layer = v.reductions ? 'Flows' : network ? 'Generation' : v.scene
  const { ref, dimensions } = useSize()
  const [camera, set] = useState<Camera>(() => home(layer))
  const [hover, setHover] = useState<SitePoint>()
  const [layers, setLayers] = useState(false)
  const [imageError, setImageError] = useState(false)
  const [dragging, setDragging] = useState(false)
  const drag = useRef<Drag>({ points: new Map(), distance: 0 })
  const view = useMemo(() => viewport(dimensions, layer, camera), [dimensions, layer, camera])
  const display = useRef(view)
  display.current = view
  const flow = v.reductions || v.scene === 'Flows' || (v.scene === 'Costs' && !network)
  const wind = v.scene === 'Wind' && !v.reductions
  const stations = v.scene === 'Generation'
  const bills = v.scene === 'Bills'
  const demand = v.scene === 'Demand'
  const points = useMemo(
    () => (stations ? mapStations(view, v.filtered) : []),
    [stations, view, v.filtered],
  )
  const needsData =
    ((stations || v.reductions) && !v.stations.length) ||
    ((bills || demand) && !Object.keys(v.shapes).length)
  useLayoutEffect(() => {
    if (v.focus) {
      const [cx, cy] = project(v.focus.lon, v.focus.lat)
      set({ cx, cy, zoom: v.focus.zoom })
    } else set(home(layer))
    setHover(undefined)
  }, [v.mapKey, layer, v.focus])
  useEffect(() => {
    const el = ref.current!
    function wheel(event: WheelEvent) {
      if ((event.target as Element).closest('.map-tools,.layer-select')) return
      if (window.innerWidth < 961 && !event.ctrlKey && !v.expanded) return
      event.preventDefault()
      const current = display.current
      const factor = Math.exp(
        -Math.sign(event.deltaY) *
          Math.min(0.26, Math.abs(event.deltaY) * (event.ctrlKey ? 0.016 : 0.0028)),
      )
      set(zoomAt(current, factor, local(el, event.clientX, event.clientY)))
      setHover(undefined)
      v.interrupt()
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [v.expanded, v.interrupt, ref])
  useEffect(() => {
    if (!layers) return
    function outside(e: Event) {
      if (!(e.target as Element).closest('.map-tools,.layer-select')) setLayers(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setLayers(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [layers])

  function down(e: PointerEvent<HTMLElement>) {
    const target = e.target as Element
    if (e.button !== 0 || target.closest('button,input,select,a,.map-tools,.layer-select')) return
    const { points } = drag.current
    if (points.size === 0) drag.current.distance = 0
    points.set(e.pointerId, local(e.currentTarget, e.clientX, e.clientY))
    v.interrupt()
    if (!target.closest('.wire-hit,.region-shape,.cut-pin'))
      e.currentTarget.setPointerCapture(e.pointerId)
  }
  function move(e: PointerEvent<HTMLElement>) {
    const p = local(e.currentTarget, e.clientX, e.clientY)
    const touches = drag.current.points
    const prev = touches.get(e.pointerId)
    if (!prev) {
      if (e.pointerType === 'mouse' && stations && !layers) {
        const next = closestStation(points, p, false)
        if (next?.site.id !== hover?.site.id) setHover(next)
      }
      return
    }
    const another = [...touches].find(([id]) => id !== e.pointerId)?.[1]
    const before = another ? centre(prev, another) : prev,
      after = another ? centre(p, another) : p
    drag.current.distance += distance(p, prev)
    if (drag.current.distance < 3) return
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
    setHover(undefined)
    setDragging(true)
    const factor = another ? distance(p, another) / Math.max(1, distance(prev, another)) : 1
    set((cam) => {
      const current = viewport(dimensions, layer, cam)
      const next = zoomAt(current, factor, before)
      const scale = (current.scale * next.zoom) / cam.zoom
      return constrained({
        ...next,
        cx: next.cx + (before[0] - after[0]) / scale,
        cy: next.cy + (before[1] - after[1]) / scale,
      })
    })
    touches.set(e.pointerId, p)
  }
  function up(e: PointerEvent<HTMLElement>) {
    const { points: touches, distance } = drag.current
    if (!touches.delete(e.pointerId)) return
    if (touches.size === 0) setDragging(false)
    if (distance < 3 && stations && e.type === 'pointerup') {
      const nearest = closestStation(
        points,
        local(e.currentTarget, e.clientX, e.clientY),
        e.pointerType !== 'mouse',
      )
      if (nearest) v.showStation(nearest.site)
    }
  }
  function zoom(factor: number) {
    setHover(undefined)
    set(zoomAt(view, factor))
  }

  return (
    <section
      ref={ref}
      aria-label={v.reductions ? 'Wind reductions and matching cable flows' : v.scene + ' map'}
      className={
        'atlas' +
        (camera.zoom <= 1 && !v.expanded ? ' can-scroll' : '') +
        (dragging ? ' moving' : '') +
        (hover ? ' has-point' : '') +
        (view.scale < 0.385 ? ' small-scale' : '')
      }
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onLostPointerCapture={up}
      onPointerLeave={(e) => {
        setHover(undefined)
        if (!e.currentTarget.hasPointerCapture(e.pointerId)) up(e)
      }}
      onClickCapture={(e) => {
        if (drag.current.distance > 4 && !(e.target as Element).closest('button,input,a')) {
          e.stopPropagation()
          drag.current.distance = 0
        }
      }}
      onDoubleClick={(e) => {
        if (!(e.target as Element).closest('button,.wire-hit,.region-shape,.cut-pin,input'))
          set(zoomAt(view, 1.52, local(e.currentTarget, e.clientX, e.clientY)))
      }}
    >
      <div
        className="earth"
        style={{
          ...locate(view.flat(-WIDTH / 2, -HEIGHT / 2)),
          width: WIDTH * view.scale,
          height: HEIGHT * view.scale,
        }}
      >
        <img
          draggable="false"
          alt=""
          src="/data/atlas.webp"
          fetchPriority="high"
          onError={() => setImageError(true)}
          onLoad={() => setImageError(false)}
        />
      </div>
      {dimensions.width > 0 && (
        <>
          {v.showPlaces && !network && <Places view={view} />}
          {network && <BoundaryMap view={view} />}
          {flow && <CableMap view={view} />}
          {v.reductions && <ReductionLayer view={view} />}
          {stations && <StationLayer view={view} points={points} hovered={hover} />}
          {wind && <WindLayer view={view} />}
          {wind && (
            <a className="wind-credit" href="https://open-meteo.com/" target="_blank" rel="noreferrer">
              <span>Weather by </span>Open-Meteo
            </a>
          )}
          {demand && <DemandLayer view={view} />}
          {bills && <RegionLayer view={view} />}
        </>
      )}
      {needsData && (
        <div className="map-warning">
          <ResourceStatus />
        </div>
      )}
      {imageError && (
        <span className="map-warning">
          Basemap unavailable ·{' '}
          <button className="text-button" onClick={() => location.reload()}>
            Reload
          </button>
        </span>
      )}
      {layers && (
        <div className="layer-select">
          <div className="panel-heading">
            <h3>Map layers</h3>
            <button aria-label="Close map settings" onClick={() => setLayers(false)}>
              <X size={15} />
            </button>
          </div>
          <label className="check">
            <input
              type="checkbox"
              checked={v.showPlaces}
              onChange={() => v.setShowPlaces(!v.showPlaces)}
            />
            Place names
          </label>
          {flow && (
            <label className="check">
              <input
                type="checkbox"
                checked={v.showRoutes}
                onChange={() => v.setShowRoutes(!v.showRoutes)}
              />
              Cables
            </label>
          )}
          <label className="check">
            <input type="checkbox" checked={v.motion} onChange={v.toggleMotion} />
            Animation
          </label>
          <p className="note">Drag to pan. Pinch or use + and − to zoom.</p>
        </div>
      )}
      <div className="map-tools" role="group" aria-label="Map controls">
        <button
          title="Map settings"
          aria-label="Map settings"
          aria-expanded={layers}
          onClick={() => setLayers(!layers)}
        >
          <Layers3 />
        </button>
        <button
          title="Zoom in"
          aria-label="Zoom in"
          disabled={camera.zoom >= 8}
          onClick={() => zoom(1.38)}
        >
          <Plus />
        </button>
        <button
          title="Zoom out"
          aria-label="Zoom out"
          disabled={camera.zoom <= 0.82}
          onClick={() => zoom(1 / 1.38)}
        >
          <Minus />
        </button>
        <button aria-label="Reset map" title="Reset map" onClick={v.resetMap}>
          <Crosshair />
        </button>
        <button
          aria-label={v.expanded ? 'Restore panels' : 'Expand map'}
          title={v.expanded ? 'Restore panels' : 'Expand map'}
          onClick={() => v.setExpanded(!v.expanded)}
        >
          {v.expanded ? <Shrink /> : <Expand />}
        </button>
      </div>
    </section>
  )
}
