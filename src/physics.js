// The table as a physical thing: dice with weight, spin and bounce in a walled tray (Rapier, a rigid-body engine).
// The number a die shows is only ever read from how it came to rest. Nothing decides a roll beforehand.
import RAPIER from '@dimforge/rapier3d-compat'
import { KINDS, die, read, randomTurn } from './dice.js'

export const TRAY = { w: 10.4, d: 13.2, wall: 1.15 }
export const STEP = 1 / 120
const G = -88, FLAT = 0.994

export const ready = () => RAPIER.init()

export class Table {
  constructor(rnd = Math.random) {
    this.rnd = rnd
    const w = (this.world = new RAPIER.World({ x: 0, y: G, z: 0 }))
    w.timestep = STEP
    this.queue = new RAPIER.EventQueue(true)
    this.dice = new Map() // id -> { id, kind, size, body, held, stuck }
    this.byCollider = new Map()
    this.hand = null
    this.onHit = null // (what, strength 0..1, die size, x) for sound and buzz
    const { w: W, d: D } = TRAY, T = 3, H = 30
    const box = (x, y, z, hx, hy, hz, what, friction, bounce) => {
      const c = w.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(friction).setRestitution(bounce))
      this.byCollider.set(c.handle, { what })
    }
    box(0, -T, 0, W, T, D, 'felt', 0.75, 0.32)
    box(-W / 2 - T, H / 2 - 1, 0, T, H, D, 'wood', 0.25, 0.62)
    box(W / 2 + T, H / 2 - 1, 0, T, H, D, 'wood', 0.25, 0.62)
    box(0, H / 2 - 1, -D / 2 - T, W, H, T, 'wood', 0.25, 0.62)
    box(0, H / 2 - 1, D / 2 + T, W, H, T, 'wood', 0.25, 0.62)
    box(0, 13 + T, 0, W, T, D, 'air', 0, 0.2)
  }

  add(id, kind, size, p, q) {
    const D = die(kind), pts = new Float32Array(D.core.flat().map(x => x * size))
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p[0], p[1], p[2]).setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] })
      .setLinearDamping(0.12).setAngularDamping(0.35).setCcdEnabled(true).setCanSleep(false))
    const c = this.world.createCollider(RAPIER.ColliderDesc.roundConvexHull(pts, D.round * size).setDensity(1).setFriction(0.12).setRestitution(0.42)
      .setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60 * size ** 3), body)
    const d = { id, kind, size, body, was: null, still: 0, nudges: 0 }
    this.byCollider.set(c.handle, { what: 'die', d })
    d.collider = c.handle
    this.dice.set(id, d)
    this.quiet = 0
    return d
  }

  remove(id) {
    const d = this.dice.get(id)
    if (!d) return
    this.byCollider.delete(d.collider); this.world.removeRigidBody(d.body); this.dice.delete(id)
  }

  clear() { for (const id of [...this.dice.keys()]) this.remove(id) }

  pose(id, out = {}) {
    const b = this.dice.get(id).body, t = b.translation(), r = b.rotation()
    out.p = [t.x, t.y, t.z]; out.q = [r.x, r.y, r.z, r.w]
    return out
  }

  // ---- rolling: scoop every die on the table into a hand, rattle it, let go
  scoop(at = [0, 6, 3.6]) {
    const list = [...this.dice.values()], n = list.length, big = Math.max(...list.map(d => d.size), 0.5), R = 0.62 * big * Math.cbrt(n) + 0.15
    list.forEach((d, i) => {
      // spots spread evenly through a ball
      const r = R * Math.cbrt((i + 0.5) / n), y = 1 - 2 * ((i * 0.618034) % 1), a = i * 2.399963, s = Math.sqrt(1 - y * y)
      d.spot = [r * s * Math.cos(a), r * y * 0.85, r * s * Math.sin(a)]
      d.still = 0; d.nudges = 0
      d.body.setGravityScale(0, true)
    })
    this.hand = { at: at.slice(), v: [0, 0, 0], shake: 0.4, t: 0, R }
    this.rolling = true
  }

  /** Where the hand is (from a finger), and how hard it shakes: 0 = still, 1 = hard. */
  moveHand(at, shake) {
    if (!this.hand) return
    if (at) { const m = this.hand.R + 0.35; this.hand.at = [Math.max(-TRAY.w / 2 + m, Math.min(TRAY.w / 2 - m, at[0])), at[1], Math.max(-TRAY.d / 2 + m, Math.min(TRAY.d / 2 - m, at[2]))] }
    if (shake !== undefined) this.hand.shake = Math.min(1, shake)
  }

  /** Lets go. `v` is a flick of the finger in the table's plane; with none, a good throw to the far end. */
  release(v) {
    if (!this.hand) return
    const r = this.rnd, span = (a, b) => a + (b - a) * r()
    let [x, z] = v || [span(-13, 13), -span(25, 33)]
    const s = Math.hypot(x, z) || 1, k = Math.min(36, Math.max(17, s)) / s
    x *= k; z *= k
    for (const d of this.dice.values()) {
      d.body.setGravityScale(1, true)
      d.body.setLinvel({ x: x + span(-10, 10), y: span(-6, 7), z: z + span(-10, 10) }, true)
      d.body.setAngvel({ x: span(-26, 26), y: span(-26, 26), z: span(-26, 26) }, true)
    }
    this.hand = null; this.since = 0; this.quiet = 0
  }

  /** The hand turns every die to a direction picked evenly at random; the throw then does the rest. */
  mix() { for (const d of this.dice.values()) { const q = randomTurn(this.rnd); d.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true) } }

  step() {
    if (this.hand) this.carry()
    this.world.step(this.queue)
    this.queue.drainContactForceEvents(e => {
      if (!this.onHit) return
      const a = this.byCollider.get(e.collider1()), b = this.byCollider.get(e.collider2())
      if (!a || !b) return
      const d = (a.d || b.d), other = a.d && b.d ? 'die' : (a.d ? b.what : a.what), f = e.totalForceMagnitude() * STEP / d.size ** 3
      // resting weight presses all the time: only a blow makes a sound
      if (f > 2.2) this.onHit(other, Math.min(1, f / 34), d.size * KINDS[d.kind].inr, d.body.translation().x / TRAY.w)
    })
    if (this.rolling && !this.hand) this.judge()
  }

  carry() {
    const h = this.hand, r = this.rnd; h.t += STEP
    const s = 0.25 + h.shake * 1.15, c = [h.at[0] + Math.sin(h.t * 23) * s, h.at[1] + Math.sin(h.t * 31 + 1) * s * 0.55, h.at[2] + Math.cos(h.t * 19) * s * 0.8]
    for (const d of this.dice.values()) {
      const p = d.body.translation(), k = 17, t = [c[0] + d.spot[0] - p.x, c[1] + d.spot[1] - p.y, c[2] + d.spot[2] - p.z], w = d.body.angvel()
      const l = Math.hypot(...t) * k, m = l > 46 ? 46 / l * k : k
      d.body.setLinvel({ x: t[0] * m, y: t[1] * m, z: t[2] * m }, true)
      const j = 5 + 8 * h.shake
      d.body.setAngvel({ x: w.x * 0.985 + (r() - 0.5) * j, y: w.y * 0.985 + (r() - 0.5) * j, z: w.z * 0.985 + (r() - 0.5) * j }, true)
    }
  }

  /** Waits until every die lies flat on the felt. One that leans on another or sits on top gets a knock and tumbles again. */
  judge() {
    this.since += STEP
    let all = true
    for (const d of this.dice.values()) {
      const v = d.body.linvel(), w = d.body.angvel(), p = d.body.translation()
      if (!(Math.abs(p.x) < TRAY.w / 2 + 1 && Math.abs(p.z) < TRAY.d / 2 + 1 && p.y > -1)) { this.drop(d); all = false; continue } // never seen, but nobody may lose a die
      const calm = Math.hypot(v.x, v.y, v.z) < 0.12 && Math.hypot(w.x, w.y, w.z) < 0.18
      d.still = calm ? d.still + 1 : 0
      if (d.still < 10) { all = false; continue }
      if (!this.good(d)) { all = false; this.knock(d) }
    }
    if (all) { this.rolling = false; const f = this.onSettled; if (f) f(this.results()) }
  }

  good(d) {
    const r = d.body.rotation(), p = d.body.translation()
    return read(d.kind, [r.x, r.y, r.z, r.w]).flat > FLAT && Math.abs(p.y - KINDS[d.kind].inr * d.size) < 0.07
  }

  knock(d) {
    const r = this.rnd, p = d.body.translation(), s = (a, b) => a + (b - a) * r()
    d.still = 0
    if (++d.nudges > 7) return this.drop(d)
    d.body.setLinvel({ x: s(-7, 7) - p.x * 0.8, y: s(8, 13), z: s(-7, 7) - p.z * 0.8 }, true)
    d.body.setAngvel({ x: s(-22, 22), y: s(-22, 22), z: s(-22, 22) }, true)
  }

  /** Drops a die again over the emptiest spot of the tray. */
  drop(d) {
    let best = [0, 0], far = -1
    for (let i = 0; i < 40; i++) {
      const x = (this.rnd() - 0.5) * (TRAY.w - 2), z = (this.rnd() - 0.5) * (TRAY.d - 2)
      let near = 99
      for (const o of this.dice.values()) if (o !== d) { const p = o.body.translation(); near = Math.min(near, Math.hypot(p.x - x, p.z - z)) }
      if (near > far) { far = near; best = [x, z] }
    }
    const q = randomTurn(this.rnd), s = () => (this.rnd() - 0.5) * 20
    d.body.setTranslation({ x: best[0], y: 5, z: best[1] }, true); d.body.setRotation({ x: q[0], y: q[1], z: q[2], w: q[3] }, true)
    d.body.setLinvel({ x: 0, y: -6, z: 0 }, true); d.body.setAngvel({ x: s(), y: s(), z: s() }, true)
    d.still = 0; d.nudges = 3
    this.rolling = true; this.since = this.since || 0
  }

  results() { const out = {}; for (const d of this.dice.values()) { const r = d.body.rotation(); out[d.id] = read(d.kind, [r.x, r.y, r.z, r.w]).value } return out }
}
