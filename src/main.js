// Puts it together: screens, touches, the throw, and keeping the game safe on the phone.
import * as G from './game.js'
import { KINDS, ORDER, die, read, showing, randomTurn, rotate } from './dice.js'
import { Table, TRAY, STEP, ready } from './physics.js'
import { Scene, SHELF, looks } from './scene.js'
import * as S from './sound.js'
import { Room, REACTIONS, makeCode, readCode } from './room.js'
import { Camera, Film, pieceLength } from './reel.js'
import { Relay } from './net.js'
import qrcode from 'qrcode-generator'

const $ = id => document.getElementById(id), native = window.BitchesApp
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const many = (n, one, more = one + 's') => `${n} ${n === 1 ? one : more}`
const COLORS = ['#ff4f7b', '#ffc257', '#2fd0c0', '#8f7bff', '#ff8a3d', '#7fd353', '#4fb0ff', '#f2a0c4', '#d7c08a', '#c96bff', '#ff6b5b', '#9fe3d6']
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

// ---- what is remembered
const fresh = () => ({ v: 1, names: ['', ''], dice: { ...G.CLASSIC }, rounds: 1, mode: 'low', sound: true, buzz: true, shake: true, seenHow: false, game: null, lay: null, records: {}, phone: '', room: null })
let me = fresh()
function load() {
  let t = ''
  try { t = native && native.load ? native.load() : localStorage.getItem('bitches.v1') } catch { /* private window */ }
  try { const o = t && JSON.parse(t); if (o && o.v === 1) me = { ...fresh(), ...o } } catch { /* damaged: start over */ }
  me.dice = G.cleanDice(me.dice); me.names = (Array.isArray(me.names) ? me.names : ['', '']).slice(0, G.MAX_PLAYERS).map(n => String(n).slice(0, 24)); if (!me.names.length) me.names = ['']
  me.rounds = Math.max(1, Math.min(G.MAX_ROUNDS, me.rounds | 0)); if (me.mode !== 'high') me.mode = 'low'
  if (!/^[a-z0-9]{10}$/.test(me.phone)) me.phone = newId()
}
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), x => (x % 36).toString(36)).join('')
function save() { const t = JSON.stringify(me); try { native && native.save ? native.save(t) : localStorage.setItem('bitches.v1', t) } catch { /* full or private */ } }

let scene, table, g = null, mode = 'setup', phase = 'ready', scaleAll = 1, open = null
let room = null, film = null, camera = null, waiting = false, at = '', noted = 0, shownGame = -1 // several phones: see the end of this file
/** May this phone touch the dice right now? */
const mine = () => !room || room.mine()
const getLay = () => (room ? room.S.lay : me.lay)
/** Keeps a change to the game, and tells the other phones. */
function commit(lay) { if (lay !== undefined) { if (room) room.S.lay = lay; else me.lay = lay } if (room) room.change(); else save() }
const color = i => COLORS[i % COLORS.length]
const nameOf = (names, i) => names[i].trim() || `Player ${i + 1}`

// ---- drawing only while something moves
let running = false, last = 0, debt = 0, moves = [], slow = 0, frames = 0
function wake() { if (!running) { running = true; last = 0; requestAnimationFrame(loop) } }
function loop(now) {
  const gone = last ? (now - last) / 1000 : 1 / 60, dt = Math.min(0.05, gone)
  if (last) judgeSpeed(now - last)
  last = now
  if (advance(dt, Math.min(1, gone))) requestAnimationFrame(loop); else { running = false; labels() }
}
/** One picture further; true while there is more to come. A film keeps up with the clock (`gone`) on a slow phone too, so nobody waits for it. */
function advance(dt, gone = dt) {
  let busy = false
  if (table.rolling) {
    debt = Math.min(debt + dt, STEP * 7)
    while (debt >= STEP && table.rolling) {
      for (const o of scene.dice.values()) if (table.dice.has(o.id)) { o.a = o.b || table.pose(o.id) }
      if (table.hand) hand(STEP)
      table.step(); debt -= STEP
      if (camera) camera.step(table)
      for (const o of scene.dice.values()) if (table.dice.has(o.id)) o.b = table.pose(o.id)
    }
    const k = Math.min(1, debt / STEP)
    for (const o of scene.dice.values()) if (table.dice.has(o.id) && o.b) { const { a, b } = o; for (let i = 0; i < 3; i++) o.p[i] = a.p[i] + (b.p[i] - a.p[i]) * k; o.q = nlerp(a.q, b.q, k); if (!table.rolling) { o.p = b.p.slice(); o.q = b.q.slice() } }
    busy = true
  }
  if (film) {
    film.play(gone, (id, p, q) => { const o = scene.dice.get(id); if (!o) return; if (moves.length) moves = moves.filter(m => m.o !== o); o.p = p; o.q = q; o.scale = 1 }, (what, s, size, x) => { S.hit(what, s * 0.8, size, x) })
    if (film.done || film.idle > (waiting ? 2.5 : 9)) { const broken = !film.done; film = null; mirror(broken) }
    busy = true
  }
  moves = moves.filter(m => {
    m.t += dt; const t = Math.max(0, Math.min(1, m.t / m.dur)), e = t * t * (3 - 2 * t), o = m.o
    for (let i = 0; i < 3; i++) o.p[i] = m.p0[i] + (m.p1[i] - m.p0[i]) * e
    o.p[1] += Math.sin(Math.PI * e) * m.arc; o.q = nlerp(m.q0, m.q1, e); o.scale = m.s0 + (m.s1 - m.s0) * e
    if (t < 1) return true
    o.p = m.p1.slice(); o.q = m.q1.slice(); if (m.done) m.done(); return false
  })
  if (moves.length) busy = true
  if (scene.tick(dt)) busy = true
  scene.draw()
  return busy
}
const nlerp = (a, b, t) => { const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1, q = a.map((x, i) => x + (s * b[i] - x) * t), l = Math.hypot(...q); return q.map(x => x / l) }
function fly(o, p1, q1, s1, dur = 0.36, arc = 1.6, done, wait = 0) {
  moves = moves.filter(m => m.o !== o)
  if (calm) { dur = 0.01; arc = 0; wait = 0 }
  moves.push({ o, p0: o.p.slice(), q0: o.q.slice(), s0: o.scale, p1, q1, s1, dur, arc, t: -wait, done }); wake()
}

// Pictures that come too slowly: a little less sharp, so the dice keep moving smoothly
let sharp = 0
const SHARP = [2, 1.6, 1.3, 1]
function judgeSpeed(ms) {
  if (!table.rolling || ms > 200) return
  slow += ms; if (++frames < 45) return
  const mean = slow / frames; slow = frames = 0
  if (mean > 24 && sharp < SHARP.length - 1) { sharp++; resize() }
}
function resize() {
  const w = innerWidth, h = innerHeight; if (!w || !h) return
  scene.size(w, h, Math.min(devicePixelRatio || 1, SHARP[sharp])); frame(); wake()
}
/** Tells the camera which part of the screen is free. */
function frame() {
  const w = innerWidth, h = innerHeight, cs = getComputedStyle(document.documentElement), probe = $('hud'), pad = { t: 0, b: 0, l: 0, r: 0 }
  if (mode === 'setup') { const r = document.querySelector('#setup .scroll').getBoundingClientRect(); if (r.width < w * 0.9) { pad.r = w - r.left; pad.t = pad.b = 12 } else { pad.b = h - r.top; pad.t = 20 } }
  else { const a = probe.getBoundingClientRect(), b = $('bar').getBoundingClientRect(); if (a.width < w * 0.9) { pad.l = a.right * 0.92; pad.r = w - b.left; pad.t = pad.b = 12 } else { pad.t = a.bottom - 22; pad.b = h - b.top - 24 } }
  scene.pad = pad; scene.frame = mode === 'setup' && !pad.r ? 'near' : 'all'; scene.fit(); labels()
}
const look = (pitch, turn = 0) => { scene.goal = { pitch, turn }; if (calm) scene.view = { ...scene.goal }; scene.fit(); wake() }
const FLATLY = 1.28, ANGLE = 0.98

