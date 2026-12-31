import { ready, Table, STEP } from '../src/physics.js'
import { ORDER, KINDS } from '../src/dice.js'
await ready()
for (const N of [1, 15, 30, 40]) {
  const t = new Table(), size = Math.min(1, Math.sqrt(17 / N)); let time = [], first = [], hits = 0, cocked = 0; const c0 = performance.now()
  t.onHit = () => hits++
  for (let i = 0; i < N; i++) t.add(i, N === 15 ? (i < 11 ? 'd6' : ['bitch', 'd8', 'd10', 'd12'][i - 11]) : ORDER[i % 7], size, [(i % 6) - 3, 1 + i / 6, 0], [0, 0, 0, 1])
  for (let k = 0; k < 20; k++) {
    t.scoop(); for (let i = 0; i < 40; i++) t.step(); t.mix(); for (let i = 0; i < 30; i++) t.step(); t.release()
    let n = 0; while (t.rolling && n < 6000) { t.step(); n++ }
    time.push(n * STEP); cocked += [...t.dice.values()].reduce((s, d) => s + d.nudges, 0)
  }
  time.sort((a, b) => a - b)
  console.log(N, 'median', time[10].toFixed(2), 'max', time[19].toFixed(2), 'hits/roll', hits / 20, 'knocks/roll', cocked / 20, 'ms/step', ((performance.now() - c0) / 20 / (time[10] / STEP + 70)).toFixed(3))
}
