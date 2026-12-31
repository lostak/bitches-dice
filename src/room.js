// One game on several phones, without a server that knows the rules. Every phone holds the whole game (S). Only one phone
// may change it at a time: the phone of the player whose turn it is, or, between games, the first phone in the list that is
// here. Each change gets a higher number, everybody tells its number every few seconds, and whoever is behind is sent
// the newest. So a lost message, a tunnel or a closed app only means catching up. No screen and no network here: tests
// run whole games between made-up phones.
import * as G from './game.js'
import { KINDS } from './dice.js'

export const TALK = 1 // the version of this language; a phone that hears a higher one needs an update
const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ' // no vowels, so a code is never a word
const SEND = 140, ASK = 1200, MISS = 7000
export const REACTIONS = ['👏', '😂', '😱', '🍺']

export const makeCode = (rnd = Math.random) => Array.from({ length: 5 }, () => LETTERS[Math.floor(rnd() * LETTERS.length)]).join('')
/** The code in what somebody typed, scanned or pasted: ktrwp, KTR-WP, or a whole link. */
export function readCode(t) {
  t = String(t || ''); const link = /[#/]([a-z]{5})\/?$/i.exec(t.trim())
  const c = (link ? link[1] : t.replace(/[\s-]/g, '')).toUpperCase()
  return c.length === 5 && [...c].every(x => LETTERS.includes(x)) ? c : ''
}

const isId = x => typeof x === 'string' && /^[a-z0-9]{6,16}$/.test(x)
const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b
const cleanNames = l => (Array.isArray(l) ? l : []).slice(0, G.MAX_PLAYERS).map(n => String(n).replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 24))

/** A game that came over the line, rebuilt from known parts only; null when anything is off. */
export function cleanGame(x) {
  try {
    const names = cleanNames(x.names), dice = G.cleanDice(x.dice), n = names.length
    if (!n || !int(x.rounds, 1, G.MAX_ROUNDS) || !Array.isArray(x.rows) || !x.rows.length || x.rows.length > 60) return null
    const pile = new Map(G.pile(dice).map(d => [d.id, d.kind])), worst = G.worst(dice)
    const rows = x.rows.map(r => {
      const who = r.who.map(i => { if (!int(i, 0, n - 1)) throw 0; return i }), points = {}; if (!who.length) throw 0
      for (const i of who) if (r.points[i] !== undefined) { if (!int(r.points[i], 0, worst)) throw 0; points[i] = r.points[i] }
      return { who, off: !!r.off, points }
    })
    if (!int(x.r, 0, rows.length - 1) || !int(x.p, 0, rows[x.r].who.length - 1)) return null
    const seen = new Set(), die = d => { if (pile.get(d.id) !== d.kind || seen.has(d.id) || !int(d.value, 1, KINDS[d.kind].sides)) throw 0; seen.add(d.id); return { id: d.id, kind: d.kind, value: d.value } }
    let turn = null
    if (!x.over) { turn = { locked: x.turn.locked.map(die), live: x.turn.live ? x.turn.live.map(d => ({ ...die(d), keep: !!d.keep })) : null, rolls: x.turn.rolls }; if (!int(turn.rolls, 0, 99) || (turn.live && seen.size !== pile.size)) return null }
    const bitches = names.map((_, i) => (int(x.bitches[i], 0, 1e4) ? x.bitches[i] : 0))
    return { v: 1, names, dice, rounds: x.rounds, rows, p: x.p, r: x.r, turn, over: !!x.over, bitches }
  } catch { return null }
}
export function clean(x) {
  try {
    if (!x || !int(x.e, 0, 1e6) || !int(x.v, 0, 1e9) || !isId(x.by) || readCode(x.code) !== x.code || !['lobby', 'play'].includes(x.on) || !int(x.gid, 0, 1e6) || !int(x.rounds, 1, G.MAX_ROUNDS)) return null
    const ids = new Set(), phones = x.phones.slice(0, 24).map(p => { if (!isId(p.id) || ids.has(p.id)) throw 0; ids.add(p.id); return { id: p.id, names: cleanNames(p.names) } })
    const S = { e: x.e, v: x.v, by: x.by, code: x.code, on: x.on, gid: x.gid, phones, dice: G.cleanDice(x.dice), rounds: x.rounds, g: null, seats: [], stand: null, lay: null, note: null }
    if (x.on === 'lobby') return S
    S.g = cleanGame(x.g); if (!S.g || x.seats.length !== S.g.names.length || !x.seats.every(isId)) return null
    S.seats = x.seats.slice()
    if (x.stand) { if (!isId(x.stand.id)) return null; S.stand = { r: x.stand.r | 0, p: x.stand.p | 0, id: x.stand.id } }
    if (x.lay && S.g.turn && S.g.turn.live) { S.lay = {}; for (const d of S.g.turn.live) { const l = x.lay[d.id]; if (l && l.p.length === 3 && l.q.length === 4 && [...l.p, ...l.q].every(v => typeof v === 'number' && Math.abs(v) < 40)) S.lay[d.id] = { p: l.p.slice(), q: l.q.slice() } } }
    const t = x.note; if (t && int(t.who, 0, S.g.names.length - 1) && int(t.points, 0, 1e4) && int(t.tops, 0, 99) && int(t.rolls, 0, 99) && int(t.k, 0, 1e6)) S.note = { k: t.k, who: t.who, points: t.points, tops: t.tops, rolls: t.rolls }
    return S
  } catch { return null }
}
/** > 0 when a is newer than b. A new era (somebody took over for a phone out of reach) beats any number. */
export const newer = (a, b) => a.e - b.e || a.v - b.v || (a.by === b.by ? 0 : a.by > b.by ? 1 : -1)

