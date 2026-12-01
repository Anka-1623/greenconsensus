import { Component, type ReactNode } from 'react'

/**
 * Keeps a failing part of the UI from erasing the whole page (an uncaught error in React unmounts the entire tree,
 * which on a phone looked like a blank dark screen). With `fallback` it replaces just that part; without, it shows
 * the error so it can be reported, with a way to reload or to open the app without 3D.
 */
export class ErrorBoundary extends Component<{ children: ReactNode; fallback?: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('arayüz hatası:', error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    const without3d = new URL(window.location.href)
    without3d.searchParams.set('3d', '0')
    return (
      <div className="boot" role="alert">
        <div style={{ maxWidth: 420, padding: 24 }}>
          <b style={{ color: 'var(--c-text)', fontSize: 16 }}>Bir şeyler ters gitti</b>
          <br />
          Sayfa beklenmedik bir hatayla durdu. Yeniden yüklemeyi deneyin; olmazsa 3D görünüm olmadan açın.
          <div style={{ display: 'flex', gap: 8, justifyContent: 'center', margin: '14px 0' }}>
            <button className="btn primary" onClick={() => window.location.reload()}>Yeniden yükle</button>
            <a className="btn" href={without3d.toString()}>3D olmadan aç</a>
          </div>
          <code style={{ display: 'block', fontSize: 11, color: 'var(--c-dim)', wordBreak: 'break-word' }}>{String(error.message).slice(0, 240)}</code>
        </div>
      </div>
    )
  }
}
