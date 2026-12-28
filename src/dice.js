// The dice themselves: shapes, which number sits on which face, and reading a die that has come to rest.
// Plain numbers only (no three.js, no browser), so the same code draws the dice, rolls them and is tested in Node.

export const KINDS = {
  d4: { sides: 4, name: '4-sided', inr: 0.27, round: 0.045 },
  d6: { sides: 6, name: '6-sided', inr: 0.5, round: 0.11 },
  bitch: { sides: 6, name: 'Bitches die', inr: 0.55, round: 0.13 },
  d8: { sides: 8, name: '8-sided', inr: 0.47, round: 0.06 },
  d10: { sides: 10, name: '10-sided', inr: 0.51, round: 0.055 },
  d12: { sides: 12, name: '12-sided', inr: 0.6, round: 0.06 },
  d20: { sides: 20, name: '20-sided', inr: 0.63, round: 0.05 },
}
export const ORDER = ['d6', 'bitch', 'd8', 'd10', 'd12', 'd4', 'd20']

// ---- small vector helpers
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const len = a => Math.hypot(a[0], a[1], a[2])
export const norm = a => mul(a, 1 / len(a))
export const rotate = (q, v) => { // q = [x, y, z, w]
  const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2)
  return add(add(v, mul(t, q[3])), cross(u, t))
}
/** The turn that takes the axes a (unit) and b (unit, square to a) onto c and d. */
export function frameTurn(a, b, c, d) {
  const e = cross(a, b), f = cross(c, d), m = []
  for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) m.push(c[r] * a[k] + d[r] * b[k] + f[r] * e[k])
  const t = m[0] + m[4] + m[8]
  let q
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4] }
  else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s] }
  else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s] }
  else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s] }
  const l = Math.hypot(...q)
  return q.map(x => x / l)
}
/** A turn picked evenly from all turns there are. */
export function randomTurn(rnd = Math.random) {
  const u = rnd(), v = rnd() * 2 * Math.PI, w = rnd() * 2 * Math.PI, a = Math.sqrt(1 - u), b = Math.sqrt(u)
  return [a * Math.sin(v), a * Math.cos(v), b * Math.sin(w), b * Math.cos(w)]
}

// ---- corners of each solid
function corners(kind) {
  const P = (1 + Math.sqrt(5)) / 2, out = [], s = [-1, 1]
  switch (kind) {
    case 'd4': return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]
    case 'd6': case 'bitch': for (const x of s) for (const y of s) for (const z of s) out.push([x, y, z]); return out
    case 'd8': for (const x of s) out.push([x, 0, 0], [0, x, 0], [0, 0, x]); return out
    case 'd10': {
      const H = 0.98, h = H * (1 - Math.cos(Math.PI / 5)) / (1 + Math.cos(Math.PI / 5)) // makes the kites flat
      for (let i = 0; i < 10; i++) out.push([Math.cos(i * Math.PI / 5), i % 2 ? h : -h, Math.sin(i * Math.PI / 5)])
      out.push([0, H, 0], [0, -H, 0]); return out
    }
    case 'd12':
      for (const x of s) for (const y of s) for (const z of s) out.push([x, y, z])
      for (const a of s) for (const b of s) out.push([0, a / P, b * P], [a / P, b * P, 0], [a * P, 0, b / P])
      return out
    case 'd20': for (const a of s) for (const b of s) out.push([0, a, b * P], [a, b * P, 0], [a * P, 0, b]); return out
  }
}