export class Room {
  /** relay: { open(code), send(m), close(), onMessage, onStatus, status }; on: { state(S, was), people(), film(m), react(name, k), none(why), save(S) } */
  constructor({ id, relay, on, now = () => Date.now() }) {
    this.id = id; this.relay = relay; this.on = on; this.now = now
    this.S = null; this.want = null; this.seen = new Map(); this.away = new Map(); this.gone = new Set(); this.sentAt = this.askedAt = this.beatAt = this.toldAt = -1e9; this.dirty = false; this.last = now(); this.map = ''; this.closed = false; this.me = Math.random().toString(36).slice(2, 10)
    relay.onMessage = m => { try { this.hear(m) } catch (e) { console.warn('message', e) } }
    relay.onStatus = s => { if (s === 'live') { this.fresh(); this.ask(true); if (this.want) this.knock() } this.look(true) }
  }

  // ---- getting in and out
  host(code, names, dice, rounds) { this.S = { e: 0, v: 1, by: this.id, code, on: 'lobby', gid: 0, phones: [{ id: this.id, names: cleanNames(names) }], dice: G.cleanDice(dice), rounds, g: null, seats: [], stand: null, lay: null, note: null }; this.code = code; this.on.save(this.S); this.relay.open(code) }
  join(code, names) { this.code = code; this.want = cleanNames(names); this.since = this.now(); this.knockAt = 0; this.relay.open(code) }
  resume(S) { this.S = clean(S); if (!this.S) return false; this.code = this.S.code; this.fresh(); this.relay.open(this.code); return true }
  leave() { this.say({ t: 'bye' }); this.closed = true; this.relay.close() }
  knock() { this.knockAt = this.now(); this.say({ t: 'join', names: this.want }) }
  /** The names on this phone, while the next game is not on yet. */
  rename(names) {
    names = cleanNames(names); const me = this.S && this.S.phones.find(p => p.id === this.id)
    if (me && JSON.stringify(me.names) === JSON.stringify(names)) return
    if (this.writer() === this.id && me) this.change(S => { S.phones.find(p => p.id === this.id).names = names }); else { this.want = names; this.since = this.now(); this.knock() }
  }