// ---- dice on the table
const sizeFor = n => Math.min(1, Math.sqrt(19 / Math.max(1, n)))
/** Lays dice out loosely over the tray, ready to be picked up. */
function spread(list) {
  const n = list.length, cols = Math.max(1, Math.round(Math.sqrt(n * TRAY.w / TRAY.d))), rows = Math.ceil(n / cols), cw = Math.min(2, (TRAY.w - 0.8) / cols), ch = Math.min(2, (TRAY.d - 0.8) / rows)
  return list.map((d, i) => {
    const r = Math.floor(i / cols), k = Math.min(cols, n - r * cols), x = (i % cols - (k - 1) / 2) * cw, z = (r - (rows - 1) / 2) * ch
    const v = 1 + Math.floor(Math.random() * KINDS[d.kind].sides), q = turned(showing(d.kind, v), (Math.random() - 0.5) * 1.2)
    return { d, p: [x, KINDS[d.kind].inr * d.size, z], q }
  })
}
const turned = (q, a) => { const s = Math.sin(a / 2), c = Math.cos(a / 2); return [c * q[0] + s * q[2], c * q[1] + s * q[3], c * q[2] - s * q[0], c * q[3] - s * q[1]] }
const wide = kind => 2 * Math.max(...die(kind).core.map(v => { const p = rotate(showing(kind, 1), v); return Math.max(Math.abs(p[0]), Math.abs(p[2])) })) + 2 * KINDS[kind].round

function shelfSpot(id, value, i) {
  const o = scene.dice.get(id), n = G.count(g.dice), s = scene.slot(i, n), k = Math.min(1 / 1, s.cell * 0.84 / (wide(o.kind) * o.size))
  return { p: [s.x, SHELF.y + KINDS[o.kind].inr * o.size * k, s.z], q: showing(o.kind, value), s: k }
}
/** Brings every kept die to its place on the shelf. */
function shelve(jump) {
  G.kept(g).forEach((d, i) => {
    const o = scene.dice.get(d.id), t = shelfSpot(d.id, d.value, i), locked = i < g.turn.locked.length
    o.dimTo = 0; o.glowTo = G.isTop(d) ? (locked ? 0.35 : 0.8) : 0
    if (jump) { o.p = t.p; o.q = t.q; o.scale = t.s; o.glow = o.glowTo } else if (o.shelf !== i) fly(o, t.p, t.q, t.s, 0.34, 1.8)
    o.shelf = i
  })
}

function tableFor(jump) { // the start of a turn, or a saved game opened again
  table.clear(); table.rolling = false; table.hand = null
  const all = G.pile(g.dice), k = (scaleAll = sizeFor(all.length)), here = new Set(all.map(d => d.id))
  for (const id of [...scene.dice.keys()]) if (!here.has(id)) scene.removeDie(id)
  all.forEach(d => { d.size *= k; const o = scene.dice.get(d.id); if (!o) scene.addDie(d, [0, -5, 0], [0, 0, 0, 1]); else { o.size = d.size; o.tint = d.tint } })
  scene.shelf(all.length)
  const live = g.turn && g.turn.live, lay = getLay() || {}
  const loose = G.left(g).map(d => d.id), on = live ? live.map(d => d.id) : loose
  spread(all.filter(d => on.includes(d.id))).forEach(({ d, p, q }, i) => {
    const o = scene.dice.get(d.id); o.glowTo = o.dimTo = 0; o.shelf = undefined
    if (live) { const l = live.find(x => x.id === d.id), s = lay[d.id]; if (s && s.q && read(d.kind, s.q).value === l.value) { p = s.p; q = s.q } else q = showing(d.kind, l.value); o.glowTo = G.isTop(l) ? 1 : 0 }
    o.rest = { p, q }
    if (jump) { o.p = p.slice(); o.q = q.slice(); o.scale = 1; o.glow = o.glowTo } else fly(o, p, q, 1, 0.5, 2.4, null, i * 0.012)
  })
  shelve(jump)
  if (!live) for (const id of loose) { const o = scene.dice.get(id); table.add(id, o.kind, o.size, o.rest.p, o.rest.q) }
}

// ---- the throw
let grip = null // { by: 'button' | 'finger' | 'shake', t, at, shake }
function pickUp(by) {
  if (mode !== 'play' || open || phase === 'hand' || phase === 'rolling' || !mine()) return false
  if (!G.canRoll(g)) { if (!G.canFinish(g)) nudge(); return false }
  S.wake()
  const ids = G.scoop(g)
  moves.forEach(m => { m.o.p = m.p1.slice(); m.o.q = m.q1.slice(); m.o.scale = m.s1 }); moves = []
  table.clear(); shelve()
  for (const id of ids) { const o = scene.dice.get(id); o.glowTo = o.dimTo = 0; o.scale = 1; o.a = o.b = null; o.shelf = undefined; table.add(id, o.kind, o.size, o.rest ? o.rest.p : o.p, o.q) }
  commit(null); if (room) room.flush(true); shoot()
  table.scoop(); debt = 0; phase = 'hand'; grip = { by, t: 0, at: null, shake: by === 'finger' ? 0.15 : 0.6, mixed: false, go: false, v: null }
  look(ANGLE); show(); wake()
  return true
}
/** Runs with the physics while the dice are in the hand. */
function hand(dt) {
  grip.t += dt
  if (grip.at) { const p = scene.under(grip.at[0], grip.at[1], 5.5); table.moveHand([p[0], 5.8, p[2]], grip.shake) } else table.moveHand(null, grip.shake)
  if (!grip.mixed && grip.t > 0.2) { grip.mixed = true; table.mix() }
  if (grip.by === 'finger') grip.shake = Math.max(0.15, grip.shake - dt * 1.5)
  if (grip.go && grip.t > 0.42) { table.release(grip.v); phase = 'rolling'; grip = null; S.buzz(0.7, 16); show() }
}
function letGo(v) { if (phase === 'hand' && grip) { grip.go = true; grip.v = v || null } }

function settled(values) {
  phase = 'choose'; if (camera) { camera.end(table); camera = null }
  G.land(g, values); const lay = {}
  for (const d of g.turn.live) { const o = scene.dice.get(d.id), b = table.pose(d.id); o.rest = { p: b.p, q: b.q }; o.glowTo = G.isTop(d) ? 1 : 0; lay[d.id] = { p: b.p.map(x => +x.toFixed(3)), q: b.q.map(x => +x.toFixed(5)) } }
  const tops = g.turn.live.filter(G.isTop)
  if (g.turn.live.length === 1) { if (room) room.S.lay = lay; else me.lay = lay; keep(g.turn.live[0].id, true) } // the last one has to stay whatever it shows
  cheer(tops); look(FLATLY); commit(lay); if (room) room.flush(true); show()
}
function cheer(tops) {
  if (tops.length) { pop(tops.length === 1 ? 'Bitch!' : `${tops.length} bitches!`); S.chime(tops.length); S.buzz(0.8, 30); if (!calm) tops.forEach(d => scene.burst(scene.dice.get(d.id).rest.p, 12)) }
}
function keep(id, on) {
  if (phase !== 'choose' || !mine() || !G.toggle(g, id, on)) return
  S.wake(); moved(id)
  shelve(); commit(); show(); wake()
}
/** A die on its way to the shelf, or back to where it lay. */
function moved(id) {
  const d = g.turn.live.find(x => x.id === id), o = scene.dice.get(id)
  if (d.keep) { S.put(); S.buzz(0.35, 8) } else { S.hit('felt', 0.4, 0.5, 0); o.shelf = undefined; o.glowTo = G.isTop(d) ? 1 : 0; fly(o, o.rest.p.slice(), o.rest.q.slice(), 1, 0.34, 1.8) }
}
function nudge() { const b = $('hint'); b.animate && b.animate([{ transform: 'none' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'none' }], { duration: 220 }); S.buzz(0.5, 14) }
function pop(t) { const p = $('pop'); p.textContent = t; p.classList.remove('go'); void p.offsetWidth; p.classList.add('go') }

