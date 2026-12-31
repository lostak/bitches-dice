// The clatter, made on the phone itself (no recordings): short knocks built from a few fading tones and a breath of noise.
// Bigger dice sound lower, harder hits louder and brighter, and a crowd of hits stays a crowd without blaring.
let ctx = null, out = null, bank = null, busy = []
export const on = { sound: true, buzz: true }

function knock(tones, noise, dur, sharp) {
  const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0); let low = 0
  for (let i = 0; i < n; i++) { const t = i / ctx.sampleRate; let v = 0; for (const [f, a, k] of tones) v += a * Math.sin(6.2832 * f * t) * Math.exp(-t * k); low += ((Math.random() * 2 - 1) - low) * sharp; d[i] = (v + low * noise * Math.exp(-t * 520 * sharp)) * Math.min(1, i / 12) }
  return b
}
const vary = (list, k) => list.map(([f, a, d]) => [f * (1 + (Math.random() - 0.5) * k), a, d])

/** Browsers only let sound start from a tap. */
export function wake() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return
    ctx = new C({ latencyHint: 'interactive' }); const c = ctx.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 6; c.attack.value = 0.002; c.release.value = 0.09
    out = ctx.createGain(); out.gain.value = 0.85; out.connect(c); c.connect(ctx.destination)
    const many = f => Array.from({ length: 5 }, f)
    bank = {
      die: many(() => knock(vary([[2350, 0.5, 150], [3900, 0.38, 190], [6100, 0.22, 260], [1240, 0.22, 170]], 0.24), 0.5, 0.06, 0.8)),
      felt: many(() => knock(vary([[150, 0.75, 62], [265, 0.35, 90], [1500, 0.05, 160]], 0.2), 0.5, 0.11, 0.12)),
      wood: many(() => knock(vary([[410, 0.55, 58], [760, 0.4, 80], [1620, 0.22, 120], [2900, 0.12, 190]], 0.2), 0.4, 0.13, 0.45)),
    }
  }
  if (ctx.state !== 'running') ctx.resume()
}

export function hit(what, strength, size, x) {
  if (!on.sound || !ctx || ctx.state !== 'running' || !bank[what]) return
  const now = ctx.currentTime; busy = busy.filter(t => t > now)
  if (busy.length > 14 || (busy.length > 7 && strength < 0.25)) return
  busy.push(now + 0.045)
  const s = ctx.createBufferSource(), g = ctx.createGain(), l = bank[what]; s.buffer = l[Math.floor(Math.random() * l.length)]
  s.playbackRate.value = (0.52 / size) ** 0.55 * (0.93 + Math.random() * 0.14) * (0.94 + strength * 0.12); g.gain.value = 0.05 + 0.75 * strength ** 1.35
  s.connect(g); if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-0.7, Math.min(0.7, x * 1.3)); g.connect(p); p.connect(out) } else g.connect(out)
  s.start(now + Math.random() * 0.006)
}

function tone(f, at, dur, gain, type = 'triangle') { const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at; o.type = type; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.02) }
const can = () => on.sound && ctx && ctx.state === 'running'
/** Bitches on the table: a rising little chime, one note each up to six. */
export function chime(n) { if (can()) for (let i = 0; i < Math.min(6, n); i++) { const f = 660 * 2 ** ([0, 4, 7, 12, 16, 19][i] / 12); tone(f, i * 0.075, 0.5, 0.13); tone(f * 2, i * 0.075, 0.3, 0.05, 'sine') } }
export function put() { hit('wood', 0.32, 0.5, 0) }
export function fanfare() { if (can()) [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => { tone(392 * 2 ** (s / 12), i * 0.11, 0.55, 0.15); tone(196 * 2 ** (s / 12), i * 0.11, 0.5, 0.08, 'sawtooth') }) }

let lastBuzz = 0
export function buzz(strength, ms = 0) {
  const now = performance.now(); if (!on.buzz || (!ms && now - lastBuzz < 38)) return
  lastBuzz = now; const d = ms || Math.round(4 + 12 * strength)
  try { if (window.BitchesApp && window.BitchesApp.buzz) window.BitchesApp.buzz(d, Math.round(40 + 215 * strength)); else if (navigator.vibrate) navigator.vibrate(d) } catch { /* no motor */ }
}
export function sleep() { if (ctx) ctx.suspend() }
