import { useEffect, useRef, useState } from 'react'
import type { Building, Home, Pick, Snapshot } from '../types'
import { CityScene } from './cityScene'
import { PhoneScene } from './scenes'
import { apiFetch } from '../session'

export function House3D({ home, weather }: { home: Home; weather: Snapshot['weather'] }) {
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

export function Grid3D({ snap, selected, onPick, resetKey }: { snap: Snapshot; selected: Pick; onPick: (p: Pick) => void; resetKey: number }) {
  const cv = useRef<HTMLCanvasElement>(null)
  const lay = useRef<HTMLDivElement>(null)
  const sc = useRef<CityScene | null>(null)
  const pickRef = useRef(onPick)
  const snapRef = useRef(snap)
  const [ready, setReady] = useState(false)
  pickRef.current = onPick
  snapRef.current = snap
  useEffect(() => {
    let dead = false
    apiFetch('/api/city')
      .then((r) => r.json())
      .then((d: { buildings: Building[] }) => {
        if (dead || !cv.current || !lay.current) return
        sc.current = new CityScene(cv.current, lay.current, snapRef.current.homes.map((h) => h.spec), d.buildings, (p) => pickRef.current(p))
        setReady(true)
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
  return (
    <>
      <canvas ref={cv} />
      <div ref={lay} className="labels3d" />
      {!ready && <div className="maphint" style={{ top: '50%', right: '50%' }}>şehir yükleniyor…</div>}
    </>
  )
}