// ---- touching the table
function touches() {
  const c = $('c'); let at = null
  c.addEventListener('pointerdown', e => { if (at) return; S.wake(); at = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, trail: [], far: 0 }; try { c.setPointerCapture(e.pointerId) } catch { /* gone */ } })
  c.addEventListener('pointermove', e => {
    if (!at || e.pointerId !== at.id) return
    const step = Math.hypot(e.clientX - at.x, e.clientY - at.y); at.x = e.clientX; at.y = e.clientY; at.far = Math.max(at.far, Math.hypot(at.x - at.x0, at.y - at.y0))
    at.trail.push([performance.now(), at.x, at.y]); if (at.trail.length > 12) at.trail.shift()
    if (!at.held && !at.no && mode === 'play' && !open && at.far > (phase === 'ready' ? 16 : 46)) { at.held = pickUp('finger'); at.no = !at.held }
    if (at.held && grip && !grip.go) { grip.at = [at.x, at.y - 40]; grip.shake = Math.min(1, grip.shake + step / 260) }
  })
  const up = e => {
    if (!at || e.pointerId !== at.id) return
    const a = at; at = null
    if (a.held) {
      const now = performance.now(), t = a.trail.filter(p => now - p[0] < 110); let v = null
      if (t.length > 1 && t.at(-1)[0] > t[0][0]) { const p = scene.under(t[0][1], t[0][2]), q = scene.under(t.at(-1)[1], t.at(-1)[2]), dt = (t.at(-1)[0] - t[0][0]) / 1000, w = [(q[0] - p[0]) / dt, (q[2] - p[2]) / dt]; if (Math.hypot(...w) > 9) v = w }
      return letGo(v)
    }
    if (a.far < 14 && e.type === 'pointerup') tap(a.x0, a.y0)
  }
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up)

  const b = $('roll'); let down = false
  b.addEventListener('pointerdown', e => { if (b.disabled || !G.canRoll(g)) return; if (pickUp('button')) { down = true; b.classList.add('down'); try { b.setPointerCapture(e.pointerId) } catch { /* gone */ } } })
  const off = () => { if (down) { down = false; b.classList.remove('down'); letGo() } }
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, off)
  b.addEventListener('click', e => { if (!mine()) return void takeOver(); if (phase === 'choose' && G.canFinish(g)) return done(); if (e.detail === 0 && phase !== 'hand' && phase !== 'rolling' && pickUp('button')) letGo() }) // detail 0: keyboard or a screen reader
}
/** The die nearest to a finger, so small dice are easy to hit. */
function tap(x, y) {
  if (mode !== 'play' || open || !mine()) return
  if (phase === 'ready') { if (y < scene.screen([0, 0, -TRAY.d / 2]).y) return; if (pickUp('tap')) letGo(); return }
  if (phase !== 'choose') return
  let best = null, near = 46
  for (const d of g.turn.live) { const s = scene.screen(scene.dice.get(d.id).p), k = Math.hypot(s.x - x, s.y - y); if (k < near) { near = k; best = d.id } }
  if (best) keep(best)
}

/** Shaking the phone rattles the dice; holding it still again throws them. */
function shaking() {
  let base = null, hot = [], quiet = 0
  addEventListener('devicemotion', e => {
    const a = e.accelerationIncludingGravity; if (!a || a.x === null || !me.shake || mode !== 'play' || open || !mine()) return
    const v = [a.x, a.y, a.z], now = performance.now(); if (!base) base = v
    base = base.map((x, i) => x + (v[i] - x) * 0.06); const m = Math.hypot(...v.map((x, i) => x - base[i]))
    if (phase === 'hand' && grip && grip.by === 'shake') { grip.shake = Math.min(1, Math.max(0.15, grip.shake * 0.9 + m / 22 * 0.1)); if (m > 5) quiet = now; else if (now - quiet > 260) letGo(); return }
    if (phase !== 'ready' && phase !== 'choose') return
    if (m > 13) { hot.push(now); hot = hot.filter(t => now - t < 700); if (hot.length > 3 && hot.at(-1) - hot[0] > 120) { hot = []; quiet = now; if (G.canRoll(g)) pickUp('shake') } }
  })
}

// ---- the words around the table
const unit = n => (me.mode === 'high' ? 'on the dice' : n === 1 ? 'point' : 'points')
function show() {
  $('setup').hidden = mode !== 'setup'; $('hud').hidden = $('bar').hidden = mode !== 'play'
  if (mode !== 'play' || !g || !g.turn) return
  const i = G.current(g), all = G.kept(g), now = me.mode === 'high' ? G.pips(all) : G.points(all), left = G.left(g).length, live = g.turn.live, beat = G.toBeat(g)
  document.documentElement.style.setProperty('--c', color(i)); $('name').textContent = nameOf(g.names, i)
  const parts = []
  if (g.rows[g.r].off) parts.push('Roll-off'); else if (g.rounds > 1) parts.push(`Round ${g.r + 1} of ${g.rounds}`)
  if (beat) { const n = nameOf(g.names, beat.i); parts.push(me.mode === 'high' ? `Over ${G.most(g.dice) - beat.points} beats ${n}` : beat.points < 1 ? `${n} can’t be beaten` : `Under ${beat.points} beats ${n}`) }
  if (room && !room.up) parts.unshift('No connection, trying again')
  $('sub').textContent = parts.join(' · '); $('sum').textContent = now; $('unit').textContent = unit(now)
  const roll = $('roll'), tops = (live || []).filter(d => !d.keep && G.isTop(d)), hint = $('hint')
  roll.disabled = false; roll.hidden = false; $('tops').hidden = true; $('react').hidden = true
  if (!mine()) { watchBar(i); if (!running || phase !== 'choose') labels(); return }
  if (phase === 'hand') { roll.textContent = 'Let go to throw'; hint.textContent = '' }
  else if (phase === 'rolling') { roll.textContent = 'Rolling'; roll.disabled = true; hint.textContent = '' }
  else if (!live) { roll.textContent = left === 1 ? 'Roll the last die' : `Roll all ${left}`; hint.textContent = me.shake && 'ontouchstart' in window ? 'Hold the button to rattle, flick the dice, or shake the phone.' : 'Hold the button to rattle, or flick the dice.'; if (g.turn.rolls) roll.textContent = left === 1 ? 'Roll the last die' : `Roll the other ${left}` }
  else if (left === 0) { roll.textContent = `Done with ${now}`; hint.textContent = 'All dice are kept.' }
  else if (!G.fresh(g).length) { roll.textContent = 'Roll'; roll.disabled = true; hint.textContent = 'Tap the dice you want to keep, at least one.' }
  else { roll.textContent = left === 1 ? 'Roll the last die' : `Roll the other ${left}`; hint.textContent = 'Keep more, or roll. Tap a die on the shelf to put it back.' }
  if (phase === 'choose' && tops.length) { $('tops').hidden = false; $('tops').textContent = tops.length === 1 ? 'Keep the bitch' : tops.length === 2 ? 'Keep both bitches' : `Keep all ${tops.length} bitches` }
  if (!running || phase !== 'choose') labels() // dice in the air have no buttons
}
/** The dice as buttons for screen readers and keyboards, each over its die. */
function labels() {
  const box = $('names'), list = mode === 'play' && phase === 'choose' && !film && g && g.turn && g.turn.live ? g.turn.live.filter(d => scene.dice.has(d.id)) : []
  while (box.children.length > list.length) box.lastChild.remove()
  while (box.children.length < list.length) { const b = document.createElement('button'); b.addEventListener('click', () => keep(b.dataset.id)); box.append(b) }
  list.forEach((d, i) => { const b = box.children[i], s = scene.screen(scene.dice.get(d.id).p); b.dataset.id = d.id; b.setAttribute('aria-label', `${KINDS[d.kind].name}${d.kind === 'bitch' ? '' : ' die'} showing ${d.value}${G.isTop(d) ? ', a bitch' : ''}`); b.setAttribute('aria-pressed', d.keep); b.setAttribute('aria-disabled', !mine()); b.style.left = s.x + 'px'; b.style.top = s.y + 'px' })
}

