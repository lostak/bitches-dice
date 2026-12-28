// The rules, with no drawing and no physics: who plays, what is kept, what it costs, who wins.
//
// Bitches: roll everything. After every roll keep at least one die (as many as you like), roll the rest, until none are left.
// A die on its highest number is a "bitch" and costs nothing; any other costs what it is short of that. Fewest points win.
// Adding up the faces instead (highest wins) always ranks players the same way, so it is only another way to show the score.
import { KINDS, ORDER } from './dice.js'

export const CLASSIC = { d4: 0, d6: 11, bitch: 1, d8: 1, d10: 1, d12: 1, d20: 0 }
export const PRESETS = [
  ['Classic 15', CLASSIC],
  ['Quick 8', { d4: 0, d6: 4, bitch: 1, d8: 1, d10: 1, d12: 1, d20: 0 }],
  ['One of each', { d4: 1, d6: 1, bitch: 1, d8: 1, d10: 1, d12: 1, d20: 1 }],
  ['Big shots', { d4: 0, d6: 0, bitch: 1, d8: 3, d10: 3, d12: 3, d20: 3 }],
  ['Whole bag', { d4: 3, d6: 14, bitch: 2, d8: 4, d10: 3, d12: 2, d20: 2 }],
]
export const MAX_DICE = 40, MAX_PLAYERS = 12, MAX_ROUNDS = 10
export const TINTS = 8 // colours of six-sided dice

export const count = dice => ORDER.reduce((s, k) => s + (dice[k] || 0), 0)
export const worst = dice => ORDER.reduce((s, k) => s + (dice[k] || 0) * (KINDS[k].sides - 1), 0)
export const most = dice => ORDER.reduce((s, k) => s + (dice[k] || 0) * KINDS[k].sides, 0)
export const cost = (kind, value) => KINDS[kind].sides - value

/** The pile, one entry a die. Six-sided dice come in mixed colours and sizes, as in the bag. */
export function pile(dice) {
  const out = [], sizes = [1, 0.9, 1.06, 0.95, 1.02, 0.86, 1.08, 0.98]
  for (const k of ORDER) for (let i = 0; i < (dice[k] || 0); i++) out.push({ id: k + i, kind: k, tint: i % TINTS, size: k === 'd6' ? sizes[i % sizes.length] : 1 })
  return out
}

/** Settings from anywhere (an old save, a hand-edited file) made fit to play. */
export function cleanDice(d) {
  const out = {}; let left = MAX_DICE
  for (const k of ORDER) { const n = Math.max(0, Math.min(left, Math.floor(Number(d && d[k]) || 0))); out[k] = n; left -= n }
  return count(out) ? out : { ...CLASSIC }
}

export function newGame(names, dice, rounds = 1) {
  if (!names.length || names.length > MAX_PLAYERS) throw new Error('players')
  const g = { v: 1, names: names.slice(), dice: cleanDice(dice), rounds: Math.max(1, Math.min(MAX_ROUNDS, rounds)), rows: [], p: 0, r: 0, turn: null, over: false, bitches: names.map(() => 0) }
  g.rows.push(row(g, names.map((_, i) => i)))
  begin(g)
  return g
}
const row = (g, who, off = false) => ({ who, off, points: {} })

export function begin(g) { g.turn = { locked: [], live: null, rolls: 0 } }

export const current = g => g.rows[g.r].who[g.p]

/** ids still to roll */
export function left(g) {
  const gone = new Set(g.turn.locked.map(d => d.id))
  if (g.turn.live) for (const d of g.turn.live) if (d.keep) gone.add(d.id)
  return pile(g.dice).filter(d => !gone.has(d.id))
}
export const fresh = g => (g.turn.live || []).filter(d => d.keep)
export const canRoll = g => !g.over && (!g.turn.live || fresh(g).length > 0) && left(g).length > 0
export const canFinish = g => !g.over && !!g.turn.live && left(g).length === 0

