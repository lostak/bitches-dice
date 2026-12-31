import test from 'node:test'; import assert from 'node:assert/strict'
import * as G from '../src/game.js'
import { KINDS } from '../src/dice.js'
import { clean, cleanGame, makeCode, newer, readCode } from '../src/room.js'
import { Hub, seeded } from './hub.mjs'

const SMALL = { d6: 3, bitch: 1, d12: 1 }
/** What a player does next on the phone that may: pick up, land, keep, finish. Writes every finished turn down by itself. */
function act(p, rnd, book) {
  const R = p.room, g = R.S && R.S.g; if (!g || g.over || !R.mine()) return
  if (G.canFinish(g)) { const all = G.kept(g), pts = all.reduce((s, d) => s + KINDS[d.kind].sides - d.value, 0), who = G.current(g), r = g.r, k = (R.S.note ? R.S.note.k : 0) + 1; R.change(S => { const x = G.finish(S.g); S.lay = null; S.note = { k, who: x.who, points: x.points, tops: x.tops, rolls: x.rolls } }); book.push({ gid: R.S.gid, r, who, pts, by: p.id }); return }
  if (!g.turn.live) { R.change(S => { if (S.g.turn.rolls === 0 || S.g.turn.locked.length) S.lay = null; const v = {}; for (const d of G.left(S.g)) v[d.id] = 1 + Math.floor(rnd() * KINDS[d.kind].sides); G.land(S.g, v) }); return }
  if (!G.fresh(g).length) { R.change(S => S.g.turn.live.forEach((d, i) => { if (!i || rnd() < 0.4) d.keep = true })); return }
  R.change(S => { G.scoop(S.g) })
}
const room = (hub, n, per = 1) => { const code = makeCode(hub.rnd), ps = Array.from({ length: n }, (_, i) => hub.phone('phone' + i + 'x')); ps[0].room.host(code, Array.from({ length: per }, (_, k) => `P0-${k}`), SMALL, 2); hub.run(400); ps.slice(1).forEach((p, i) => { p.room.join(code, Array.from({ length: per }, (_, k) => `P${i + 1}-${k}`)); hub.run(400) }); return ps }
const same = (ps, why) => { for (const p of ps) assert.deepEqual(p.room.S, ps[0].room.S, why) }
function play(hub, ps, rnd, book, max = 900000, pace = 6) { let n = 0; const done = hub.run(max, () => { if (++n % pace === 0) for (const p of ps) if (!p.asleep) act(p, rnd, book); return !ps.every(p => p.asleep || p.off || (p.room.S && p.room.S.g && p.room.S.g.over)) }); assert.ok(done, 'the game came to an end') }

test('codes: made without vowels, read from what people type or scan', () => {
  for (let i = 0; i < 300; i++) { const c = makeCode(); assert.match(c, /^[B-DF-HJ-NP-TV-XZ]{5}$/); assert.equal(readCode(c), c) }
  for (const t of ['ktrwp', ' KTR-WP ', 'k t r w p', 'https://lostak.github.io/bitches-dice/#KTRWP', 'https://lostak.github.io/bitches-dice/#ktrwp/', 'bitches://join/KTRWP']) assert.equal(readCode(t), 'KTRWP', t)
  for (const t of ['', 'hello', 'KTRW', 'KTRWPP', 'KTRW1', null, 'https://example.com/']) assert.equal(readCode(t), '', String(t))
})

test('every phone ends with the same game and the points somebody added up by hand', () => {
  for (let s = 1; s <= 40; s++) {
    const rnd = seeded(s), hub = new Hub(rnd), n = 2 + s % 4, per = 1 + s % 2, ps = room(hub, n, per); hub.run(3000); same(ps, 'lobby'); assert.equal(ps[0].room.names().length, n * per)
    assert.ok(ps[0].room.start()); hub.run(600); same(ps, 'start'); const book = []; play(hub, ps, rnd, book); hub.run(8000); same(ps, 'end')
    const S = ps[0].room.S; assert.equal(book.length, n * per * 2)
    for (const b of book) { assert.equal(S.g.rows[b.r].points[b.who], b.pts); assert.equal(S.seats[b.who], b.by, 'a player rolls on their own phone') }
    for (let i = 0; i < n * per; i++) assert.equal(G.total(S.g, i), book.filter(b => b.who === i).reduce((s, b) => s + b.pts, 0))
  }
})