// ---- cards over the table; what is under one can't be reached, by a screen reader either
function veil(on) { $('veil').hidden = !on; for (const x of ['setup', 'hud', 'bar', 'names']) $(x).inert = on }
function card(html, name, close, again) { $('card').classList.toggle('still', !!again); $('card').innerHTML = html; veil(true); $('card').scrollTop = 0; open = { name, close }; const b = $('card').querySelector('.main'); if (b) b.focus({ preventScroll: true }) }
function shut() { veil(false); $('card').innerHTML = ''; open = null; if (mode === 'play') show() }
const board = (list, now) => {
  const turns = g.rows.filter(r => !r.off), offs = g.rows.filter(r => r.off), wideRows = turns.length > 1 && turns.length <= 4
  return `<table><thead><tr><th></th><th>Player</th>${wideRows ? turns.map((_, k) => `<th>R${k + 1}</th>`).join('') : ''}${offs.length ? '<th>Roll-off</th>' : ''}<th>${turns.length > 1 ? 'Total' : 'Score'}</th></tr></thead><tbody>${list.map(s => {
    const n = turns.filter(r => r.points[s.i] !== undefined).length
    return `<tr class="${s.place === 1 && n ? 'best' : ''} ${s.i === now ? 'now' : ''}"><td>${n ? s.place : ''}</td><td><i class="dot" style="--c:${color(s.i)}"></i> ${esc(nameOf(g.names, s.i))}</td>${wideRows ? turns.map(r => `<td>${r.points[s.i] === undefined ? '' : G.shown(g, r.points[s.i], me.mode)}</td>`).join('') : ''}${offs.length ? `<td>${offs.map(r => (r.points[s.i] === undefined ? '' : G.shown(g, r.points[s.i], me.mode))).filter(x => x !== '').join(', ')}</td>` : ''}<td>${n ? G.shown(g, s.total, me.mode, n) : '–'}</td></tr>` }).join('')}</tbody></table>`
}
/** While a round is on, players who have not had their turn yet stand last, without a place. */
function ranks() { const turns = g.rows.filter(r => !r.off), s = G.standings(g); if (g.over || g.rows[g.r].off) return s; const has = i => turns.at(-1).points[i] !== undefined || !turns.some(r => Object.keys(r.points).length && r === turns.at(-1)); return [...s.filter(x => has(x.i)), ...s.filter(x => !has(x.i))].map((x, k, l) => ({ ...x, place: k && l[k - 1].total === x.total && has(x.i) === has(l[k - 1].i) ? undefined : k + 1 })).map((x, k, l) => ({ ...x, place: x.place || l.slice(0, k).reverse().find(y => y.place).place })) }

const key = () => ORDER.map(k => g.dice[k]).join('.')
function done() {
  const r = G.finish(g), n = nameOf(g.names, r.who), k = key(), old = me.records[k], record = !old || r.points < old.points
  if (record) { me.records[k] = { points: r.points, name: n }; const ks = Object.keys(me.records); if (ks.length > 60) delete me.records[ks[0]] }
  phase = 'ready'; if (room) noteOf(r); commit(null)
  const line = `${many(r.tops, 'bitch', 'bitches')} in ${many(r.rolls, 'roll')}.${old && record ? ' A new record with these dice!' : ''}`
  if (r.over) return finale(line)
  const next = G.current(g), again = next === r.who
  if (r.points === 0) { pop('Perfect!'); scene.burst([0, 2, 0], 80) }
  result(r, line, again ? 'Next round' : !room || room.mine() ? `Pass to ${esc(nameOf(g.names, next))}` : `Watch ${esc(nameOf(g.names, next))}`)
}
function result(r, line, go) { card(`<h1>${esc(nameOf(g.names, r.who))}</h1><div class="big">${G.shown(g, r.points, me.mode)}</div><p>${unit(r.points)}</p><p class="say">${line}</p>${g.names.length > 1 ? board(ranks(), r.who) : ''}<button class="main" data-do="next">${go}</button>`, 'next', nextTurn) }
function nextTurn() { shut(); if (room) { at = ''; return mirror() } phase = 'ready'; look(ANGLE); tableFor(); show(); frame() }

function finale(line, quiet) {
  if (room) at = spot()
  const w = G.winners(g), tie = w.length > 1, solo = g.names.length === 1, best = me.records[key()], tot = G.shown(g, G.total(g, w[0]), me.mode, g.rows.filter(r => !r.off).length)
  if (!quiet) { S.fanfare(); S.buzz(1, 60) } if (!calm && !quiet) for (let i = 0; i < 4; i++) setTimeout(() => { scene.burst([(Math.random() - 0.5) * 7, 1.5, (Math.random() - 0.5) * 7], 55, ['#ffc257', '#ff4f7b', '#2fd0c0', '#fff1dc'], 11); wake() }, i * 260)
  const head = solo ? `${tot} ${unit(tot)}` : tie ? `${w.map(i => nameOf(g.names, i)).join(' and ')} tie` : `${nameOf(g.names, w[0])} wins`
  card(`<h1>${esc(head)}</h1>${solo ? '' : `<div class="big">${tot}</div><p>${unit(tot)}</p>`}<p class="say">${line}</p>${solo && best ? `<p>Best with these dice: ${G.shown(g, best.points, me.mode)} by ${esc(best.name)}</p>` : board(G.standings(g), -1)}
    ${room && room.chair() !== me.phone ? `<p class="say">${esc(phoneName(room.chair()))} can start the next game.</p><button class="second" data-do="quit">Leave the room</button>` : `${tie ? '<button class="main" data-do="off">Roll it off</button><button class="second" data-do="again">Play again</button>' : '<button class="main" data-do="again">Play again</button>'}<button class="second" data-do="${room ? 'lobby' : 'setup'}">Change players or dice</button>`}`, 'over', () => { if (!room) leave() }, quiet); open.line = line
}

