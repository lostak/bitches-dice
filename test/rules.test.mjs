import test from 'node:test'
import assert from 'node:assert/strict'
import * as G from '../src/game.js'
import { KINDS, ORDER, die, read, showing, randomTurn, mesh, dot, rotate } from '../src/dice.js'

const roll = (g, f) => { const ids = new Set(G.scoop(g)); G.land(g, Object.fromEntries(G.left(g).filter(d => ids.has(d.id)).map(d => [d.id, f(d)]))) }
const top = d => KINDS[d.kind].sides
const turn = (g, f) => { roll(g, f); g.turn.live.forEach(d => { d.keep = true }); return G.finish(g) }

test('the classic pile is the boxed game: 15 dice, 11 plain six-siders, the special one, an 8, a 10 and a 12', () => {
  const p = G.pile(G.CLASSIC)
  assert.equal(p.length, 15); assert.equal(new Set(p.map(d => d.id)).size, 15)
  assert.deepEqual(ORDER.map(k => p.filter(d => d.kind === k).length), [11, 1, 1, 1, 1, 0, 0])
  assert.equal(G.most(G.CLASSIC), 102); assert.equal(G.worst(G.CLASSIC), 87)
})

test('points: highest number costs nothing, any other what it is short', () => {
  assert.equal(G.cost('d6', 6), 0); assert.equal(G.cost('d6', 1), 5); assert.equal(G.cost('d12', 10), 2)
  assert.equal(G.cost('d8', 1), 7); assert.equal(G.cost('d10', 10), 0); assert.equal(G.cost('bitch', 6), 0); assert.equal(G.cost('d20', 13), 7)
})

test('a turn: at least one die has to be kept before the rest can be rolled', () => {
  const g = G.newGame(['A', 'B'], { d6: 3 })
  roll(g, () => 4)
  assert.equal(G.canRoll(g), false); assert.throws(() => G.scoop(g))
  G.toggle(g, 'd60'); assert.equal(G.canRoll(g), true)
  G.toggle(g, 'd60'); assert.equal(G.canRoll(g), false) // put back
  G.toggle(g, 'd61'); assert.deepEqual(G.scoop(g), ['d60', 'd62'])
  G.land(g, { d60: 6, d62: 5 })
  assert.equal(G.toggle(g, 'd61'), false) // kept for good
  assert.equal(G.points(G.kept(g)), 2)
  G.toggle(g, 'd60'); G.toggle(g, 'd62'); assert.equal(G.canRoll(g), false); assert.equal(G.canFinish(g), true)
  const r = G.finish(g)
  assert.deepEqual(r, { who: 0, points: 3, tops: 1, rolls: 2, over: false }); assert.equal(G.current(g), 1)
})

test('a roll must be exactly the dice that were rolled, with numbers they have', () => {
  const g = G.newGame(['A'], { d6: 2 }); G.scoop(g)
  assert.throws(() => G.land(g, { d60: 3 })); assert.throws(() => G.land(g, { d60: 3, d61: 7 })); G.land(g, { d60: 3, d61: 6 })
})

test('fewest points win over several rounds; places and totals add up', () => {
  const g = G.newGame(['A', 'B', 'C'], { d6: 2, d12: 1 }, 2)
  turn(g, top); turn(g, d => top(d) - 1); turn(g, d => top(d) - 2); assert.equal(g.over, false)
  assert.equal(G.toBeat(g), null)
  turn(g, d => top(d) - 2)
  assert.deepEqual(G.toBeat(g), { i: 0, points: 3 }) // A has 6 in all, B has 3 already: under 3 wins
  turn(g, top); turn(g, top)
  assert.equal(g.over, true)
  assert.deepEqual(G.standings(g).map(s => [g.names[s.i], s.total, s.place]), [['B', 3, 1], ['A', 6, 2], ['C', 6, 2]])
  assert.deepEqual(G.winners(g), [1])
})

test('a tie at the top goes to a roll-off that only decides between those players', () => {
  const g = G.newGame(['A', 'B', 'C'], { d6: 2 })
  turn(g, d => 5); turn(g, d => 3); turn(g, d => 5)
  assert.deepEqual(G.winners(g), [0, 2])
  G.rollOff(g); assert.equal(G.current(g), 0); turn(g, () => 4); assert.deepEqual(G.toBeat(g), { i: 0, points: 4 }); turn(g, () => 4)
  assert.deepEqual(G.winners(g), [0, 2]) // still tied: again
  G.rollOff(g); turn(g, () => 1); turn(g, () => 2)
  assert.deepEqual(G.winners(g), [2])
  assert.deepEqual(G.standings(g).map(s => [s.i, s.total, s.place]), [[2, 2, 1], [0, 2, 2], [1, 6, 3]])
})