test('one message in seven lost: everybody still catches up', () => {
  for (let s = 1; s <= 30; s++) { const rnd = seeded(900 + s), hub = new Hub(rnd, { loss: 0.15 }), ps = room(hub, 3); hub.run(25000); same(ps, 'lobby'); assert.equal(ps[0].room.names().length, 3); ps[0].room.start(); const book = []; play(hub, ps, rnd, book); hub.run(60000); same(ps, 'end'); for (const b of book) assert.equal(ps[1].room.S.g.rows[b.r].points[b.who], b.pts) }
})

test('no line for a minute in the middle: the player rolls on, and it all counts when the line is back', () => {
  const rnd = seeded(5), hub = new Hub(rnd), ps = room(hub, 3), book = []; hub.run(3000); ps[0].room.start(); hub.run(500)
  const o = ps.find(p => p.room.mine()); o.relay.drop(); for (let i = 0; i < 30 && o.room.mine(); i++) { act(o, rnd, book); hub.run(500) }
  assert.equal(book.length, 1); assert.ok(!o.room.canStand(), 'a phone without a line takes nothing over'); assert.ok(newer(o.room.S, ps[1].room.S) > 0)
  o.relay.back(); hub.run(3000); same(ps, 'caught up'); assert.equal(ps[1].room.S.g.rows[0].points[book[0].who], book[0].pts)
  play(hub, ps, rnd, book); hub.run(8000); same(ps, 'end'); assert.equal(book.length, 6)
})

test('a phone out of reach: only the first one here may roll for that player, for one turn, and that stands', () => {
  const rnd = seeded(8), hub = new Hub(rnd), ps = room(hub, 3), book = []; hub.run(3000); ps[0].room.start(); hub.run(500)
  while (!ps[2].room.mine()) { for (const p of ps) act(p, rnd, book); hub.run(500) }
  assert.ok(!ps[0].room.canStand()); act(ps[2], rnd, book); hub.run(400); const half = JSON.stringify(ps[2].room.S.g.turn); ps[2].asleep = true; ps[2].relay.drop(); hub.run(5000); assert.ok(!ps[0].room.canStand(), 'not at once'); hub.run(20000)
  assert.ok(ps[0].room.canStand() && !ps[1].room.canStand()); assert.ok(ps[0].room.standIn()); hub.run(500); assert.ok(ps[0].room.mine()); assert.equal(JSON.stringify(ps[0].room.S.g.turn), half, 'goes on where it stopped')
  act(ps[2], rnd, []); act(ps[2], rnd, []); act(ps[2], rnd, []); act(ps[2], rnd, []) // meanwhile the sleeper goes on alone
  while (ps[0].room.S.g.r === 0) { act(ps[0], rnd, book); hub.run(500) }
  ps[2].asleep = false; ps[2].relay.back(); hub.run(4000); same(ps, 'the one who took over counts'); const b = book.at(-1); assert.equal(ps[2].room.S.g.rows[0].points[b.who], b.pts)
  play(hub, ps, rnd, book); hub.run(8000); same(ps, 'end'); assert.equal(book.length, 6); assert.equal(book.at(-1).by, ps[2].id, 'the next round is theirs again')
})

test('app closed and opened: the saved game goes on, also when much has happened since', () => {
  const rnd = seeded(11), hub = new Hub(rnd), ps = room(hub, 3), book = []; hub.run(3000); ps[0].room.start(); hub.run(500); act(ps[0], rnd, book); hub.run(500)
  const saved = JSON.parse(ps[1].log.saved); ps[1].relay.status = 'closed'; ps[1].asleep = true; while (ps[0].room.mine()) { act(ps[0], rnd, book); hub.run(500) }
  hub.phones = hub.phones.filter(p => p !== ps[1]); const again = hub.phone(ps[1].id); assert.ok(again.room.resume(saved)); hub.run(2500); const now = [ps[0], again, ps[2]]; same(now, 'back'); play(hub, now, rnd, book); hub.run(8000); same(now, 'end'); assert.equal(book.length, 6)
})

