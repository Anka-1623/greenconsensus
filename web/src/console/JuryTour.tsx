// Guided tour for a jury or a first-time visitor: walks through the console in six steps with live numbers.
// It only switches pages, selects a home and moves the city camera; the simulation itself is left as it is.
import { useEffect, useState } from 'react'
import type { Snapshot } from '../types'
import { STEP_S, STEPS } from './tourSteps'

/** Mounted with `key={step}`, so every step starts with a fresh timer. */
export function JuryTour({ step, snap, homeId, buildings, go, close }: { step: number; snap: Snapshot; homeId: string; buildings: number; go: (i: number) => void; close: () => void }) {
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const last = step === STEPS.length - 1
  const running = !paused && elapsed < STEP_S
  useEffect(() => {
    if (!running) return
    // count real time: a busy 3D page delays the timer, it must not stretch the step
    let prev = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const d = (now - prev) / 1000
      prev = now
      setElapsed((e) => e + d)
    }, 100)
    return () => window.clearInterval(id)
  }, [running])
  // the last step stays on screen until it is closed
  useEffect(() => {
    if (elapsed >= STEP_S && !last) go(step + 1)
  }, [elapsed, last, step, go])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
      else if (e.key === 'ArrowRight' && !last) go(step + 1)
      else if (e.key === 'ArrowLeft' && step > 0) go(step - 1)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step, last, go, close])
  const st = STEPS[step]
  return (
    <div className="tour-host">
      <section className="tour" role="dialog" aria-label="Jüri turu" aria-live="polite">
        <div className="tour-h">
          <span className="tour-n">Jüri turu · {step + 1} / {STEPS.length}</span>
          <div className="tour-dots" aria-hidden="true">
            {STEPS.map((_, i) => (
              <i key={i} className={i === step ? 'on' : i < step ? 'done' : ''} />
            ))}
          </div>
          <button className="tour-x" onClick={close} aria-label="Turu kapat">✕</button>
        </div>
        <h3>{st.title}</h3>
        <p>{st.text(snap, homeId, buildings)}</p>
        <div className="tour-bar"><i style={{ width: `${Math.min(100, (elapsed / STEP_S) * 100)}%` }} /></div>
        <div className="tour-ctl">
          <button className="btn" disabled={step === 0} onClick={() => go(step - 1)}>‹ Geri</button>
          {!(last && elapsed >= STEP_S) && <button className="btn" onClick={() => setPaused((p) => !p)}>{paused ? '▶ Sürdür' : '❚❚ Duraklat'}</button>}
          {last ? (
            <button className="btn primary" onClick={close}>Turu bitir</button>
          ) : (
            <button className="btn primary" onClick={() => go(step + 1)}>İleri ›</button>
          )}
        </div>
      </section>
    </div>
  )
}