  // ---- who is here, and who may do what
  get up() { return this.relay.status === 'live' }
  beat() { return Math.max(6000, (this.S ? this.S.phones.length : 1) * 1500) }
  /** Without a line nobody can be called gone. */
  live(id) { return id === this.id || (!this.gone.has(id) && (!this.up || (this.now() - (this.away.get(id) ?? this.now()) < 8000 && this.now() - (this.seen.get(id) ?? this.now()) < this.beat() * 3.3))) }
  fresh() { const t = this.now(); if (this.S) for (const p of this.S.phones) if (this.live(p.id) || !this.gone.has(p.id)) this.seen.set(p.id, t) }
  chair() { const p = this.S && this.S.phones.find(p => this.live(p.id)); return p ? p.id : this.id }
  /** The phone of the player whose turn it is; null between games. */
  owner() { const S = this.S, g = S && S.g; if (!g || g.over) return null; const s = S.stand; return s && s.r === g.r && s.p === g.p ? s.id : S.seats[G.current(g)] }
  writer() { return this.owner() || this.chair() }
  mine() { return this.owner() === this.id }
  phoneOf(player) { return this.S.seats[player] }
  names() { return this.S.phones.flatMap(p => p.names.map(n => ({ n, id: p.id }))) }

  // ---- changing the game (only the writer), and telling everybody
  change(f) { const S = this.S; if (f) f(S); S.v++; S.by = this.id; this.dirty = true; this.on.save(S); this.flush() }
  flush(at_once) { if (!this.dirty || (!at_once && this.now() - this.sentAt < Math.max(SEND, this.S.phones.length * 60))) return; if (this.say({ t: 's', S: this.S })) { this.sentAt = this.beatAt = this.now(); this.dirty = false } }
  say(m) { return !this.closed && this.relay.send({ ...m, from: this.id, me: this.me, talk: TALK }) }
  film(piece) { const g = this.S.g; this.say({ t: 'f', k: this.rollKey(g), ...piece }) }
  rollKey(g) { return [this.S.gid, g.r, g.p, g.turn ? g.turn.rolls : 0].join('.') }
  react(k) { this.say({ t: 'r', k }) }
  sleep() { this.say({ t: 'zz' }) }
  awake() { this.fresh(); this.ask(true) }

  start() {
    const all = this.names(); if (!all.length || all.length > G.MAX_PLAYERS) return false
    this.change(S => { S.on = 'play'; S.gid++; S.g = G.newGame(all.map((x, i) => x.n || `Player ${i + 1}`), S.dice, S.rounds); S.seats = all.map(x => x.id); S.stand = S.lay = S.note = null }); return true
  }
  /** The same people again, without those who left. */
  again() { this.change(S => { S.phones = S.phones.filter(p => !this.gone.has(p.id)) }); return this.start() }
  lobby() { this.change(S => { S.on = 'lobby'; S.g = null; S.seats = []; S.stand = S.lay = S.note = null; S.phones = S.phones.filter(p => !this.gone.has(p.id)) }) }
  settle(dice, rounds) { this.change(S => { S.dice = G.cleanDice(dice); S.rounds = rounds }) }
  remove(id) { if (id !== this.id) this.change(S => { S.phones = S.phones.filter(p => p.id !== id) }) }
  /** The player's phone is out of reach: the first phone that is here takes this one turn over. */
  canStand() { const o = this.owner(); return !!o && o !== this.id && this.up && !this.live(o) && this.chair() === this.id }
  standIn() { if (!this.canStand()) return false; this.change(S => { S.e++; S.stand = { r: S.g.r, p: S.g.p, id: this.id } }); return true }