const how = `<h1>How to play</h1><ol><li>Roll all the dice.</li><li>Keep at least one, or as many as you like. What you keep stays kept once you roll again.</li><li>Roll the rest and keep going until no dice are left.</li><li>A die on its highest number is a <b>bitch</b> and costs nothing. Any other costs what it is short of that: a 4 on a six-sided die is 2 points.</li><li>Pass the phone. The fewest points win.</li></ol><p>The crown is the 6 of the Bitches die. On a 4-sided die the number at the top corner counts.</p><p>Roll by tapping, by holding the button to rattle, by dragging and flicking the dice, or by shaking the phone.</p><p>Made for fun, and not by the makers of the boxed game (Glue Bunny Games).</p>`
function help(back) { me.seenHow = true; save(); card(`${how}<button class="main" data-do="${back}">Got it</button>`, 'how', back === 'menu' ? menu : shut) }
const sw = (k, t, small) => `<button class="switch" role="switch" aria-checked="${me[k]}" data-sw="${k}"><span>${t}${small ? `<small>${small}</small>` : ''}</span><i></i></button>`
function menu() {
  card(`<h1>Menu</h1>${g && g.names.length > 1 && g.rows.some(r => Object.keys(r.points).length) ? board(ranks(), G.current(g)) : ''}
    <div class="seg" role="group" aria-label="How points are shown"><button data-mode="low" aria-pressed="${me.mode === 'low'}">Points missed, fewest win</button><button data-mode="high" aria-pressed="${me.mode === 'high'}">Dice added up, most win</button></div>
    ${sw('sound', 'Sound')}${sw('buzz', 'Vibration')}${sw('shake', 'Shake the phone to roll')}
    <button class="switch" data-do="how"><span>How to play</span></button>${room ? `<button class="switch" data-do="invite"><span>Room ${room.S.code}<small>Show the code, so others can watch and join the next game</small></span></button><button class="switch" data-do="quit"><span>Leave the room</span></button>` : '<button class="switch" data-do="leave"><span>Change players or dice<small>This game is kept, you can go on with it</small></span></button>'}<button class="main" data-do="shut">Back to the game</button>`, 'menu', shut)
}
function cards() {
  $('card').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; S.wake()
    if (b.dataset.sw) { const k = b.dataset.sw; me[k] = !me[k]; b.setAttribute('aria-checked', me[k]); apply(); save(); if (k === 'buzz') S.buzz(0.7, 25); if (k === 'sound') S.put(); return }
    if (b.dataset.mode) { me.mode = b.dataset.mode; save(); const y = $('card').scrollTop; menu(); $('card').scrollTop = y; return }
    ({ next: nextTurn, shut, menu, how: () => help('menu'), leave, setup: leave, again: () => { if (room) { shut(); room.again(); mirror() } else { shut(); play(g.names, g.dice, g.rounds) } }, off: () => { G.rollOff(g); if (room) room.S.stand = null; commit(null); nextTurn() }, ...roomDoes })[b.dataset.do]?.()
  })
  $('veil').addEventListener('click', e => { if (e.target === $('veil') && open && ['menu', 'how', 'invite', 'join'].includes(open.name)) open.close() })
  $('menuBtn').addEventListener('click', () => { if (!mine() || (phase !== 'hand' && phase !== 'rolling')) menu() })
}
const apply = () => { S.on.sound = me.sound; S.on.buzz = me.buzz }

function play(names, dice, rounds) { g = me.game = G.newGame(names.map((n, i) => nameOf(names, i)), dice, rounds); me.lay = null; save(); toTable(false) }
function toTable(jump) {
  mode = 'play'; open = null; veil(false); phase = g.turn.live ? 'choose' : 'ready'; show(); frame(); look(phase === 'choose' ? FLATLY : ANGLE)
  tableFor(jump); show(); frame()
}
function leave() { if (g && g.over) { g = me.game = null; me.lay = null } save(); shut(); setup() }

// ---- setting up: the dice you add fall onto the table behind
function setup() {
  mode = 'setup'; phase = 'ready'; table.clear(); table.hand = null; moves = []; scene.clear(); scene.shelf(0)
  show(); players(); presets(); kinds(); foot(); frame(); scene.view = { pitch: 0.72, turn: 0 }; look(0.72); pour(true)
}
const icons = {}
function icon(kind) {
  const [b, s, k] = looks(kind, 0), P = { d6: '4,4 28,4 28,28 4,28', bitch: '4,4 28,4 28,28 4,28', d8: '16,1 30,16 16,31 2,16', d10: '16,1 30,13 27,20 16,31 5,20 2,13', d12: '16,1 30,11 25,29 7,29 2,11', d4: '16,3 31,28 1,28', d20: '16,1 29,8.5 29,23.5 16,31 3,23.5 3,8.5' }[kind]
  return (icons[kind] ||= `<svg viewBox="0 0 32 32" aria-hidden="true"><polygon points="${P}" fill="${b}" stroke="${s}" stroke-width="2.5" stroke-linejoin="round"/>${kind === 'bitch' ? `<path d="M9 21 7.5 11l5 4.5L16 9l3.500 6.500 5-4.500L23 21z" fill="${k}"/>` : `<text x="16" y="${kind === 'd4' ? 24.5 : 21}" text-anchor="middle" font-family="Shrikhand" font-size="${KINDS[kind].sides > 9 ? 12 : 14}" fill="${k}">${KINDS[kind].sides}</text>`}</svg>`)
}
function players() {
  const ul = $('players'); ul.innerHTML = me.names.map((n, i) => `<li><i class="dot" style="--c:${color(i)}"></i><input value="${esc(n)}" placeholder="Player ${i + 1}" aria-label="Name of player ${i + 1}" maxlength="24" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="next" data-i="${i}">${me.names.length > 1 ? `<button class="x" data-x="${i}" aria-label="Remove ${esc(nameOf(me.names, i))}">×</button>` : ''}</li>`).join('')
  $('addPlayer').hidden = me.names.length >= G.MAX_PLAYERS; $('mixPlayers').hidden = me.names.length < 3; foot()
}
function presets() { $('presets').innerHTML = G.PRESETS.map(([n, d], i) => `<button data-p="${i}" aria-pressed="${ORDER.every(k => d[k] === me.dice[k])}">${n}</button>`).join('') }
function kinds() {
  const n = G.count(me.dice), ul = $('kinds')
  if (!ul.children.length) ul.innerHTML = ORDER.map(k => `<li data-k="${k}">${icon(k)}<span>${KINDS[k].name}</span><div class="step"><button data-d="-1" aria-label="One ${KINDS[k].name} less">−</button><output></output><button data-d="1" aria-label="One ${KINDS[k].name} more">+</button></div></li>`).join('')
  for (const li of ul.children) { const c = me.dice[li.dataset.k], [a, b] = li.querySelectorAll('button'); li.classList.toggle('none', !c); li.querySelector('output').textContent = c; a.disabled = !c || n <= 1; b.disabled = n >= G.MAX_DICE }
  $('diceCount').textContent = many(n, 'die', 'dice') + (n >= G.MAX_DICE ? ', the most that fit' : '')
}
function foot() {
  $('several').hidden = !!room; $('toRoom').hidden = !room || !room.S; $('start').hidden = !!room; if (room && room.S) $('toRoom').textContent = `Back to room ${room.S.code}`
  $('setup').classList.toggle('guest', !!room && !!room.S && room.chair() !== me.phone)
  $('rounds').textContent = me.rounds; document.querySelector('[data-r="-1"]').disabled = me.rounds <= 1; document.querySelector('[data-r="1"]').disabled = me.rounds >= G.MAX_ROUNDS
  $('start').textContent = `Play with ${many(G.count(me.dice), 'die', 'dice')}`
  const r = $('resume'); r.hidden = !!room || !(me.game && !me.game.over); if (!r.hidden) r.querySelector('span').textContent = `${me.game.names[G.current(me.game)]} is up, ${many(G.count(me.game.dice), 'die', 'dice')}`
}
/** Makes the dice on the table match the numbers below: new ones fall in, spare ones go. */
function pour(first) {
  const want = G.pile(me.dice), k = sizeFor(want.length), ids = new Set(want.map(d => d.id)), was = scaleAll; scaleAll = k
  for (const id of [...scene.dice.keys()]) if (!ids.has(id)) { const o = scene.dice.get(id); if (!first) scene.burst(o.p, 8, [looks(o.kind, o.tint)[0]], 5); scene.removeDie(id); table.remove(id) }
  const at = i => first ? [((i % 5) - 2) * 1.7, 2 + Math.floor(i / 5) * 1.3, ((i * 2) % 5 - 2) * 1.5] : [(Math.random() - 0.5) * 6, 7 + i * 0.6, 1 + Math.random() * 3]
  let i = 0
  for (const d of want) {
    d.size *= k; const o = scene.dice.get(d.id)
    if (o && was === k) continue
    const p = o ? [o.p[0], o.p[1] + 0.02, o.p[2]] : at(i++), q = o ? o.q : randomTurn(); if (o) { table.remove(d.id); o.size = d.size; o.a = o.b = null } else scene.addDie(d, p, q)
    const b = table.add(d.id, d.kind, d.size, p, q); if (!o) { const s = () => (Math.random() - 0.5) * 24; b.body.setLinvel({ x: s() / 4, y: -8, z: s() / 4 }, true); b.body.setAngvel({ x: s(), y: s(), z: s() }, true) }
  }
  for (const d of table.dice.values()) d.still = 0
  table.rolling = true; table.since = 0; debt = 0; wake()
}
function setupTouches() {
  const change = (k, d) => { const n = me.dice[k] + d; if (n < 0 || (d > 0 && G.count(me.dice) >= G.MAX_DICE) || (d < 0 && G.count(me.dice) <= 1)) return false; me.dice[k] = n; kinds(); presets(); foot(); pour(); return true }
  let hold = 0
  const stop = () => { if (hold) { clearTimeout(hold); hold = 0; save() } }
  $('kinds').addEventListener('pointerdown', e => { const b = e.target.closest('button'); if (!b || b.disabled) return; S.wake(); const k = b.closest('li').dataset.k, d = +b.dataset.d; let wait = 420; const go = () => { if (!change(k, d)) return stop(); hold = setTimeout(go, wait); wait = 110 }; stop(); go() })
  for (const t of ['pointerup', 'pointercancel', 'blur']) addEventListener(t, stop)
  $('kinds').addEventListener('click', e => { const b = e.target.closest('button'); if (b && e.detail === 0) { change(b.closest('li').dataset.k, +b.dataset.d); save() } })
  $('kinds').addEventListener('contextmenu', e => e.preventDefault())
  $('presets').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.wake(); me.dice = { ...G.PRESETS[b.dataset.p][1] }; presets(); kinds(); foot(); pour(); save() })
  $('players').addEventListener('input', e => { me.names[e.target.dataset.i] = e.target.value; const x = e.target.parentNode.querySelector('.x'); if (x) x.setAttribute('aria-label', 'Remove ' + nameOf(me.names, +e.target.dataset.i)); save() })
  $('players').addEventListener('keydown', e => { if (e.key !== 'Enter') return; const all = [...$('players').querySelectorAll('input')], n = all[all.indexOf(e.target) + 1]; if (n) n.focus(); else e.target.blur() })
  $('players').addEventListener('click', e => { const b = e.target.closest('.x'); if (!b) return; me.names.splice(+b.dataset.x, 1); players(); save() })
  $('addPlayer').addEventListener('click', () => { if (me.names.length >= G.MAX_PLAYERS) return; me.names.push(''); players(); save(); $('players').lastChild.querySelector('input').focus() })
  $('mixPlayers').addEventListener('click', () => { const n = me.names.map((_, i) => nameOf(me.names, i)); for (let i = n.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [n[i], n[j]] = [n[j], n[i]] } me.names = n; players(); save() })
  document.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => { me.rounds = Math.max(1, Math.min(G.MAX_ROUNDS, me.rounds + +b.dataset.r)); foot(); save() }))
  $('several').addEventListener('click', () => { S.wake(); joinCard() }); $('toRoom').addEventListener('click', () => { S.wake(); settle(); lobby() })
  $('howBtn').addEventListener('click', () => help('shut'))
  $('start').addEventListener('click', () => { S.wake(); document.activeElement && document.activeElement.blur(); play(me.names, me.dice, me.rounds); if (!me.seenHow) help('shut') })
  $('resume').addEventListener('click', () => { S.wake(); g = me.game; toTable(false) })
  $('tops').addEventListener('click', () => { for (const d of g.turn.live) if (!d.keep && G.isTop(d)) keep(d.id, true) })
}

