import { useEffect, useRef, useState } from 'react'
import { Copy, Download, Image as ImageIcon, Share2 } from 'lucide-react'
import { references, replayHour, type PricedHour } from '../../shared/evidence.ts'
import { bmrsLicence } from '../../shared/stations.ts'
import { useVoltz } from '../session.tsx'
import { atTime } from '../format.ts'
import { cardSize, drawHour } from '../share/art.ts'
import { describeHour, hourSources } from '../share/hour.ts'
import { Outside } from './Sources.tsx'

export function ShareHour() {
  const v = useVoltz()
  // Capture the data at the click. A refresh during a preview must never
  // mix a new caption or a new price with an already rendered PNG.
  const [snapshot] = useState(() => {
    const replay = v.dialog === 'share' && !v.live && !v.forecast && !v.reductions
    return {
      replay,
      reading: v.time,
      exact: replay ? replayHour(v.feeds.grid!.data, v.market?.price ?? [], v.time) : undefined,
      latest: v.hour,
      saved: v.savedHour,
    }
  })
  const [useLatest, setUseLatest] = useState(!snapshot.replay)
  const hour = useLatest ? snapshot.latest : snapshot.exact
  if (!hour)
    return (
      <div className="share-empty">
        <h3>{useLatest ? 'Waiting for a complete hour' : 'This hour has gaps'}</h3>
        <p>
          {!useLatest &&
            'The hour including the ' + atTime(snapshot.reading) + ' reading is incomplete. '}
          We need 12 consecutive five-minute readings for all ten cables and a matching GB price for
          each.
          {useLatest || !snapshot.latest ? ' Please try again after the next update.' : ''}
        </p>
        {!useLatest && snapshot.latest && (
          <button className="share-trigger" onClick={() => setUseLatest(true)}>
            Use the latest complete hour
          </button>
        )}
        <button className="more" onClick={() => v.open('sources')}>
          Check the sources
        </button>
      </div>
    )
  const kind = useLatest ? (snapshot.saved ? 'Saved hour' : 'Latest priced hour') : 'Replayed hour'
  return <HourExport hour={hour} kind={kind} />
}

function HourExport({ hour, kind }: { hour: PricedHour; kind: string }) {
  const info = describeHour(hour)
  const records = hourSources(hour)
  const canvas = useRef<HTMLCanvasElement>(null)
  const manual = useRef<HTMLTextAreaElement>(null)
  const [png, setPng] = useState<{ file: File; url: string }>()
  const [imageError, setImageError] = useState(false)
  const [manualCopy, setManualCopy] = useState(false)
  const [status, setStatus] = useState('')
  useEffect(() => {
    let closed = false
    let url: string | undefined
    const render = async () => {
      const img = new Image()
      img.src = '/data/atlas.webp'
      await Promise.all([
        img.decode(),
        ...['600 62px Space', '450 26px Inter', '500 26px Plex'].map((font) =>
          document.fonts.load(font),
        ),
      ])
      if (closed) return
      const target = canvas.current!
      const ctx = target.getContext('2d')
      if (!ctx) throw Error('Canvas unavailable')
      drawHour(ctx, img, hour)
      const blob = await new Promise<Blob | null>((resolve) => target.toBlob(resolve, 'image/png'))
      if (!blob) throw Error('PNG unavailable')
      if (closed) return
      const file = new File([blob], info.filename, { type: 'image/png' })
      url = URL.createObjectURL(file)
      setPng({ file, url })
    }
    void render().catch(() => {
      if (!closed) setImageError(true)
    })
    return () => {
      closed = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [hour, info.filename])

  useEffect(() => {
    if (manualCopy) {
      manual.current?.focus()
      manual.current?.select()
    }
  }, [manualCopy])

  const canShare =
    png && typeof navigator.share === 'function' && navigator.canShare?.({ files: [png.file] })
  const copyImage =
    typeof ClipboardItem !== 'undefined' &&
    !!navigator.clipboard?.write &&
    (!ClipboardItem.supports || ClipboardItem.supports('image/png'))
  async function send() {
    if (!png) return
    setStatus('')
    try {
      await navigator.share({ files: [png.file], title: 'Voltz · ' + info.stamp, text: info.caption })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return
      setStatus('Couldn’t open sharing on this device. Download the PNG or copy the text instead.')
    }
  }
  async function copy(asImage: boolean) {
    try {
      if (asImage && png)
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': png.file })])
      else await navigator.clipboard.writeText(info.caption)
      setManualCopy(false)
      setStatus(asImage ? 'Image copied.' : 'Text and source links copied.')
    } catch {
      if (!asImage) setManualCopy(true)
      setStatus(
        asImage
          ? 'The browser blocked image copying. Try Download PNG.'
          : 'Select and copy the text below.',
      )
    }
  }

  return (
    <div className="share-content">
      <div className="share-window">
        <b>{kind}</b>
        <span>{info.stamp}</span>
      </div>
      {imageError ? (
        <p className="notice">
          The image couldn’t be prepared. You can still copy these figures and their sources.
        </p>
      ) : (
        <div className="share-preview" aria-busy={!png}>
          {!png && <span role="status">Preparing your image…</span>}
          <canvas
            ref={canvas}
            {...cardSize}
            role="img"
            aria-label={info.headline + ' ' + info.totals + '. ' + info.values}
          />
        </div>
      )}
      <div className="share-actions">
        {canShare && (
          <button onClick={send}>
            <Share2 /> Share image
          </button>
        )}
        {png && (
          <a href={png.url} download={info.filename}>
            <Download /> Download PNG
          </a>
        )}
        {png && copyImage && (
          <button onClick={() => copy(true)}>
            <ImageIcon /> Copy image
          </button>
        )}
        <button onClick={() => copy(false)}>
          <Copy /> Copy text
        </button>
      </div>
      <div className="share-status" role="status">
        {status || 'Made on your device. Includes public grid data only.'}
      </div>
      {manualCopy && <textarea ref={manual} aria-label="Text to share" readOnly value={info.caption} />}
      <details open={imageError || undefined}>
        <summary>Figures, prices and sources</summary>
        <p>
          <b>{info.headline}</b>
          <br />
          {info.totals}
          <br />
          {info.values} {info.caveat}
        </p>
        <p>
          Each cable arrow shows its net direction over the hour. We count electricity in and out
          separately for the totals, even when a cable changes direction. Each five-minute reading is
          valued at the GB wholesale price for its half hour. We round only after adding up the
          readings, so displayed totals can differ by one.
        </p>
        <ul>
          {info.rates.map((rate, i) => (
            <li key={i}>
              <span>{rate.time}</span> <b>{rate.price}</b>
            </li>
          ))}
        </ul>
        <Outside href={references.flows}>Elexon · Five-minute cable readings</Outside>
        <Outside href={references.index}>Elexon · GB market index prices (APX)</Outside>
        <h3>Check this hour</h3>
        <p>
          Elexon uses UTC. In the cable file, use the 12 readings with start times from{' '}
          <strong>{records.first}</strong> to <strong>{records.last}</strong> inclusive. The file
          includes nearby publications to catch late readings. Elexon can revise its figures.
        </p>
        <Outside href={records.flows}>Cable data for this hour (JSON)</Outside>
        <Outside href={records.prices}>Matching GB prices (JSON)</Outside>
        <Outside href={bmrsLicence}>{info.credit}</Outside>
      </details>
    </div>
  )
}