function findFaces(v) {
  const faces = []
  for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) for (let k = j + 1; k < v.length; k++) {
    let n = cross(sub(v[j], v[i]), sub(v[k], v[i]))
    if (len(n) < 1e-9) continue
    n = norm(n); let d = dot(n, v[i])
    if (d < 0) { n = mul(n, -1); d = -d }
    if (v.some(p => dot(n, p) > d + 1e-6) || faces.some(f => dot(f.n, n) > 1 - 1e-6)) continue
    const on = v.map((p, x) => x).filter(x => Math.abs(dot(n, v[x]) - d) < 1e-6)
    const c = mul(on.reduce((s, x) => add(s, v[x]), [0, 0, 0]), 1 / on.length)
    const a = norm(sub(v[on[0]], c)), b = cross(n, a), ang = x => Math.atan2(dot(sub(v[x], c), b), dot(sub(v[x], c), a))
    on.sort((x, y) => ang(x) - ang(y)) // counter-clockwise seen from outside
    faces.push({ n, d, idx: on, c })
  }
  return faces
}

/** Numbers on faces: opposite faces add up to sides + 1, as on real dice, and high numbers are spread around. */
function numberFaces(faces, sides) {
  const N = faces.length, opp = faces.map(f => faces.findIndex(g => dot(f.n, g.n) < -1 + 1e-6))
  const pairs = opp.map((o, i) => [i, o]).filter(([i, o]) => i < o)
  const near = faces.map((f, i) => faces.map((g, j) => [dot(f.n, g.n), j]).filter(([, j]) => j !== i).sort((a, b) => b[0] - a[0])
    .filter(([x], _, l) => x > l[0][0] - 1e-6).map(([, j]) => j))
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  let best = null, bestCost = Infinity
  for (let t = 0; t < 1500; t++) {
    const val = Array(N), lows = pairs.map((_, i) => i + 1)
    for (let i = lows.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [lows[i], lows[j]] = [lows[j], lows[i]] }
    pairs.forEach(([a, b], i) => { const f = rnd() < 0.5; val[f ? a : b] = lows[i]; val[f ? b : a] = sides + 1 - lows[i] })
    const cost = faces.reduce((s, _, i) => s + (val[i] + near[i].reduce((q, j) => q + val[j], 0) - (near[i].length + 1) * (sides + 1) / 2) ** 2, 0)
    if (cost < bestCost - 1e-9) { bestCost = cost; best = val }
  }
  return best
}

const made = {}
/**
 * One kind of die at size 1. `core` is the solid with its corners pulled in; growing it by `round` on all sides gives the die
 * you see and also the exact shape that bounces, so what is drawn is what collides.
 */
export function die(kind) {
  if (made[kind]) return made[kind]
  const K = KINDS[kind], raw = corners(kind), f0 = findFaces(raw), k = K.inr / f0[0].d
  const verts = raw.map(p => mul(p, k)), shrink = (K.inr - K.round) / K.inr
  const faces = f0.map(f => ({ n: f.n, idx: f.idx, c: mul(f.c, k) }))
  if (kind === 'd4') faces.forEach(f => { f.value = 1 + verts.findIndex((_, i) => !f.idx.includes(i)) }) // the number is at the corner on top, across from this face
  else numberFaces(faces, K.sides).forEach((v, i) => { faces[i].value = v })
  for (const f of faces) {
    const far = f.idx.map(i => [len(sub(verts[i], f.c)), i]).sort((a, b) => b[0] - a[0])
    // where the top of the number points: to a corner, on squares to a side; the d10's kites point to their tip
    let to = sub(verts[far[0][1]], f.c)
    if (K.sides === 6) to = sub(mul(add(verts[f.idx[0]], verts[f.idx[1]]), 0.5), f.c)
    f.up = norm(sub(to, mul(f.n, dot(to, f.n)))); f.r = far[0][0]
  }
  const down = faces.map(f => f.n)
  return (made[kind] = { kind, ...K, verts, core: verts.map(v => mul(v, shrink)), faces, down, byValue: Object.fromEntries(faces.map((f, i) => [f.value, i])) })
}

/** What a die at rest shows, and how flat it lies (1 = flat on a face). */
export function read(kind, q) {
  const D = die(kind)
  let best = -2, at = 0
  D.faces.forEach((f, i) => { const y = -rotate(q, f.n)[1]; if (y > best) { best = y; at = i } })
  const v = D.faces[at].value
  return { value: kind === 'd4' ? v : D.sides + 1 - v, flat: best }
}