// ---- several phones: everybody has the whole game; the player whose turn it is rolls on their own phone, the others watch
const web = !native, PAGE = 'https://lostak.github.io/bitches-dice/', APK = 'https://raw.githubusercontent.com/lostak/powder-report/main/bitches-dice/Bitches.apk'
const linkTo = code => (web && !/^(localhost|127\.)/.test(location.hostname) ? location.origin + location.pathname : PAGE) + '#' + code
const phoneName = id => { const p = room.S.phones.find(p => p.id === id); return (p && p.names.find(n => n)) || 'Another phone' }
/** Which turn of which game this is. The picture is behind when it shows another one. */
const spot = () => [room.S.gid, g.r, g.p, g.over].join('.')
const myNames = () => { const l = me.names.map(n => n.trim()).filter(Boolean); return l.length ? l : ['Player'] }

function enter(how) { // how: { host } | { code } | { saved }
  const relay = new Relay(relayUrl()); film = null; waiting = false; at = ''; noted = 0; shownGame = -1; editing = false
  room = new Room({ id: me.phone, relay, on: { state: arrived, people, film: showFilm, react: reacted, none: noRoom, save: S => { me.room = { S, t: Date.now() }; save() } } })
  room.timer = setInterval(() => room && room.tick(), 150)
  if (how.host) room.host(makeCode(), myNames(), me.dice, me.rounds); else if (how.code) room.join(how.code, myNames()); else if (!room.resume(how.saved)) { out(); return false }
  if (web && navigator.wakeLock) navigator.wakeLock.request('screen').catch(() => {})
  try { if (web && window.DeviceMotionEvent && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {}) } catch { /* only iPhones ask */ }
  return true
}
const relayUrl = () => { try { return localStorage.getItem('bitches.relay') || undefined } catch { return undefined } } // tests bring a relay of their own
function out() { if (!room) return; clearInterval(room.timer); room.leave(); room = null; film = camera = null; waiting = false; me.room = null; g = null; save() }
function quit() { out(); shut(); setup() }
function noRoom(why) {
  if (why === 'update') { if (!noRoom.said) { noRoom.said = true; pop('Update needed') } return }
  const code = room.code; out(); if (why === 'twin') { me.phone = newId(); save(); if (enter({ code })) joining(code); return }
  if (mode === 'play') setup(); else foot()
  joinCard({ none: `No room ${code} right now. Check the code, and that the phone it is from still has the game open.`, line: 'No connection. Check the internet on this phone and try again.', full: `Room ${code} is full: ${G.MAX_PLAYERS} players is the most.`, out: `You were taken out of room ${code}.` }[why], why === 'out' ? '' : code)
}
/** Back from the setup to the room: the names of this phone, and from the first phone also the dice, go to everybody. */
function settle() {
  editing = false; if (!room || !room.S || room.S.on !== 'lobby') return
  me.names = myNames(); save(); room.rename(me.names)
  const S = room.S; if (room.chair() === me.phone && (S.rounds !== me.rounds || ORDER.some(k => S.dice[k] !== me.dice[k]))) room.settle(me.dice, me.rounds)
}
let editing = false
function edit() { if (room.chair() === me.phone) { me.dice = { ...room.S.dice }; me.rounds = room.S.rounds } editing = true; shut(); players(); kinds(); presets(); foot(); pour() }

