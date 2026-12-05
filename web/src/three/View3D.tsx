import { useEffect, useRef, useState } from 'react'
import type { Building, Home, Pick, Snapshot } from '../types'
import { CityScene } from './cityScene'
import { PhoneScene } from './scenes'
import { apiFetch } from '../session'
import { ErrorBoundary } from '../ui/ErrorBoundary'
import { webglAvailable } from './support'

/** Shown instead of a 3D scene when the device cannot run WebGL (or the scene failed to start). */
function No3D({ kind }: { kind: 'house' | 'city' }) {
  return (
    <div className={`no3d no3d-${kind}`} role="img" aria-label="3D görünüm kullanılamıyor">
      <svg width="46" height="46" viewBox="0 0 46 46" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {kind === 'house' ? <path d="M7 22 23 8l16 14M11 20v18h24V20M19 38V27h8v11" /> : <path d="M6 38h34M10 38V16h10v22M20 38V8h10v30M30 38V22h8v16M13 21h4M13 27h4M24 14h2M24 20h2M24 26h2" />}
      </svg>
      <b>3D görünüm bu cihazda açılamadı</b>
      <span>{kind === 'house' ? 'Tarayıcı WebGL’i kapalı ya da desteklemiyor. Rakamlar ve kontroller çalışır.' : 'Tarayıcı WebGL’i kapalı ya da desteklemiyor. “Şebeke haritası” bölümündeki 2D tek hat şeması çalışır.'}</span>
    </div>
  )
}

export function House3D(props: { home: Home; weather: Snapshot['weather'] }) {
  if (!webglAvailable()) return <No3D kind="house" />
  return (
    <ErrorBoundary fallback={<No3D kind="house" />}>
      <House3DScene {...props} />
    </ErrorBoundary>
  )
}

function House3DScene({ home, weather }: { home: Home; weather: Snapshot['weather'] }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const sc = useRef<PhoneScene | null>(null)
  useEffect(() => {
    sc.current = new PhoneScene(cv.current!)
    const ro = new ResizeObserver(() => sc.current?.resize())
    ro.observe(cv.current!)
    return () => {
      ro.disconnect()
      sc.current?.dispose()
      sc.current = null
    }
  }, [])
  useEffect(() => {
    sc.current?.setHome(home.spec, home.st)
    sc.current?.update(home.st, weather)
  }, [home, weather])
  return <canvas ref={cv} />
}

/** Where the guided tour wants the city camera; a new `key` starts a new glide. */
export interface Glide {
  key: number
  to: Pick | null
  zoom: number
}

export function Grid3D(props: { snap: Snapshot; selected: Pick; onPick: (p: Pick) => void; resetKey: number; glide?: Glide }) {
  if (!webglAvailable()) return <No3D kind="city" />
  return (
    <ErrorBoundary fallback={<No3D kind="city" />}>
      <Grid3DScene {...props} />
    </ErrorBoundary>
  )
}

function Grid3DScene({ snap, selected, onPick, resetKey, glide }: { snap: Snapshot; selected: Pick; onPick: (p: Pick) => void; resetKey: number; glide?: Glide }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const lay = useRef<HTMLDivElement>(null)
  const sc = useRef<CityScene | null>(null)
  const pickRef = useRef(onPick)
  const snapRef = useRef(snap)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  pickRef.current = onPick
  snapRef.current = snap
  useEffect(() => {
    let dead = false
    apiFetch('/api/city')
      .then((r) => r.json())
      .then((d: { buildings: Building[] }) => {
        if (dead || !cv.current || !lay.current) return
        try {
          sc.current = new CityScene(cv.current, lay.current, snapRef.current.homes.map((h) => h.spec), d.buildings, (p) => pickRef.current(p))
          setReady(true)
        } catch (e) {
          console.error('3D şehir sahnesi başlatılamadı:', e)
          setFailed(true)
        }
      })
      .catch(() => {})
    return () => {
      dead = true
      sc.current?.dispose()
      sc.current = null
    }
  }, [])
  useEffect(() => {
    sc.current?.update(snap, selected)
  }, [snap, selected, ready])
  useEffect(() => {
    if (resetKey) sc.current?.resetView()
  }, [resetKey])
  useEffect(() => {
    if (glide && ready) sc.current?.glide(glide.to, glide.zoom)
  }, [glide, ready])
  if (failed) return <No3D kind="city" />
  return (
    <>
      <canvas ref={cv} />
      <div ref={lay} className="labels3d" />
      {!ready && <div className="maphint" style={{ top: '50%', right: '50%' }}>şehir yükleniyor…</div>}
    </>
  )
}
