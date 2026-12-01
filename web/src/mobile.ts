// Phone layout switch. The desktop UI is a fixed 1800x980 stage (phone mock-up next to the operator console);
// on a phone that would shrink to unreadable. Below this width the UI becomes a single column instead:
// the home owner's app full screen, with a switch to the operator console.
//
// `?m=1` / `?m=0` force the mobile / desktop layout (handy for previewing a phone layout on a desktop).

import { useEffect, useState } from 'react'

const QUERY = '(max-width: 820px), (pointer: coarse) and (max-height: 500px)'

function forced(): boolean | null {
  const m = new URLSearchParams(window.location.search).get('m')
  return m === '1' ? true : m === '0' ? false : null
}

export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() => forced() ?? window.matchMedia(QUERY).matches)
  useEffect(() => {
    if (forced() !== null) return
    const mq = window.matchMedia(QUERY)
    const on = () => setMobile(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return mobile
}

/**
 * A touch phone/tablet: render the 3D scenes with a cheaper recipe (smaller shadow maps, no ambient-occlusion pass,
 * lower pixel ratio). Independent of the layout above, so a narrow desktop window keeps the full quality.
 */
export const LOW_POWER: boolean =
  typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) <= 900