// the table on this phone follows the game
function arrived() {
  if (room.S.on === 'play') editing = false
  if (room.S.on === 'lobby') { film = null; waiting = false; if (mode === 'play') { g = null; veil(false); open = null; setup() } if (editing) foot(); else lobby(); return }
  mirror()
}
function mirror(broken) {
  if (!room || !room.S || !room.S.g || room.S.on !== 'play') return
  const next = room.S.g, busy = phase === 'hand' || (phase === 'rolling' && table.rolling)
  if (busy && mode === 'play') { if (next === g) return; table.rolling = false; table.hand = null; table.clear(); grip = null; camera = null; phase = 'ready'; at = '' } // somebody took this turn over
  const was = g, note = room.S.note, now = [room.S.gid, next.r, next.p, next.over].join('.'), newGame = mode !== 'play' || at.split('.')[0] !== String(room.S.gid)
  if (film && at) { waiting = true; return } // first the dice come to rest here too
  waiting = false
  if (at !== now) {
    const told = !newGame && note && note.k > noted; if (at && !newGame && !next.over && open && open.name === 'next' && !told) { g = next; return } // my own result is still on the screen
    g = next; noted = note ? note.k : 0
    const line = note ? `${many(note.tops, 'bitch', 'bitches')} in ${many(note.rolls, 'roll')}.` : '', over = () => finale(note ? `${esc(nameOf(g.names, note.who))}: ${line}` : '', newGame)
    if (newGame || !at) { const fresh = newGame && shownGame !== room.S.gid; shownGame = room.S.gid; at = now; toTable(false); if (g.over) over(); else if (fresh && mine() && !g.turn.rolls) yourTurn(); if (!me.seenHow && !open) help('shut'); return }
    at = now; if (g.over) return over()
    if (open && !['menu', 'how', 'invite'].includes(open.name)) shut()
    phase = g.turn.live ? 'choose' : 'ready'; look(phase === 'choose' ? FLATLY : ANGLE); tableFor(); show(); frame()
    if (told && mine()) { yourTurn(); if (!open) result(note, line, `${esc(nameOf(g.names, G.current(g)))}, your turn`) } else if (told) say(`${nameOf(g.names, note.who)}: ${G.shown(g, note.points, me.mode)} ${unit(note.points)}`)
    return
  }
  g = next; const T = g.turn; if (!T || was === g) return show()
  if (!T.live) { phase = 'ready'; look(ANGLE); if (broken) tableFor(); else { shelve(); for (const d of G.left(g)) { const o = scene.dice.get(d.id); o.glowTo = o.dimTo = 0; o.shelf = undefined } } } // picked up: the film follows
  else if (phase !== 'choose' || !was.turn || was.turn.rolls !== T.rolls || !was.turn.live) { // came to rest
    phase = 'choose'; const lay = getLay() || {}
    for (const d of T.live) {
      const o = scene.dice.get(d.id), l = lay[d.id], ok = l && read(d.kind, l.q).value === d.value
      o.rest = { p: ok ? l.p.slice() : [o.p[0], KINDS[d.kind].inr * o.size, o.p[2]], q: ok ? l.q.slice() : showing(d.kind, d.value) }; o.glowTo = G.isTop(d) ? 1 : 0; o.dimTo = 0; o.shelf = undefined
      if (!d.keep) fly(o, o.rest.p.slice(), o.rest.q.slice(), 1, 0.12, 0)
    }
    cheer(T.live.filter(G.isTop)); look(FLATLY); shelve()
  } else { const old = new Map(was.turn.live.map(d => [d.id, d.keep])); for (const d of T.live) if (old.get(d.id) !== d.keep) moved(d.id); shelve() }
  show(); wake()
}
function yourTurn() { S.buzz(1, 120); S.chime(3) }
function noteOf(r) { room.S.note = { k: (noted = (room.S.note ? room.S.note.k : 0) + 1), who: r.who, points: r.points, tops: r.tops, rolls: r.rolls } }

// this phone throws: film it for the others
function shoot() { camera = null; if (!room || room.S.phones.length < 2) return; const k = room.rollKey(g); camera = new Camera(G.pile(g.dice).map(d => d.id), pieceLength(room.S.phones.length), m => { if (room && room.S.g && room.rollKey(room.S.g) === k) room.film(m) }) }
function showFilm(m) {
  if (!g || room.S.on !== 'play' || mine() || m.k !== room.rollKey(room.S.g)) return
  if (open && open.name === 'next') { shut(); at = '' }
  if (at !== [room.S.gid, room.S.g.r, room.S.g.p, room.S.g.over].join('.')) { film = null; at = ''; mirror() }
  if (!film || film.key !== m.k) { if (m.end && m.i) return; film = new Film(G.pile(g.dice).map(d => d.id)); film.key = m.k; film.next = 0; phase = 'rolling'; look(ANGLE); show() }
  film.add(m); wake()
}

// what stands under the table on a phone that watches
let told = '', toldT = 0
function say(t) { told = t; clearTimeout(toldT); toldT = setTimeout(() => { told = ''; if (mode === 'play') show() }, 4500); show() }
function watchBar(i) {
  const n = nameOf(g.names, i), o = room.owner(), here = room.live(o), roll = $('roll')
  roll.hidden = true; $('react').hidden = false
  $('hint').textContent = !room.up ? 'The game goes on here as soon as the line is back.' : !here ? `${n}’s phone is out of reach.${room.canStand() ? '' : ` ${phoneName(room.chair())} can roll for ${n}.`}` : told || (phase === 'rolling' ? `${n} is rolling.` : phase === 'choose' ? `${n} is choosing what to keep.` : `${n} is up.`)
  if (room.canStand()) { roll.hidden = false; roll.disabled = false; roll.textContent = `Roll for ${n}`; $('react').hidden = true }
}
function takeOver() { if (!room || !room.standIn()) return false; film = null; waiting = false; at = ''; mirror(); return true }
function people() {
  if (!room) return
  if (open && open.name === 'lobby') lobby(); else if (open && open.name === 'over' && room.S && room.S.g) finale(open.line, true)
  if (mode === 'play') show(); else if (mode === 'setup') foot()
}
let lastReact = 0
function react(k) { const t = performance.now(); if (!room || t - lastReact < 500) return; lastReact = t; room.react(k); bubble(REACTIONS[k], ''); S.buzz(0.3, 10) }
function reacted(name, k) { if (mode === 'play') bubble(REACTIONS[k], name) }
function bubble(face, name) { const b = document.createElement('div'); b.className = 'bubble'; b.style.left = 12 + Math.random() * 64 + '%'; b.textContent = face; if (name) { const s = document.createElement('small'); s.textContent = name; b.append(s) } $('bubbles').append(b); setTimeout(() => b.remove(), 2300); while ($('bubbles').children.length > 12) $('bubbles').firstChild.remove() }