test('leaving, joining late, playing again, a full room, a wrong code', () => {
  const rnd = seeded(21), hub = new Hub(rnd), ps = room(hub, 3), book = []; hub.run(3000); const late = hub.phone('latephone')
  ps[0].room.start(); hub.run(500); late.room.join(ps[0].room.code, ['Late']); hub.run(3000); assert.equal(late.room.S.g.names.length, 3); assert.ok(!late.room.mine()); assert.equal(late.room.want, null)
  const all = [...ps, late]; play(hub, all, rnd, book); hub.run(8000); same(all, 'watching'); assert.equal(late.room.chair(), ps[0].id)
  ps[0].room.leave(); ps[0].asleep = true; hub.run(1000); const left = all.slice(1); assert.equal(left[0].room.chair(), left[0].id, 'the next one leads'); left[0].room.again(); hub.run(1000); same(left, 'second game'); assert.deepEqual(left[0].room.S.g.names, ['P1-0', 'P2-0', 'Late'])
  play(hub, left, rnd, book); hub.run(8000); left[0].room.lobby(); hub.run(500); left[1].room.rename(['Zed', 'Yan']); hub.run(2500); same(left, 'renamed'); assert.deepEqual(left[0].room.names().map(x => x.n), ['P1-0', 'Zed', 'Yan', 'Late'])
  left[2].room.leave(); hub.run(800); assert.equal(left[0].room.names().length, 3, 'gone from the list')
  const big = hub.phone('bigphone'); big.room.join(left[0].room.code, Array(10).fill('x')); hub.run(3000); assert.deepEqual(big.log.none.slice(0, 1), ['full'])
  const lost = hub.phone('lostphone'); lost.room.join('BBBBB', ['x']); hub.run(9000); assert.equal(lost.log.none[0], 'none')
  left[0].room.remove(left[1].id); hub.run(800); assert.deepEqual(left[1].log.none, ['out'])
})

test('two phones with the same name (a backup, a second tab): the later one is told to take another', () => {
  const hub = new Hub(seeded(41)), ps = room(hub, 2); hub.run(1500); const twin = hub.phone(ps[0].id); twin.room.join(ps[0].room.code, ['Twin']); hub.run(1000); assert.equal(twin.log.none[0], 'twin'); assert.deepEqual(ps[0].log.none, []); assert.equal(ps[0].room.names().length, 2)
})

test('nonsense over the line changes nothing', () => {
  const rnd = seeded(31), hub = new Hub(rnd), ps = room(hub, 2); hub.run(3000); ps[0].room.start(); hub.run(500); act(ps[0], rnd, []); hub.run(500); const S = ps[1].room.S, was = JSON.stringify(S), R = ps[1].room
  const put = f => { const x = JSON.parse(was); x.v = 99999; f(x); return x }, bad = [null, 5, {}, put(x => { x.g = null }), put(x => { x.seats = [] }), put(x => { x.seats[0] = '<img>' }), put(x => { x.g.turn.live[0].value = 77 }), put(x => { x.g.turn.live.pop() }), put(x => { x.g.turn.live[0].id = 'zzz' }), put(x => { x.g.p = 9 }), put(x => { x.g.rows[0].points = { 0: -5 } }), put(x => { x.g.rows[0].who = [7] }), put(x => { x.v = '1' }), put(x => { x.code = 'BBBBB' }), put(x => { x.phones = 3 }), put(x => { x.g.names = [] })]
  for (const x of bad) R.hear({ t: 's', from: 'stranger1', S: x }); for (const m of [null, 7, { t: 'f', from: 'stranger1', d: 'x' }, { t: 'join', from: '<b>', names: ['x'] }, { t: 'r', from: ps[0].id, k: 99 }]) R.hear(m)
  assert.equal(JSON.stringify(R.S), was); assert.deepEqual(clean(S), S); assert.equal(cleanGame({ names: ['a'] }), null); assert.equal(ps[1].log.films.length, 0)
  const long = clean(put(x => { x.g.names[0] = 'A'.repeat(500) + '\u0000' })); assert.equal(long.g.names[0].length, 24)
})

test('stays far inside what the free relay allows', () => {
  for (const n of [2, 4, 8, 12]) { const rnd = seeded(n), hub = new Hub(rnd), ps = room(hub, n), book = []; hub.run(6000); hub.perSec.clear(); ps[0].room.start(); play(hub, ps, rnd, book, 3e6, 16); const most = Math.max(...hub.perSec.values()), t0 = hub.t, b0 = hub.billed; hub.run(60000); console.log(`${n} phones: at most ${most} messages in a second without the film, ${((hub.billed - b0) / 60).toFixed(1)} a second while nobody plays`); assert.ok(most <= 60 && (hub.billed - b0) / 60 < 12) }
})
