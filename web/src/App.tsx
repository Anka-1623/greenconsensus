import { useEffect, useState } from 'react'
import { useEngine } from './api'
import { Console, type WinState } from './console/Console'
import { LOCAL } from './engine/local'
import { FujiContext, useAutoAnchor } from './fuji/useAutoAnchor'
import { useIsMobile } from './mobile'
import { PhoneApp } from './phone/PhoneApp'
import type { Conn } from './api'
import type { Snapshot } from './types'

const STAGE_W = 1800
const STAGE_H = 980

function useFit() {
  const [s, setS] = useState(1)
  useEffect(() => {
    const f = () => setS(Math.min(window.innerWidth / STAGE_W, window.innerHeight / STAGE_H))
    f()
    window.addEventListener('resize', f)
    return () => window.removeEventListener('resize', f)
  }, [])
  return s
}

/** Phone layout: one column. The home owner's app fills the screen; a switch opens the operator console. */
function MobileShell({ snap, conn, homeId, setHomeId }: { snap: Snapshot; conn: Conn; homeId: string; setHomeId: (id: string) => void }) {
  const [mode, setMode] = useState<'home' | 'ops'>('home')
  return (
    <div className={`m-root m-${mode}`}>
      <header className="m-bar">
        <div className="m-brand">
          <svg width="22" height="22" viewBox="0 0 26 26" aria-hidden="true"><rect width="26" height="26" rx="7" fill="#11231c" /><path d="M7 17c0-6 5-10 12-10-1 7-5 12-11 12" fill="none" stroke="#3ddc97" strokeWidth="1.8" /><circle cx="8" cy="18" r="2" fill="#3ddc97" /></svg>
          <span>GreenConsensus</span>
        </div>
        <div className="m-seg" role="tablist" aria-label="Görünüm">
          <button role="tab" aria-selected={mode === 'home'} className={mode === 'home' ? 'on' : ''} onClick={() => setMode('home')}>Ev sahibi</button>
          <button role="tab" aria-selected={mode === 'ops'} className={mode === 'ops' ? 'on' : ''} onClick={() => setMode('ops')}>Operatör</button>
        </div>
        <div className="m-status" aria-live="off"><span className={`dot ${conn === 'live' ? '' : 'down'}`} />{snap.time.clock}</div>
      </header>
      <div className="m-body">
        {mode === 'home' ? (
          <PhoneApp snap={snap} homeId={homeId} setHomeId={setHomeId} />
        ) : (
          <Console snap={snap} conn={conn} homeId={homeId} setHomeId={setHomeId} win="normal" setWin={() => {}} />
        )}
      </div>
    </div>
  )
}

export default function App() {
  const { snap, conn } = useEngine()
  const [homeId, setHomeId] = useState('E07')
  const [win, setWin] = useState<WinState>('normal')
  const scale = useFit()
  const mobile = useIsMobile()
  // Here rather than on the ledger page: blocks are recorded on Fuji whatever is on screen.
  const fuji = useAutoAnchor(snap?.ledger.height)
  if (!snap)
    return (
      <div className="boot">
        <div>
          <b style={{ color: 'var(--c-text)' }}>GreenConsensus</b>
          <br />
          {conn === 'full' ? (
            <>Demo şu an dolu: sunucu eşzamanlı oturum sınırında. Her cihaz kendi simülasyonunu çalıştırır, bu yüzden yer açılması birkaç dakika sürebilir. Sayfa kendiliğinden yeniden deneyecek.</>
          ) : conn === 'down' && LOCAL ? (
            <>Motor bu tarayıcıda başlatılamadı. Tarayıcınız WebAssembly&apos;yi desteklemiyor ya da engelliyor olabilir; güncel bir Chrome, Edge, Firefox veya Safari ile deneyin.</>
          ) : conn === 'down' ? (
            <>Rust motoruna bağlanılamadı, birkaç saniye içinde yeniden denenecek. Yerelde çalıştırıyorsanız önce sunucuyu başlatın: <code>./scripts/dev.sh</code></>
          ) : (
            LOCAL ? 'Motor tarayıcınızda başlatılıyor…' : 'Rust motoruna bağlanılıyor…'
          )}
        </div>
      </div>
    )
  if (mobile)
    return (
      <FujiContext.Provider value={fuji}>
        <MobileShell snap={snap} conn={conn} homeId={homeId} setHomeId={setHomeId} />
      </FujiContext.Provider>
    )
  return (
    <FujiContext.Provider value={fuji}>
      <div className="viewport">
        <div className={`stage win-${win}`} style={{ transform: `scale(${scale})` }}>
          {win !== 'max' && <PhoneApp snap={snap} homeId={homeId} setHomeId={setHomeId} />}
          {win !== 'min' ? (
            <Console snap={snap} conn={conn} homeId={homeId} setHomeId={setHomeId} win={win} setWin={setWin} />
          ) : (
            <button className="dock" onClick={() => setWin('normal')}>
              <svg width="30" height="30" viewBox="0 0 26 26"><rect width="26" height="26" rx="7" fill="#11231c" /><path d="M7 17c0-6 5-10 12-10-1 7-5 12-11 12" fill="none" stroke="#3ddc97" strokeWidth="1.8" /><circle cx="8" cy="18" r="2" fill="#3ddc97" /></svg>
              Operatör konsolunu aç
            </button>
          )}
        </div>
      </div>
    </FujiContext.Provider>
  )
}