// cards: joining, and the room before the game
const qr = text => { const q = qrcode(0, 'M'); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ''; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`; return `<svg class="qr" viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code to join this room"><path fill="#fff1dc" d="M-2-2h${n + 4}v${n + 4}h-${n + 4}z"/><path fill="#12060d" shape-rendering="crispEdges" d="${d}"/></svg>` }
const field = (n, i, l) => `<li><i class="dot" style="--c:${color(i)}"></i><input data-n="${i}" value="${esc(n)}" placeholder="${i ? 'Another player' : 'Your name'}" aria-label="Name of player ${i + 1} on this phone" maxlength="24" autocomplete="off" autocapitalize="words" spellcheck="false">${l > 1 ? `<button class="x" data-do="lessName" data-x="${i}" aria-label="Remove ${esc(n || 'this player')}">×</button>` : ''}</li>`
function joinCard(why = '', code = '') {
  if (!open || open.name !== 'join') { me.names = me.names.filter(n => n.trim()); if (!me.names.length) me.names = [''] }
  const go = code && !why
  card(`<h1>Several phones</h1><p>Everybody rolls on their own phone and sees the same dice.</p><p class="bad" role="alert"${why ? '' : ' hidden'}>${esc(why)}</p>
    <h2>Playing on this phone</h2><ul class="fields">${me.names.map((n, i, l) => field(n, i, l.length)).join('')}</ul><button class="plain" data-do="moreName"${me.names.length >= G.MAX_PLAYERS ? ' hidden' : ''}>Add another player here</button>
    ${go ? '' : '<button class="main" data-do="host">Start a room</button><p class="or">or join one</p>'}
    <div class="codeRow"><input id="code" value="${esc(code)}" placeholder="Code" aria-label="Code of the room" maxlength="60" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"><button class="${go ? 'main' : 'second'}" data-do="join">Join</button></div>
    ${web && /Android/.test(navigator.userAgent) ? `<p class="small">Have the app? <a href="intent://join/${esc(code)}#Intent;scheme=bitches;package=com.lostak.bitches;S.browser_fallback_url=${encodeURIComponent(APK)};end">Open it there</a>.</p>` : ''}`, 'join', () => { shut(); players() }, !!open && open.name === 'join')
}
function joining(code) { card(`<h1>Room ${code}</h1><p class="say" role="status">Joining…</p><button class="second" data-do="quit">Cancel</button>`, 'joining', quit) }
function lobby() {
  const S = room && room.S; if (!S) return; if (S.on === 'play') { shut(); at = ''; return mirror() }
  const lead = room.chair() === me.phone, n = room.names().length, top = open && open.name === 'lobby' ? $('card').scrollTop : 0; let i = 0
  card(`<h1>Room <span class="code">${S.code}</span></h1>${qr(linkTo(S.code))}<p class="mid">Scan this with the other phones, or type the code in the app.</p><button class="second" data-do="share">Send the link</button>
    <h2>${many(n, 'player')}</h2><ul class="people">${S.phones.map(p => `<li class="${room.live(p.id) ? '' : 'off'}"><span>${p.names.map(x => `<b><i class="dot" style="--c:${color(i++)}"></i>${esc(x || 'Player ' + i)}</b>`).join('')}</span><small>${p.id === me.phone ? 'This phone' : room.live(p.id) ? '' : 'Away'}</small>${lead && p.id !== me.phone ? `<button class="x" data-do="kick" data-id="${p.id}" aria-label="Take ${esc(p.names[0] || 'this phone')} out">×</button>` : ''}</li>`).join('')}</ul>
    <p>${many(G.count(S.dice), 'die', 'dice')}, ${many(S.rounds, 'round')}.${room.up ? '' : ' No connection, trying again.'}</p>
    ${lead ? `<button class="main stick" data-do="begin"${n < 2 || S.phones.length < 2 ? ' disabled' : ''}>${S.phones.length < 2 ? 'Waiting for others' : `Play with ${n}`}</button><button class="second" data-do="edit">Change dice or names</button>` : `<p class="say" role="status">${esc(phoneName(room.chair()))} starts the game.</p><button class="second" data-do="edit">Change the names here</button>`}
    <button class="plain mid" data-do="quit">Leave the room</button>`, 'lobby', edit, !!top || (open && open.name === 'lobby'))
  $('card').scrollTop = top
}
function invite() { card(`<h1>Room <span class="code">${room.S.code}</span></h1>${qr(linkTo(room.S.code))}<p class="mid">Whoever joins now can watch, and plays from the next game on.</p><button class="second" data-do="share">Send the link</button><button class="main" data-do="shut">Back to the game</button>`, 'invite', shut) }
async function share() {
  const code = room.S.code, text = `Bitches, the dice game: join my room ${code}`, url = linkTo(code)
  if (native && native.share) return native.share(`${text}\n${url}`)
  try { if (navigator.share) return await navigator.share({ text, url }); await navigator.clipboard.writeText(url); pop('Link copied') } catch { /* closed again */ }
}
const readNames = () => { const l = [...$('card').querySelectorAll('[data-n]')]; if (l.length) { me.names = l.map(x => x.value.slice(0, 24)); save() } }
const named = () => { readNames(); const l = me.names.map(n => n.trim()).filter(Boolean); if (l.length) { me.names = l; save(); return true } const f = $('card').querySelector('[data-n]'); f.focus(); f.placeholder = 'Type your name first'; return false }
const roomDoes = {
  host: () => { if (named() && enter({ host: true })) lobby() },
  join: () => { const f = $('code'), c = readCode(f.value); if (!c) { f.focus(); const w = $('card').querySelector('.bad'); w.hidden = false; w.textContent = 'The code is five letters, on the phone that started the room.'; return } if (named()) { f.blur(); if (enter({ code: c })) joining(c) } },
  moreName: () => { readNames(); me.names.push(''); joinCard('', $('code').value); $('card').querySelector('.fields').lastChild.querySelector('input').focus() },
  begin: () => { if (room.start()) mirror() }, quit, share, invite, lobby: () => { film = null; room.lobby(); g = null; arrived() },
  edit,
}
function linkCode(code) { code = readCode(code); if (!code) return; if (room && room.S && room.S.code === code) return; if (room) { out(); if (mode === 'play') setup() } joinCard('', code) }
window.appJoin = linkCode
function roomStart() {
  $('react').innerHTML = REACTIONS.map((f, i) => `<button data-k="${i}" aria-label="Send ${['applause', 'laughing', 'a shock', 'a beer'][i]}">${f}</button>`).join('')
  $('react').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { S.wake(); react(+b.dataset.k) } })
  $('card').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.do === 'kick') room.remove(b.dataset.id), lobby(); if (b.dataset.do === 'lessName') { readNames(); me.names.splice(+b.dataset.x, 1); save(); joinCard('', $('code').value) } })
  $('card').addEventListener('input', e => { if (e.target.dataset.n !== undefined) readNames() })
  $('card').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'code') roomDoes.join() })
  const asked = readCode(native && native.joinCode ? native.joinCode() : location.hash.slice(1)), old = me.room
  addEventListener('hashchange', () => linkCode(location.hash.slice(1)))
  if (web && asked) history.replaceState(null, '', location.pathname + location.search)
  if (old && old.S && Date.now() - old.t < 6 * 3600e3 && (!asked || old.S.code === asked)) { if (enter({ saved: old.S })) setTimeout(() => room && (room.S.on === 'play' ? mirror() : lobby())) } else if (asked) { me.room = null; setTimeout(() => linkCode(asked)) }
}

/** Android's Back: true when it was used up here. */
window.appBack = () => {
  if (open) { if (open.name === 'over') { if (!room) leave() } else if (open.name !== 'next') open.close(); return true }
  if (mode === 'play') { if (!mine() || (phase !== 'hand' && phase !== 'rolling')) menu(); return true }
  return false
}
window.appInsets = () => { if (scene) { frame(); wake() } }

async function start() {
  try {
    if (native && native.fontScale) document.documentElement.style.fontSize = 16 * Math.max(0.85, Math.min(1.4, native.fontScale())) + 'px'
    load(); apply()
    await Promise.all([ready(), document.fonts.load('40px Shrikhand', 'Bitches 0123456789'), document.fonts.load('16px Figtree')])
    table = new Table(); scene = new Scene($('c'), { lite: (navigator.hardwareConcurrency || 8) < 6 })
    let felt = 0
    table.onHit = (what, s, size, x) => { if (camera) camera.hit(what, s * (table.hand ? 0.55 : 1), size, x); if (mode === 'setup' && felt++ < 40) return; S.hit(what, s * (table.hand ? 0.55 : 1), size, x); if (s > 0.16) S.buzz(s * 0.8) }
    table.onSettled = v => { if (mode === 'play' && phase === 'rolling') settled(v) }
    addEventListener('resize', resize); touches(); shaking(); cards(); setupTouches()
    document.addEventListener('visibilitychange', () => { if (document.hidden) { S.sleep(); if (phase === 'hand') letGo(); if (room) room.sleep() } else { S.wake(); wake(); if (room) room.awake() } })
    $('c').addEventListener('webglcontextlost', () => { save(); location.reload() })
    scene.size(innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2))
    roomStart()
    if (room) setup(); else if (me.game && !me.game.over && sessionStorage.getItem('playing')) { g = me.game; toTable(true) } else setup()
    addEventListener('pagehide', () => { try { sessionStorage.setItem('playing', mode === 'play' && !room ? '1' : '') } catch { /* none */ } })
    window.__app = { get room() { return room }, get film() { return film }, get open() { return open }, get g() { return g }, get phase() { return phase }, get mode() { return mode }, me, scene, table, keep, pickUp, letGo, advance }
  } catch (e) {
    console.error(e); $('fail').hidden = false; $('fail').textContent = 'The 3D table could not start on this device. Update “Android System WebView” in the Play Store and open the app again.'
  }
}
start()