/** The turn that lays a die with `value` on top, the number upright for somebody at +z. */
export function showing(kind, value) {
  const D = die(kind)
  if (kind === 'd4') {
    const f = D.faces[D.byValue[value]], side = D.faces.find(g => g !== f), flat = norm(sub(side.n, mul(f.n, dot(side.n, f.n))))
    return frameTurn(f.n, flat, [0, -1, 0], [0, 0, 1])
  }
  const f = D.faces[D.byValue[value]]
  return frameTurn(f.n, f.up, [0, 1, 0], [0, 0, -1])
}

/** Corner points, normals and picture coordinates for drawing: flat faces, round edges, round corners. */
export function mesh(kind, steps = 4) {
  const D = die(kind), pos = [], nor = [], uv = [], index = [], cols = Math.ceil(Math.sqrt(D.faces.length)), rows = Math.ceil(D.faces.length / cols)
  const blank = [0.002, 0.002], vert = (p, n, t) => { pos.push(...add(p, mul(n, D.round))); nor.push(...n); uv.push(...(t || blank)); return pos.length / 3 - 1 }
  const tri = (a, b, c) => { // wound so that it faces outward
    const p = i => pos.slice(i * 3, i * 3 + 3), n = nor.slice(a * 3, a * 3 + 3)
    index.push(...(dot(cross(sub(p(b), p(a)), sub(p(c), p(a))), n) >= 0 ? [a, b, c] : [a, c, b]))
  }
  const slerp = (a, b, t) => { const w = Math.acos(Math.min(1, dot(a, b))), s = Math.sin(w); return s < 1e-6 ? a : norm(add(mul(a, Math.sin((1 - t) * w) / s), mul(b, Math.sin(t * w) / s))) }
  D.faces.forEach((f, i) => {
    const cx = (i % cols + 0.5) / cols, cy = 1 - (Math.floor(i / cols) + 0.5) / rows, right = cross(f.up, f.n), k = 0.5 / (f.r * 1.04)
    const t = p => { const q = sub(p, f.c); return [cx + dot(q, right) * k / cols, cy + dot(q, f.up) * k / rows] }
    const ids = f.idx.map(x => vert(D.core[x], f.n, t(add(D.core[x], mul(f.n, D.round)))))
    for (let j = 1; j + 1 < ids.length; j++) tri(ids[0], ids[j], ids[j + 1])
  })
  D.faces.forEach((f, i) => D.faces.forEach((g, j) => {
    if (j <= i) return
    const both = f.idx.filter(x => g.idx.includes(x))
    if (both.length !== 2) return
    let last = null
    for (let s = 0; s <= steps; s++) {
      const n = slerp(f.n, g.n, s / steps), row = both.map(x => vert(D.core[x], n))
      if (last) { tri(last[0], last[1], row[0]); tri(last[1], row[1], row[0]) }
      last = row
    }
  }))
  D.core.forEach((c, x) => {
    const out = norm(c), a = norm(cross(out, Math.abs(out[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), b = cross(out, a)
    const around = D.faces.filter(f => f.idx.includes(x)).map(f => f.n).sort((p, q) => Math.atan2(dot(p, b), dot(p, a)) - Math.atan2(dot(q, b), dot(q, a)))
    const ring = []
    around.forEach((n, i) => { for (let s = 0; s < steps; s++) ring.push(slerp(n, around[(i + 1) % around.length], s / steps)) })
    const top = vert(c, out), rings = Math.max(2, steps - 1)
    let last = null
    for (let r = 1; r <= rings; r++) {
      const row = ring.map(n => vert(c, slerp(out, n, r / rings)))
      row.forEach((p, i) => { const q = (i + 1) % row.length; if (!last) tri(top, p, row[q]); else { tri(last[i], p, row[q]); tri(last[i], row[q], last[q]) } })
      last = row
    }
  })
  return { pos, nor, uv, index, cols, rows }
}
