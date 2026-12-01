// Can this device/browser run the 3D scenes at all? three.js (r163+) needs WebGL 2. Some phones have it switched off
// (hardware acceleration off, blocklisted GPU, battery saver, a flag) and then creating the renderer throws, which
// used to take the whole page down. The UI checks this first and shows a plain placeholder instead.
//
// `?3d=0` forces the placeholder (an escape hatch, and handy for testing the fallback).

let cached: boolean | null = null

export function webglAvailable(): boolean {
  if (cached !== null) return cached
  if (new URLSearchParams(window.location.search).get('3d') === '0') return (cached = false)
  try {
    const gl = document.createElement('canvas').getContext('webgl2')
    cached = !!gl
    gl?.getExtension('WEBGL_lose_context')?.loseContext() // give the probe context back right away
  } catch {
    cached = false
  }
  return cached
}
