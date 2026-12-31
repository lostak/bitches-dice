// A roll as other phones see it. The phone that throws films its own table (where every die is, 30 times a second, and
// every knock) and sends the film in short pieces; the others play it back. So everybody sees the very same tumble end
// on the very same numbers, whatever phone they have. Nothing here knows about the screen or the line: it runs in Node.
export const FPS = 30, EVERY = 4 // physics steps a picture (120 a second)
const WHAT = ['die', 'felt', 'wood', 'air'], P = 1000, Q = 32000

const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 4096) s += String.fromCharCode.apply(null, u8.subarray(i, i + 4096)); return btoa(s) }
const bytes = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u }

/** How long a piece of film is: longer with more phones, since the relay counts a message once for every phone that gets it. */
export const pieceLength = phones => Math.max(0.25, Math.min(1, phones / 12))

export class Camera {
  /** ids: every die of the game, in order; send(piece) gets { i, d, h, end } */
  constructor(ids, piece, send) { this.at = new Map(ids.map((id, i) => [id, i])); this.n = ids.length; this.len = Math.round(piece * FPS); this.send = send; this.i = 0; this.steps = 0; this.last = new Map(); this.cut() }
  cut() { this.out = []; this.hits = []; this.count = 0 }
  hit(what, s, size, x) { if (this.hits.length < 5 * 90) this.hits.push(Math.min(255, this.count), WHAT.indexOf(what), Math.round(s * 255), Math.round(Math.min(1, size) * 255), Math.round((Math.max(-1, Math.min(1, x)) + 1) * 127)) }
  /** After every physics step. table: { dice, pose(id) } */
  step(table) { if (this.steps++ % EVERY === 0) this.shoot(table); if (this.count >= this.len) this.flush(false) }
  shoot(table) {
    const mask = new Uint8Array(Math.ceil(this.n / 8)), body = []
    for (const [id, i] of this.at) {
      if (!table.dice.has(id)) continue
      const { p, q } = table.pose(id), v = [...p.map(x => Math.round(Math.max(-32, Math.min(32, x)) * P)), ...q.map(x => Math.round(x * Q))], was = this.last.get(id)
      if (was && v.every((x, k) => Math.abs(x - was[k]) < (k < 3 ? 3 : 24))) continue // lies still: nothing to tell
      this.last.set(id, v); mask[i >> 3] |= 1 << (i & 7); body.push(v)
    }
    const u = new Uint8Array(mask.length + body.length * 14), dv = new DataView(u.buffer); u.set(mask)
    body.forEach((v, b) => v.forEach((x, k) => dv.setInt16(mask.length + b * 14 + k * 2, x)))
    this.out.push(u); this.count++
  }
  flush(end) {
    const n = this.out.reduce((s, u) => s + u.length, 0), all = new Uint8Array(n); let o = 0
    for (const u of this.out) { all.set(u, o); o += u.length }
    this.send({ i: this.i++, d: b64(all), h: b64(new Uint8Array(this.hits)), end }); this.cut()
  }
  end(table) { this.last.clear(); this.shoot(table); this.flush(true) }
}

const nlerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x + (s * b[i] - x) * t), l = Math.hypot(...q) || 1; return q.map(x => x / l) }

export class Film {
  constructor(ids) { this.ids = ids; this.frames = []; this.hits = []; this.t = -0.18; this.ended = false; this.done = false; this.now = new Map(); this.next = 0; this.idle = 0; this.stay = new Map() } // starts a moment late, so the next piece is there in time
  add({ i, d, h, end }) {
    if (this.ended || !(i >= this.next)) return
    this.next = i + 1
    const u = bytes(d), dv = new DataView(u.buffer), m = Math.ceil(this.ids.length / 8), base = this.frames.length; let o = 0
    while (o + m <= u.length) {
      const f = new Map(), mask = u.subarray(o, o + m); o += m
      this.ids.forEach((id, k) => {
        if (!(mask[k >> 3] >> (k & 7) & 1)) return
        if (o + 14 > u.length) return void (o = u.length)
        const v = []; for (let j = 0; j < 7; j++) v.push(dv.getInt16(o + j * 2)); o += 14
        f.set(id, { p: v.slice(0, 3).map(x => x / P), q: v.slice(3).map(x => x / Q) })
      })
      this.frames.push(f)
    }
    const k = bytes(h || ''); for (let j = 0; j + 5 <= k.length; j += 5) this.hits.push([base + k[j], WHAT[k[j + 1]] || 'felt', k[j + 2] / 255, k[j + 3] / 255, k[j + 4] / 127 - 1])
    if (end) this.ended = true
  }
  /** Plays on by dt seconds. put(id, p, q) for every die that is somewhere; hit(...) for every knock passed. */
  play(dt, put, hit) {
    if (this.done) return
    const lastAt = (this.frames.length - 1) / FPS, behind = lastAt - this.t
    if (!this.ended && this.t >= lastAt) { this.idle += dt; return } // waiting for the next piece
    this.idle = 0
    this.t = Math.min(lastAt, this.t + dt * (this.ended || behind < 1.4 ? 1 : behind > 4 ? 3 : 1.25))
    if (this.t < 0) return
    const at = this.t * FPS, a = Math.floor(at + 1e-6), k = at - a
    while (this.from === undefined || this.from < a) { this.from = this.from === undefined ? 0 : this.from + 1; for (const [id, x] of this.frames[this.from]) this.now.set(id, x) }
    const b = this.frames[a + 1]
    for (const [id, x] of this.now) { const y = b && b.get(id); if (y && k > 0) put(id, x.p.map((v, j) => v + (y.p[j] - v) * k), nlerp(x.q, y.q, k)); else put(id, x.p, x.q) }
    while (this.hits.length && this.hits[0][0] <= at) { const [, ...e] = this.hits.shift(); hit(...e) }
    if (this.ended && this.t >= lastAt) this.done = true
  }
}
