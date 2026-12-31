// A made-up relay with a clock of its own: messages take a moment, can get lost, and phones can lose the line.
import { Room } from '../src/room.js'
export class Hub {
  constructor(rnd = Math.random, { delay = [30, 180], loss = 0 } = {}) { this.t = 0; this.rnd = rnd; this.delay = delay; this.loss = loss; this.q = []; this.phones = []; this.billed = 0; this.perSec = new Map() }
  phone(id, on = {}) {
    const hub = this, r = { status: 'connecting', code: null, open(c) { r.code = c; if (r.held) return; r.status = 'connecting'; hub.at(120, () => { if (r.status === 'closed' || r.held) return; r.status = 'live'; r.onStatus && r.onStatus('live') }) }, close() { r.status = 'closed' }, send(m) { if (r.status !== 'live') return false; hub.pass(r, m); return true },
      drop() { r.held = true; r.status = 'connecting'; r.onStatus('connecting') }, back() { r.held = false; r.open(r.code) } }
    const log = { none: [], states: 0, films: [], reacts: [] }
    const room = new Room({ id, relay: r, now: () => hub.t, on: { state: (S, was) => { log.states++; on.state && on.state(S, was) }, people() {}, film: m => log.films.push(m), react: (n, k) => log.reacts.push([n, k]), none: w => log.none.push(w), save: S => { log.saved = JSON.stringify(S) } } })
    const p = { id, room, relay: r, log }; this.phones.push(p); return p
  }
  at(ms, f) { this.q.push({ t: this.t + ms, f, n: this.q.length }) }
  pass(from, m) {
    const text = JSON.stringify(m); let n = 1
    for (const p of this.phones) if (p.relay !== from && p.relay.code === from.code && p.relay.status === 'live') { n++; if (this.rnd() < this.loss) continue; const d = this.delay[0] + this.rnd() * (this.delay[1] - this.delay[0]), k = from.last = Math.max(from.last || 0, this.t + d); this.q.push({ t: k, n: this.q.length, f: () => p.relay.status === 'live' && p.room.hear(JSON.parse(text)) }) }
    this.billed += n; const s = Math.floor(this.t / 1000); this.perSec.set(s, (this.perSec.get(s) || 0) + n)
  }
  run(ms, each) {
    for (const end = this.t + ms; this.t < end;) {
      this.t += 50; const due = this.q.filter(x => x.t <= this.t).sort((a, b) => a.t - b.t || a.n - b.n); this.q = this.q.filter(x => x.t > this.t)
      for (const x of due) x.f()
      if (this.t % 150 === 0) for (const p of this.phones) if (!p.asleep) p.room.tick()
      if (each && each() === false) return true
    }
    return false
  }
}
export const seeded = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
