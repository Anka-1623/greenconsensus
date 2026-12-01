// How the signals behave right now: normal cycles, flashing yellow at night, or dark in a power cut.
// The 3D traffic and the console's traffic tag read the same rule.
export type SignalMode = 'normal' | 'night' | 'blackout'

export function signalMode(hour: number, unservedKw: number): SignalMode {
  if (unservedKw > 1) return 'blackout' // the grid cannot cover the load: lights are among what goes out
  if (hour >= 23.5 || hour < 5) return 'night'
  return 'normal'
}

export function trafficWord(level: number): string {
  return level < 0.25 ? 'sakin' : level < 0.6 ? 'orta' : level < 0.85 ? 'yoğun' : 'çok yoğun'
}
