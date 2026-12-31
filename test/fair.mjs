// Rolls real dice on the real table, thousands of times, and checks that every number comes up as often as it should.
// node test/fair.mjs [kind] [rolls]: one kind; without a kind all of them side by side, a process each.
import { spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { ready, Table } from '../src/physics.js'
import { KINDS, ORDER } from '../src/dice.js'
const [, , only, rolls = 250] = process.argv, N = 12
if (!only) {
  let bad = 0; const q = [...ORDER, 'mixed']
  await Promise.all(cpus().map(async () => { while (q.length) { const k = q.shift(); await new Promise(r => spawn(process.execPath, [process.argv[1], k, rolls], { stdio: 'inherit' }).on('exit', c => { bad += c; r() })) } }))
  console.log(bad ? 'NOT FAIR' : 'ALL FAIR'); process.exit(bad ? 1 : 0)
}
await ready()
const kinds = only === 'mixed' ? [...ORDER, ...ORDER] : Array(N).fill(only), t = new Table(), size = 1
kinds.forEach((k, i) => t.add(i, k, size, [(i % 4) * 2 - 3, 1, Math.floor(i / 4) * 2 - 3], [0, 0, 0, 1]))
const seen = {}, repeat = {}; let longest = 0, before = null
for (let r = 0; r < rolls; r++) {
  t.scoop(); for (let i = 0; i < 24; i++) t.step(); t.mix(); for (let i = 0; i < 12; i++) t.step(); t.release()
  let n = 0; while (t.rolling) { t.step(); if (++n > 12000) { console.log(only, 'never came to rest'); process.exit(1) } }
  longest = Math.max(longest, n / 120)
  const got = t.results()
  kinds.forEach((k, i) => { (seen[k] ||= Array(KINDS[k].sides).fill(0))[got[i] - 1]++; if (before) { repeat[k] ||= [0, 0]; repeat[k][0] += before[i] === got[i]; repeat[k][1]++ } })
  before = got
}
let bad = 0
for (const k in seen) {
  const c = seen[k], n = c.reduce((a, b) => a + b, 0), e = n / c.length, chi = c.reduce((s, x) => s + (x - e) ** 2 / e, 0), df = c.length - 1
  const z = (Math.cbrt(chi / df) - (1 - 2 / (9 * df))) / Math.sqrt(2 / (9 * df)) // how surprising, in standard deviations
  const p = 1 / c.length, zr = (repeat[k][0] - repeat[k][1] * p) / Math.sqrt(repeat[k][1] * p * (1 - p)) // the last roll must not show through
  const ok = z < 3.7 && Math.abs(zr) < 4; bad += !ok
  if (only !== 'mixed' || !ok) console.log(ok ? 'fair ' : 'UNFAIR', k.padEnd(5), n, 'dice  spread', z.toFixed(2), ' same again', zr.toFixed(2), ' longest', longest.toFixed(1) + 's ', c.join(' '))
}
process.exit(bad ? 1 : 0)
