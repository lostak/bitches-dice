import test from 'node:test'; import assert from 'node:assert/strict'
import * as G from '../src/game.js'
import { read } from '../src/dice.js'
import { STEP, Table, ready } from '../src/physics.js'
import { Camera, Film, pieceLength } from '../src/reel.js'
import { seeded } from './hub.mjs'
await ready()
const turnOff = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, i) => s + x * b[i], 0) / Math.hypot(...a) / Math.hypot(...b)))) * 180 / Math.PI

test('the film of a real roll shows the same tumble, knocks and numbers on another phone', () => {
  for (const [dice, phones] of [[G.CLASSIC, 2], [G.CLASSIC, 5], [G.PRESETS[4][1], 3], [{ d20: 1 }, 12]]) {
    const pile = G.pile(dice), ids = pile.map(d => d.id), table = new Table(seeded(pile.length)), rolling = ids.filter((_, i) => i % 3 || ids.length === 1), wire = [], true_ = []; let size = 0, hits = 0, kept = 0, inPiece = 0, end = null
    pile.filter(d => rolling.includes(d.id)).forEach((d, i) => table.add(d.id, d.kind, d.size * 0.8, [(i % 6 - 2.5) * 1.5, 0.6, Math.floor(i / 6) * 1.8 - 4], [0, 0, 0, 1]))
    const cam = new Camera(ids, pieceLength(phones), m => { kept += Math.min(90, inPiece); inPiece = 0; const t = JSON.stringify(m); size += t.length; wire.push({ t, at: true_.length * STEP }) })
    table.onHit = (...a) => { hits++; inPiece++; cam.hit(...a) }; table.onSettled = v => { end = v }
    table.scoop(); for (let i = 0; !end && i < 120 * 40; i++) { if (i === 25) table.mix(); if (i === 60) table.release(); table.step(); true_.push(new Map(rolling.map(id => [id, table.pose(id)]))); cam.step(table) }
    assert.ok(end); cam.end(table)
    // played back while the pieces come in, each 60 to 200 ms after it was sent
    const film = new Film(ids), rnd = seeded(3); let t = 0, heard = 0, worst = 0, worstTurn = 0, waits = 0; const shown = new Map(); let k = 0
    const q = wire.map(w => ({ ...w, at: w.at + 0.06 + rnd() * 0.14 })); let first = null
    while (!film.done && t < 60) {
      while (k < q.length && q[k].at <= t) { film.add(JSON.parse(q[k++].t)); first ??= t }
      if (first !== null) film.play(1 / 60, (id, p, r) => shown.set(id, { p, q: r }), () => heard++); if (film.idle > 0.02) waits++
      if (film.t > 0 && !film.done) { const real = true_[Math.min(true_.length - 1, Math.round(film.t * 120))]; for (const [id, s] of shown) { const r = real.get(id); worst = Math.max(worst, Math.hypot(...s.p.map((v, i) => v - r.p[i]))); worstTurn = Math.max(worstTurn, turnOff(s.q, r.q)) } }
      t += 1 / 60
    }
    assert.ok(film.done); assert.equal(shown.size, rolling.length); assert.equal(heard, kept, `${heard} of ${hits} knocks`)
    for (const id of rolling) { const s = shown.get(id), kind = pile.find(d => d.id === id).kind, real = table.pose(id); assert.equal(read(kind, s.q).value, end[id], 'ends on the number that counts'); assert.ok(Math.hypot(...s.p.map((v, i) => v - real.p[i])) < 0.002) }
    const secs = true_.length * STEP; console.log(`${rolling.length} dice, ${phones} phones: ${secs.toFixed(1)} s, ${wire.length} pieces, ${(size / secs / 1024).toFixed(1)} kB/s, ${(wire.length * phones / secs).toFixed(1)} messages/s, off by at most ${worst.toFixed(2)} and ${worstTurn.toFixed(0)}°, waited ${waits} pictures, shown ${(t - secs).toFixed(2)} s later`)
    assert.ok(worst < 0.75, 'close to the real path all the way'); assert.ok(waits < 20); assert.ok((wire.length - 1) * phones / secs < 14); assert.ok(Math.max(...wire.map(w => w.t.length)) < 100000)
  }
})

test('a slow phone, three pictures a second, still sees the end on time', () => {
  const ids = ['a'], f = new Film(ids), cam = new Camera(ids, 0.25, m => f.add(m)), table = { dice: new Map([['a', 1]]), x: 0, pose: () => ({ p: [table.x, 1, 0], q: [0, 0, 0, 1] }) }
  for (let i = 0; i < 480; i++) { table.x = i / 100; cam.step(table) } cam.end(table); let t = 0, x = 0; while (!f.done && t < 60) { f.play(1 / 3, (_, p) => { x = p[0] }, () => {}); t += 1 / 3 }
  assert.ok(t < 5, `${t} s for a roll of 4 s`); assert.ok(Math.abs(x - 4.79) < 0.002)
})

test('a lost piece or a line that breaks off does not hang the film', () => {
  const ids = G.pile(G.CLASSIC).map(d => d.id), f = new Film(ids), u = b => Buffer.from(b).toString('base64'); f.add({ i: 0, d: u([0, 0, 0, 0]), h: '' }); for (let i = 0; i < 100; i++) f.play(1 / 30, () => {}, () => {}); assert.ok(f.idle > 2 && !f.done)
  f.add({ i: 3, d: u([0, 0]), h: u([0, 1, 9]), end: true }); f.add({ i: 1, d: u([1, 0]), h: '' }); for (let i = 0; i < 100; i++) f.play(1 / 30, () => {}, () => {}); assert.ok(f.done)
  const g = new Film(ids); g.add({ i: 0, d: u([255, 255, 1, 2, 3]), h: '', end: true }); for (let i = 0; i < 100; i++) g.play(1 / 30, () => {}, () => {}); assert.ok(g.done) // cut off in the middle
})