test('adding up the faces instead ranks everybody the same way round', () => {
  for (let t = 0; t < 300; t++) {
    const dice = Object.fromEntries(ORDER.map(k => [k, Math.floor(Math.random() * 4)])); if (!G.count(dice)) dice.d6 = 1
    const g = G.newGame(['A', 'B', 'C', 'D'], dice, 2), sums = [0, 0, 0, 0]
    while (!g.over) { const who = G.current(g); roll(g, d => 1 + Math.floor(Math.random() * top(d))); g.turn.live.forEach(d => { d.keep = true; sums[who] += d.value }); G.finish(g) }
    const s = G.standings(g)
    s.forEach(x => assert.equal(G.shown(g, x.total, 'high', 2), sums[x.i]))
    for (let i = 1; i < 4; i++) assert.ok(s[i].place === s[i - 1].place ? sums[s[i].i] === sums[s[i - 1].i] : sums[s[i].i] < sums[s[i - 1].i])
  }
})

test('dice settings are always playable', () => {
  assert.deepEqual(G.cleanDice(null), G.CLASSIC); assert.deepEqual(G.cleanDice({ d6: 0 }), G.CLASSIC)
  assert.equal(G.count(G.cleanDice({ d6: 500, d20: 4 })), G.MAX_DICE); assert.equal(G.cleanDice({ d6: -3, d8: '2' }).d6, 0); assert.equal(G.cleanDice({ d8: '2' }).d8, 2)
  for (const [, d] of G.PRESETS) { assert.ok(G.count(d) <= G.MAX_DICE); assert.deepEqual(G.cleanDice(d), { ...d }) }
})

test('a game saved in the middle of a turn goes on exactly where it was', () => {
  let g = G.newGame(['A', 'B'], G.CLASSIC); roll(g, d => 2); G.toggle(g, 'd100'); g = JSON.parse(JSON.stringify(g))
  assert.equal(G.scoop(g).length, 14); assert.equal(G.points(G.kept(g)), 8)
})

for (const kind of ORDER) test(`${kind}: every number once, opposite faces add up, and it reads what lies on top`, () => {
  const D = die(kind), n = D.sides
  assert.equal(D.faces.length, n); assert.deepEqual(D.faces.map(f => f.value).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1))
  if (kind !== 'd4') for (const f of D.faces) assert.equal(D.faces.find(g => dot(f.n, g.n) < -0.9999).value + f.value, n + 1)
  for (const f of D.faces) assert.ok(Math.abs(dot(f.n, f.c) - D.inr) < 1e-9) // every face as far from the middle: a fair solid
  for (let v = 1; v <= n; v++) {
    const q = showing(kind, v), r = read(kind, q); assert.equal(r.value, v); assert.ok(r.flat > 0.99999)
    if (kind !== 'd4') { const f = D.faces[D.byValue[v]]; assert.ok(rotate(q, f.n)[1] > 0.9999); assert.ok(rotate(q, f.up)[2] < -0.9999) } // number on top, upright for the player
    else assert.ok(rotate(q, D.verts[v - 1])[1] > 0.3) // the corner with the number points up
  }
  let even = Array(n).fill(0); for (let i = 0; i < 20000; i++) even[read(kind, randomTurn()).value - 1]++
  assert.ok(even.reduce((s, c) => s + (c - 20000 / n) ** 2 / (20000 / n), 0) < n - 1 + 5 * Math.sqrt(2 * (n - 1)))
})

test('the drawn die is a closed surface of the same size as the one that bounces', () => {
  for (const kind of ORDER) {
    const m = mesh(kind), D = die(kind), at = i => m.pos.slice(i * 3, i * 3 + 3).map(x => Math.round(x * 1e5)).join(), edges = new Map(); let vol = 0
    for (let i = 0; i < m.index.length; i += 3) {
      const t = m.index.slice(i, i + 3); for (let k = 0; k < 3; k++) { const a = at(t[k]), b = at(t[(k + 1) % 3]); if (a !== b) edges.set(a + '|' + b, (edges.get(a + '|' + b) || 0) + 1) }
      const [a, b, c] = t.map(x => m.pos.slice(x * 3, x * 3 + 3)); vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    }
    let open = 0; for (const [e, n] of edges) if (edges.get(e.split('|').reverse().join('|')) !== n) open++
    assert.equal(open, 0, kind); assert.ok(vol > 0)
    for (let i = 0; i < m.pos.length; i += 3) assert.ok(D.faces.every(f => dot(f.n, m.pos.slice(i, i + 3)) < D.inr + 1e-6))
  }
})