  // ---- listening
  hear(m) {
    if (this.closed || !m || !isId(m.from)) return
    if (m.from === this.id) { // a second phone with this phone's name (moved over with a backup, or a second tab): the one that comes later takes a new one
      if (m.me !== this.me && m.t === 'join' && !this.want) this.say({ t: 'twin', to: m.me }); else if (m.t === 'twin' && m.to === this.me) this.on.none('twin')
      return
    }
    if (m.talk > TALK) this.on.none('update')
    const f = m.from; this.seen.set(f, this.now()); this.gone.delete(f); if (m.t === 'zz') this.away.set(f, this.now()); else this.away.delete(f)
    if (m.t === 'bye') this.gone.add(f)
    if (m.t === 's') this.take(m.S)
    else if (m.t === 'b' || m.t === 'hi') this.compare(m)
    else if (m.t === 'join') this.let(f, m.names)
    else if (m.t === 'bye' && this.S && this.S.on === 'lobby' && this.chair() === this.id) this.remove(f)
    else if (m.t === 'no' && m.to === this.id && this.want) this.on.none(m.why === 'full' ? 'full' : 'none')
    else if (m.t === 'f' && this.S && this.S.g && f === this.owner() && typeof m.d === 'string' && m.d.length < 120000) this.on.film(m)
    else if (m.t === 'r' && int(m.k, 0, REACTIONS.length - 1) && this.S) { const p = this.S.phones.find(p => p.id === f); if (p) this.on.react(p.names[0] || '', m.k) }
    this.look()
  }
  take(x) {
    const S = clean(x); if (!S || S.code !== this.code) return
    const was = this.S, me = S.phones.find(p => p.id === this.id)
    if (was && newer(S, was) <= 0) { if (newer(S, was) < 0) this.tell(); return }
    this.S = S; this.dirty = false; for (const p of S.phones) if (!this.seen.has(p.id)) this.seen.set(p.id, this.now())
    if (this.want && me && JSON.stringify(me.names) === JSON.stringify(this.want)) this.want = null
    if (was && !me && !this.want && was.phones.some(p => p.id === this.id)) { this.on.none('out'); return }
    this.on.save(S); this.on.state(S, was)
  }
  compare(m) {
    if (!this.S) return
    const d = newer({ e: m.e, v: m.v, by: String(m.by || '') }, this.S)
    if (d > 0) this.ask(); else if (d < 0) this.tell()
  }
  /** Only one phone answers: the one that changed it last, or else the first one here. */
  tell() { const by = this.S.by; if (!(by === this.id || (this.chair() === this.id && !this.live(by)) || (this.chair() === this.id && !this.S.phones.some(p => p.id === by))) || this.now() - this.toldAt < 400) return; this.toldAt = this.now(); this.dirty = true; this.sentAt = -1e9; this.flush() }
  ask(force) { if (!force && this.now() - this.askedAt < ASK) return; this.askedAt = this.now(); this.say({ t: 'hi', e: this.S ? this.S.e : -1, v: this.S ? this.S.v : 0, by: this.S ? this.S.by : '' }) }
  let(id, names) {
    const S = this.S; if (!S || this.writer() !== this.id) return
    names = cleanNames(names); const p = S.phones.find(p => p.id === id), rest = S.phones.filter(p => p.id !== id).reduce((s, p) => s + p.names.length, 0)
    if (!names.length || rest + names.length > G.MAX_PLAYERS || (!p && S.phones.length >= 24)) return void this.say({ t: 'no', to: id, why: 'full' })
    if (p && JSON.stringify(p.names) === JSON.stringify(names)) { this.toldAt = -1e9; this.dirty = true; this.flush(); return }
    this.change(S => { if (p) p.names = names; else S.phones.push({ id, names }) }); this.on.state(S, S)
  }

  /** Several times a second. */
  tick() {
    if (this.closed) return
    const t = this.now(); if (t - this.last > 4000) this.fresh() // this phone slept: the others get time to show up again
    this.last = t
    if (this.up) {
      if (this.want) { if (!this.S && t - this.since > MISS) return this.on.none('none'); if (t - this.knockAt > 1800) this.knock() }
      else if (this.S && t - this.beatAt > this.beat()) { this.beatAt = t; this.say({ t: 'b', e: this.S.e, v: this.S.v, by: this.S.by }) }
      this.flush()
    } else if (this.want && !this.S && t - this.since > 2.2 * MISS) return this.on.none('line')
    this.look()
  }
  /** Tells the screen when somebody came, went or fell asleep. */
  look(force) { const m = this.S ? this.S.phones.map(p => +this.live(p.id)).join('') + this.chair() + this.up : String(this.up); if (force || m !== this.map) { this.map = m; this.on.people() } }
}