/** Leaving the dice for a new roll: what was kept stays kept for good. Returns the ids that go into the hand. */
export function scoop(g) {
  if (!canRoll(g)) throw new Error('keep at least one die first')
  g.turn.locked.push(...fresh(g).map(({ id, kind, value }) => ({ id, kind, value })))
  g.turn.live = null
  return left(g).map(d => d.id)
}

/** The dice came to rest: {id: value}. */
export function land(g, values) {
  const need = left(g)
  if (need.length !== Object.keys(values).length || need.some(d => !(values[d.id] >= 1 && values[d.id] <= KINDS[d.kind].sides))) throw new Error('roll does not match the dice')
  g.turn.rolls++
  g.turn.live = need.map(d => ({ id: d.id, kind: d.kind, value: values[d.id], keep: false }))
}

export function toggle(g, id, on) {
  const d = (g.turn.live || []).find(x => x.id === id)
  if (!d) return false
  d.keep = on === undefined ? !d.keep : on
  return true
}
export const isTop = d => d.value === KINDS[d.kind].sides
export const kept = g => [...g.turn.locked, ...fresh(g)]
export const points = list => list.reduce((s, d) => s + cost(d.kind, d.value), 0)
export const pips = list => list.reduce((s, d) => s + d.value, 0)

/** Writes the turn down and moves on. Returns what the next screen has to say. */
export function finish(g) {
  if (!canFinish(g)) throw new Error('dice left to roll')
  const who = current(g), all = kept(g), pts = points(all), tops = all.filter(isTop).length, rolls = g.turn.rolls, R = g.rows[g.r]
  R.points[who] = pts; g.bitches[who] += tops
  if (++g.p >= R.who.length) {
    g.p = 0
    const played = g.rows.filter(x => !x.off).length
    if (!R.off && played < g.rounds) { g.rows.push(row(g, g.names.map((_, i) => i))); g.r++ } else { g.over = true; g.turn = null }
  }
  if (!g.over) begin(g)
  return { who, points: pts, tops, rolls, over: g.over }
}

export const total = (g, i) => g.rows.reduce((s, x) => s + (x.off ? 0 : x.points[i] || 0), 0)
export const played = (g, i) => g.rows.filter(x => x.points[i] !== undefined).length
const offs = (g, i) => g.rows.filter(x => x.off).map(x => (x.points[i] === undefined ? Infinity : x.points[i]))
const order = (g, a, b) => {
  const d = total(g, a) - total(g, b); if (d) return d
  const x = offs(g, a), y = offs(g, b)
  for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] - y[k]
  return 0
}
/** [{i, total, place}], best first; the same place for a tie. Before the end only those who have played this many turns compare fairly. */
export function standings(g) {
  const list = g.names.map((_, i) => i).sort((a, b) => order(g, a, b) || a - b), out = []
  list.forEach((i, k) => out.push({ i, total: total(g, i), place: k && order(g, list[k - 1], i) === 0 ? out[k - 1].place : k + 1 }))
  return out
}
export const winners = g => (g.over ? standings(g).filter(s => s.place === 1).map(s => s.i) : [])

/** A tie at the top: those players each take one more turn, and only it decides between them. */
export function rollOff(g) {
  const w = winners(g)
  if (w.length < 2) throw new Error('no tie')
  g.rows.push(row(g, w, true)); g.r = g.rows.length - 1; g.p = 0; g.over = false; begin(g)
}

/** The score to get under right now, if somebody has set one: the best total among players who are a turn ahead. */
export function toBeat(g) {
  if (g.over) return null
  const me = current(g), R = g.rows[g.r], done = R.who.filter(i => i !== me && R.points[i] !== undefined)
  if (!done.length) return null
  const best = done.map(i => [R.off ? R.points[i] : total(g, i), i]).sort((a, b) => a[0] - b[0])[0]
  return { i: best[1], points: best[0] - (R.off ? 0 : total(g, me)) }
}

/** The number on the screen for some points: what they cost, or (the other way to count) the faces added up. */
export const shown = (g, pts, mode, turns = 1) => (mode === 'high' ? most(g.dice) * turns - pts : pts)
