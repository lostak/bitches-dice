// Everything you see: a late-night bar table with a velvet tray, a brass-edged shelf for kept dice, and resin dice.
import * as THREE from 'three'
import { KINDS, ORDER, mesh, die } from './dice.js'
import { TRAY } from './physics.js'

const srgb = h => new THREE.Color(h)
// body, swirl, ink
const TINT = [['#e23b4e', '#7d1030', '#fff3df'], ['#f6b93a', '#d9641e', '#3a1206'], ['#17a398', '#07515c', '#fff3df'], ['#f4ead8', '#d9bfa0', '#6b1230'],
  ['#5b4be0', '#251a7a', '#fff3df'], ['#f2719a', '#b3206a', '#fff3df'], ['#7fc242', '#2d7a37', '#12260f'], ['#2c2f3d', '#0d0e16', '#ffcf6b']]
const LOOK = { bitch: ['#15090f', '#5c0f36', '#ffc94d'], d8: ['#1f8fe0', '#123f9c', '#fff3df'], d10: ['#8a35c9', '#3b0f74', '#ffd873'], d12: ['#ff7a2f', '#b3261c', '#fff3df'], d4: ['#1cb7c9', '#0b5f8c', '#fff3df'], d20: ['#d8265f', '#4a0f5e', '#ffdf9a'] }
export const looks = (kind, tint) => LOOK[kind] || TINT[tint % TINT.length]
export const SHELF = { z: -TRAY.d / 2 - 2.62, d: 3.9, y: 0.8 }

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c }

/** The numbers of one kind of die, a cell a face: red channel = where the ink is. */
function atlas(kind, aniso) {
  const D = die(kind), m = mesh(kind, 1), S = 1024
  const c = canvas(S, Math.round(S * m.rows / m.cols), (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = g.strokeStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'
    const cw = w / m.cols, ch = h / m.rows
    D.faces.forEach((f, i) => {
      g.save(); g.translate((i % m.cols + 0.5) * cw, (Math.floor(i / m.cols) + 0.5) * ch)
      const unit = cw / 2 / (f.r * 1.04) // pixels for one unit of the die
      const word = (t, size, y = 0) => {
        g.font = `${size}px Shrikhand`; const b = g.measureText(t)
        g.fillText(t, (b.actualBoundingBoxLeft - b.actualBoundingBoxRight) / 2, y + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2)
        if ((t === '6' || t === '9') && D.sides > 8) g.fillRect(-size * 0.24, y + size * 0.42, size * 0.48, size * 0.075)
      }
      if (kind === 'd6') pips(g, f.value, unit)
      else if (kind === 'bitch') f.value === 6 ? crown(g, unit * 0.62) : word(String(f.value), unit * 0.86)
      else if (kind === 'd4') for (const x of f.idx) { // by each corner the number that corner stands for
        const r = [0, 1, 2].map(k => D.verts[x][k] - f.c[k]), right = [f.up[1] * f.n[2] - f.up[2] * f.n[1], f.up[2] * f.n[0] - f.up[0] * f.n[2], f.up[0] * f.n[1] - f.up[1] * f.n[0]]
        g.save(); g.rotate(Math.atan2(r[0] * right[0] + r[1] * right[1] + r[2] * right[2], r[0] * f.up[0] + r[1] * f.up[1] + r[2] * f.up[2]))
        word(String(x + 1), unit * 0.36, -unit * 0.29); g.restore()
      } else word(String(f.value), unit * { d8: 0.62, d10: 0.5, d12: 0.56, d20: 0.36 }[kind], { d8: unit * 0.06, d10: unit * 0.06, d12: 0, d20: unit * 0.02 }[kind])
      g.restore()
    })
  })
  const t = new THREE.CanvasTexture(c); t.anisotropy = aniso
  return t
}
function pips(g, n, u) {
  const o = 0.255 * u, r = (n === 1 ? 0.15 : 0.1) * u, at = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] }[n]
  for (const [x, y] of at) { g.beginPath(); g.arc(x * o, y * o, r, 0, 7); g.fill() }
}
/** The special die's six: a crooked crown. */
export function crown(g, s) {
  g.save(); g.scale(s, s); g.rotate(-0.09); g.lineJoin = 'round'
  g.beginPath(); g.moveTo(-0.5, 0.28); g.lineTo(-0.62, -0.3); g.lineTo(-0.28, -0.02); g.lineTo(0, -0.46); g.lineTo(0.28, -0.02); g.lineTo(0.62, -0.3); g.lineTo(0.5, 0.28); g.closePath(); g.fill(); g.lineWidth = 0.07; g.stroke()
  g.fillRect(-0.51, 0.4, 1.02, 0.13)
  for (const [x, y] of [[-0.64, -0.42], [0, -0.6], [0.64, -0.42]]) { g.beginPath(); g.arc(x, y, 0.1, 0, 7); g.fill() }
  g.restore()
}

const RESIN = {
  vHead: `attribute vec3 aBody, aSwirl, aInk; attribute vec4 aFx; varying vec3 vBody, vSwirl, vInk, vObj; varying vec4 vFx;`,
  fHead: `varying vec3 vBody, vSwirl, vInk, vObj; varying vec4 vFx;
    float h3(vec3 p){ p = fract(p * vec3(.1031,.1030,.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
    float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.-2.*f);
      return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
        mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z); }`,
}

export class Scene {
  constructor(el, { lite = false } = {}) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: 'high-performance' }))
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.12
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap
    this.scene = new THREE.Scene(); this.scene.background = srgb('#12060d')
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 120)
    this.view = { pitch: 1.0, turn: 0 }; this.goal = { ...this.view }
    this.pad = { t: 0, b: 0, l: 0, r: 0 }; this.frame = 'all'
    this.aniso = Math.min(8, r.capabilities.getMaxAnisotropy())
    this.light(lite); this.room(); this.dice = new Map(); this.sets = {}; this.sparks(); this.blobs()
  }

  light(lite) {
    // what the dice mirror: a dark bar with a warm lamp overhead, a pink sign on one side, a teal one on the other
    const env = new THREE.Scene(), glow = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: srgb(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m) }
    env.background = srgb('#1b0d16')
    glow('#ffd9a0', 22, 5, 3, -1, 9, 1); glow('#fff0d8', 9, 9, 2, 3, 7, -7); glow('#ff3f86', 7, 2, 7, -11, 3, -2); glow('#25d3c4', 4.5, 2, 6, 11, 3, 1); glow('#ff9d4a', 2.5, 12, 2, 0, 2, 11); glow('#3a1020', 1.5, 30, 30, 0, -9, 0)
    const p = new THREE.PMREMGenerator(this.renderer); this.scene.environment = p.fromScene(env, 0.02).texture; this.scene.environmentIntensity = 0.75; p.dispose()
    const s = (this.lamp = new THREE.SpotLight('#ffdfb5', 900, 60, 0.62, 0.75, 1.75))
    s.position.set(-4.5, 17, 3.5); s.target.position.set(0, 0, -1.6); s.castShadow = true
    s.shadow.mapSize.setScalar(lite ? 1024 : 2048); s.shadow.camera.near = 6; s.shadow.camera.far = 32; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.02; s.shadow.radius = 5
    const pink = new THREE.PointLight('#ff3d7f', 60, 30, 2); pink.position.set(-9, 5, -8)
    const teal = new THREE.PointLight('#1fd0c0', 34, 30, 2); teal.position.set(9.5, 5, 5)
    this.scene.add(s, s.target, pink, teal)
  }

  room() {
    const noise = (c, w, h, k, a) => { const d = c.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * k; d.data[i] += n; d.data[i + 1] += n * a; d.data[i + 2] += n } c.putImageData(d, 0, 0) }
    const tex = (c, rx, ry, color) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = this.aniso; if (color) t.colorSpace = THREE.SRGBColorSpace; return t }
    const wood = canvas(512, 512, (g, w, h) => {
      g.fillStyle = '#5a2c18'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 340; i++) { const y = Math.random() * h, dark = Math.random() < 0.6; g.strokeStyle = dark ? `rgba(38,14,8,${0.1 + Math.random() * 0.25})` : `rgba(176,98,52,${0.05 + Math.random() * 0.16})`; g.lineWidth = 0.6 + Math.random() * 2.4; const a = 3 + Math.random() * 7, p = Math.random() * 6; for (const o of [-h, 0, h]) { g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, o + y + Math.sin(x / w * Math.PI * 2 + p) * a); g.stroke() } }
      noise(g, w, h, 16, 0.7)
    })
    const felt = canvas(512, 512, (g, w, h) => {
      g.fillStyle = '#808080'; g.fillRect(0, 0, w, h)
      for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 7, l = 2 + Math.random() * 5; g.strokeStyle = Math.random() < 0.5 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.16)'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke() }
      noise(g, w, h, 60, 1)
    })
    const { w: W, d: D, wall: H } = TRAY, add = (geo, mat, x, y, z, shadow = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.receiveShadow = true; m.castShadow = shadow; this.scene.add(m); return m }
    const fm = new THREE.MeshPhysicalMaterial({ color: '#6d1238', roughness: 0.96, bumpMap: tex(felt, 3, 3.5), bumpScale: 1.6, sheen: 1, sheenColor: srgb('#a83562'), sheenRoughness: 0.45, envMapIntensity: 0.35 })
    const print = this.print(W, D); fm.map = print; fm.color.set('#ffffff')
    add(new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), fm, 0, 0, 0, false)
    const wm = new THREE.MeshStandardMaterial({ map: tex(wood, 1, 1, true), roughness: 0.38, envMapIntensity: 0.9 })
    const bm = new THREE.MeshStandardMaterial({ color: '#d79a3f', metalness: 1, roughness: 0.27 })
    // rim: a frame with rounded corners, open in the middle, and a brass line on its inner edge
    const R = 0.95, frame = (ow, oh, iw, ih, or, ir) => { const s = rounded(ow, oh, or); s.holes.push(rounded(iw, ih, ir)); return s }
    const zMid = (SHELF.z - SHELF.d / 2 + D / 2) / 2, len = D / 2 - (SHELF.z - SHELF.d / 2)
    const outer = rounded(W + 2 * R, len + 2 * R, 1.1), hole = rounded(W, D, 0.32, 0, -zMid), hole2 = rounded(W, SHELF.d, 0.32, 0, SHELF.z - zMid)
    outer.holes.push(hole, hole2)
    const rim = add(new THREE.ExtrudeGeometry(outer, { depth: H - 0.12, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.12, bevelSegments: 4, curveSegments: 10 }).rotateX(Math.PI / 2), wm, 0, H - 0.12, zMid)
    uvByPlace(rim.geometry, 0.13)
    for (const [w, d, z] of [[W, D, 0], [W, SHELF.d, SHELF.z]]) add(new THREE.ExtrudeGeometry(frame(w + 0.2, d + 0.2, w + 0.02, d + 0.02, 0.4, 0.33), { depth: 0.07, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 8 }).rotateX(Math.PI / 2), bm, 0, H + 0.07, z, false)
    const sm = fm.clone(); sm.map = null; sm.color.set('#26101f'); sm.sheenColor.set('#7d4a78')
    add(new THREE.PlaneGeometry(W, SHELF.d).rotateX(-Math.PI / 2), sm, 0, SHELF.y, SHELF.z, false)
    const tm = new THREE.MeshStandardMaterial({ map: tex(wood, 7, 7, true), color: '#6a4a44', roughness: 0.5 })
    add(new THREE.PlaneGeometry(90, 90).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), tm, 0, -0.35, -2, false)
    // one dent on the shelf for each die of the game
    this.dents = new THREE.InstancedMesh(new THREE.RingGeometry(0.4, 0.46, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#d79a3f', transparent: true, opacity: 0.38 }), 40)
    this.dents.count = 0; this.dents.frustumCulled = false; this.scene.add(this.dents)
  }

  /** The velvet: the name printed large and dim, with a border, like the cloth of a card table. */
  print(W, D) {
    const c = canvas(1024, Math.round(1024 * D / W), (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h * 0.45, 60, w / 2, h / 2, h * 0.72); r.addColorStop(0, '#5a0f36'); r.addColorStop(1, '#2c0719'); g.fillStyle = r; g.fillRect(0, 0, w, h)
      g.strokeStyle = 'rgba(255,190,120,.2)'; g.lineWidth = 5; g.beginPath(); g.roundRect(46, 46, w - 92, h - 92, 60); g.stroke(); g.lineWidth = 1.6; g.beginPath(); g.roundRect(62, 62, w - 124, h - 124, 48); g.stroke()
      g.fillStyle = 'rgba(255,170,110,.13)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(w / 2, h / 2 + 20); g.rotate(-0.13); g.font = '236px Shrikhand'; g.fillText('Bitches', 0, 40); g.translate(-6, -170); crown(g, 130); g.restore()
    })
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.aniso; return t
  }

  // ---- dice: one draw call a kind, however many there are
  set(kind) {
    if (this.sets[kind]) return this.sets[kind]
    const m = mesh(kind, 4), g = new THREE.BufferGeometry(), max = 40
    g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2)); g.setIndex(m.index)
    const a = {}; for (const [n, s] of [['aBody', 3], ['aSwirl', 3], ['aInk', 3], ['aFx', 4]]) { a[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * s), s); a[n].setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a[n]) }
    const ink = atlas(kind, this.aniso), mat = new THREE.MeshPhysicalMaterial({ roughness: 0.2, bumpMap: ink, bumpScale: -2.2, clearcoat: 0.6, clearcoatRoughness: 0.08 })
    mat.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + RESIN.vHead).replace('#include <begin_vertex>', '#include <begin_vertex>\nvBody = aBody; vSwirl = aSwirl; vInk = aInk; vFx = aFx; vObj = position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + RESIN.fHead)
        .replace('#include <color_fragment>', `vec3 sp = vObj * 2.1 + vFx.x * 17.; float sw = n3(sp + 2.2 * n3(sp * 1.3 + 4.)); sw = smoothstep(.32, .68, sw);
          vec3 body = mix(vBody, vSwirl, sw * .85); body *= .93 + .16 * n3(vObj * 9. + 5.);
          float ink = texture2D(bumpMap, vBumpMapUv).r; ink = smoothstep(.3, .62, ink);
          diffuseColor.rgb = mix(body, vInk, ink) * (1. - .45 * vFx.z);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .5, ink);')
        .replace('#include <emissivemap_fragment>', `float rim = pow(1. - clamp(dot(normalize(vViewPosition), normal), 0., 1.), 2.4);
          totalEmissiveRadiance += body * (.05 + .38 * rim) * (1. - ink) * (1. - vFx.z);            // light that has been through the resin
          totalEmissiveRadiance += vec3(1., .58, .12) * vFx.y * (.02 + .42 * rim) * (1. - ink);        // a bitch glows`)
    }
    const im = new THREE.InstancedMesh(g, mat, max); im.count = 0; im.castShadow = im.receiveShadow = true; im.frustumCulled = false
    this.scene.add(im)
    return (this.sets[kind] = { im, a, list: [] })
  }

  addDie(d, p, q) {
    const S = this.set(d.kind), o = { ...d, p: p.slice(), q: q.slice(), glow: 0, glowTo: 0, dim: 0, dimTo: 0, scale: 1, seed: (d.tint || 0) * 0.137 + S.list.length * 0.31 }
    this.dice.set(d.id, o); S.list.push(o); this.paint(d.kind); return o
  }
  removeDie(id) { const o = this.dice.get(id); if (!o) return; this.dice.delete(id); const S = this.sets[o.kind]; S.list.splice(S.list.indexOf(o), 1); this.paint(o.kind) }
  clear() { for (const id of [...this.dice.keys()]) this.removeDie(id) }
  paint(kind) {
    const S = this.sets[kind]
    S.list.forEach((o, i) => { const [b, s, k] = looks(o.kind, o.tint).map(srgb); S.a.aBody.setXYZ(i, b.r, b.g, b.b); S.a.aSwirl.setXYZ(i, s.r, s.g, s.b); S.a.aInk.setXYZ(i, k.r, k.g, k.b) })
    S.a.aBody.needsUpdate = S.a.aSwirl.needsUpdate = S.a.aInk.needsUpdate = true; S.im.count = S.list.length
  }

  blobs() { // soft dark spots where dice touch the cloth, which a lamp's shadow alone leaves out
    const c = canvas(64, 64, g => { const r = g.createRadialGradient(32, 32, 4, 32, 32, 32); r.addColorStop(0, 'rgba(0,0,0,.72)'); r.addColorStop(0.55, 'rgba(0,0,0,.42)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64) })
    this.touch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), 40)
    this.touch.count = 0; this.touch.frustumCulled = false; this.touch.renderOrder = 1; this.scene.add(this.touch)
    // and a ring of light around a bitch
    const h = canvas(128, 128, g => { const r = g.createRadialGradient(64, 64, 26, 64, 64, 64); r.addColorStop(0, 'rgba(255,196,84,0)'); r.addColorStop(0.18, 'rgba(255,206,104,1)'); r.addColorStop(0.42, 'rgba(255,160,50,.5)'); r.addColorStop(1, 'rgba(255,120,30,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128) }), ht = new THREE.CanvasTexture(h); ht.colorSpace = THREE.SRGBColorSpace
    this.halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), 40)
    this.halo.count = 0; this.halo.frustumCulled = false; this.halo.renderOrder = 2; this.scene.add(this.halo)
  }

  sparks() {
    const N = 260, g = new THREE.BufferGeometry(); this.sp = { N, at: 0, p: new Float32Array(N * 3), v: new Float32Array(N * 3), life: new Float32Array(N), c: new Float32Array(N * 3), any: false }
    this.sp.p.fill(-99); g.setAttribute('position', new THREE.BufferAttribute(this.sp.p, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.sp.c, 3))
    this.sp.o = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.17, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })); this.sp.o.frustumCulled = false; this.sp.o.visible = false; this.scene.add(this.sp.o)
  }
  burst(p, n = 22, colors = ['#ffcf6b', '#ff9d3a', '#fff3df'], push = 7) {
    const S = this.sp
    for (let i = 0; i < n; i++) { const k = S.at = (S.at + 1) % S.N, a = Math.random() * 6.283, s = push * (0.35 + Math.random() * 0.65); S.p.set(p, k * 3); S.v.set([Math.cos(a) * s * 0.7, s * 1.25, Math.sin(a) * s * 0.7], k * 3); S.life[k] = 0.55 + Math.random() * 0.5; const c = srgb(colors[i % colors.length]); S.c.set([c.r, c.g, c.b], k * 3) }
    S.any = S.o.visible = true
  }

  // ---- shelf: where the n-th kept die of this many lies
  slot(i, n) {
    const rows = n <= 7 ? 1 : n <= 16 ? 2 : n <= 27 ? 3 : 4, cols = Math.ceil(n / rows), cell = Math.min((TRAY.w - 0.3) / cols, (SHELF.d - 0.25) / rows, 1.75)
    const r = Math.floor(i / cols), inRow = Math.min(cols, n - r * cols)
    return { x: (i % cols - (inRow - 1) / 2) * cell, z: SHELF.z + (r - (rows - 1) / 2) * cell, cell }
  }
  shelf(n) {
    const m = new THREE.Matrix4()
    for (let i = 0; i < n; i++) { const s = this.slot(i, n), k = s.cell * 0.92; m.makeScale(k, 1, k).setPosition(s.x, SHELF.y + 0.012, s.z); this.dents.setMatrixAt(i, m) }
    this.dents.count = n; this.dents.instanceMatrix.needsUpdate = true
  }

  // ---- camera: the table is fitted into the part of the screen that no panel covers
  size(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); this.fit() }
  fit() {
    const cam = this.camera, { w, h, pad } = this, v = this.view, W = TRAY.w / 2, D = TRAY.d / 2, all = this.frame === 'all'
    const fw = Math.max(60, w - pad.l - pad.r), fh = Math.max(60, h - pad.t - pad.b), z0 = all ? SHELF.z - SHELF.d / 2 - 0.35 : -D + 0.6, z1 = D + (all ? 0.45 : -1), x1 = W + (all ? 0.3 : 0.1)
    const box = []; for (const x of [-x1, x1]) for (const z of [z0, z1]) for (const y of [0, TRAY.wall]) box.push(new THREE.Vector3(x, y, z))
    cam.aspect = w / h; cam.fov = 28; cam.clearViewOffset(); cam.updateProjectionMatrix()
    const c = new THREE.Vector3(0, 0, (z0 + z1) / 2), dir = new THREE.Vector3(Math.sin(v.turn) * Math.cos(v.pitch), Math.sin(v.pitch), Math.cos(v.turn) * Math.cos(v.pitch)), q = new THREE.Vector3()
    let lo = 10, hi = 110, b
    const look = d => { cam.position.copy(c).addScaledVector(dir, d); cam.up.set(0, 0, -1); cam.lookAt(c); cam.updateMatrixWorld(true); b = [9, -9, 9, -9]; for (const p of box) { q.copy(p).project(cam); b[0] = Math.min(b[0], q.x); b[1] = Math.max(b[1], q.x); b[2] = Math.min(b[2], q.y); b[3] = Math.max(b[3], q.y) } }
    for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; look(m); const need = Math.max((b[1] - b[0]) / 2 * w / fw, all ? (b[3] - b[2]) / 2 * h / fh : 0); if (need > 1) lo = m; else hi = m }
    look(hi)
    // slide the picture so that the table's middle sits in the free part
    const px = (pad.l + fw / 2) / w * 2 - 1, py = 1 - (pad.t + fh / 2) / h * 2
    cam.projectionMatrix.elements[8] += (b[0] + b[1]) / 2 - px; cam.projectionMatrix.elements[9] += (b[2] + b[3]) / 2 - py
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
  }

  screen(p, out = {}) { const v = new THREE.Vector3(...p).project(this.camera); out.x = (v.x + 1) / 2 * this.w; out.y = (1 - v.y) / 2 * this.h; return out }
  /** The point of the plane y = `at` under a spot of the screen. */
  under(x, y, at = 0) {
    const a = new THREE.Vector3(x / this.w * 2 - 1, 1 - y / this.h * 2, -1).unproject(this.camera), b = new THREE.Vector3(x / this.w * 2 - 1, 1 - y / this.h * 2, 1).unproject(this.camera), t = (at - a.y) / (b.y - a.y)
    return [a.x + (b.x - a.x) * t, at, a.z + (b.z - a.z) * t]
  }

  /** Moves whatever moves by itself; true while something still does. */
  tick(dt) {
    let busy = false; const e = 1 - Math.exp(-dt * 5.5)
    if (Math.abs(this.goal.pitch - this.view.pitch) > 0.002 || Math.abs(this.goal.turn - this.view.turn) > 0.002) { for (const k of ['pitch', 'turn']) this.view[k] += (this.goal[k] - this.view[k]) * e; this.fit(); busy = true }
    for (const o of this.dice.values()) for (const k of ['glow', 'dim']) { const d = o[k + 'To'] - o[k]; if (Math.abs(d) > 0.004) { o[k] += d * Math.min(1, dt * 9); busy = true } else o[k] = o[k + 'To'] }
    const S = this.sp
    if (S.any) {
      S.any = false
      for (let i = 0; i < S.N; i++) if (S.life[i] > 0) { S.life[i] -= dt; if (S.life[i] <= 0) { S.p[i * 3 + 1] = -99; continue } S.any = true; S.v[i * 3 + 1] -= 24 * dt; for (let k = 0; k < 3; k++) { S.p[i * 3 + k] += S.v[i * 3 + k] * dt; if (S.life[i] < 0.3) S.c[i * 3 + k] *= 1 - dt * 5 } }
      S.o.geometry.attributes.position.needsUpdate = S.o.geometry.attributes.color.needsUpdate = true; S.o.visible = S.any; busy = true
    }
    return busy
  }

  draw() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(); let n = 0, l = 0
    for (const k in this.sets) {
      const S = this.sets[k]
      S.list.forEach((o, i) => {
        m.compose(v.fromArray(o.p), q.fromArray(o.q), s.setScalar(o.size * o.scale)); S.im.setMatrixAt(i, m); S.a.aFx.setXYZW(i, o.seed, o.glow, o.dim, 0)
        const base = o.p[2] < -TRAY.d / 2 - 0.3 ? SHELF.y : 0, up = o.p[1] - base - KINDS[o.kind].inr * o.size * o.scale, r = 2.35 * KINDS[o.kind].inr * o.size * o.scale * (o.kind === 'd4' ? 1.7 : 1) * (1 + up * 0.25), f = Math.max(0, 1 - up / 2.2)
        if (f > 0) {
          m.makeScale(r * f, 1, r * f).setPosition(o.p[0], base + 0.02, o.p[2]); this.touch.setMatrixAt(n++, m)
          if (o.glow > 0.02) { const h = r * 1.75 * f * (0.6 + 0.4 * o.glow) * Math.min(1, o.glow * 2); m.makeScale(h, 1, h).setPosition(o.p[0], base + 0.03, o.p[2]); this.halo.setMatrixAt(l++, m) }
        }
      })
      S.im.instanceMatrix.needsUpdate = S.a.aFx.needsUpdate = true
    }
    this.touch.count = n; this.halo.count = l; this.touch.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true
    this.renderer.render(this.scene, this.camera)
  }
}

function rounded(w, h, r, x = 0, y = 0) {
  const s = new THREE.Shape(), a = x - w / 2, b = y - h / 2
  s.moveTo(a + r, b); s.lineTo(a + w - r, b); s.quadraticCurveTo(a + w, b, a + w, b + r); s.lineTo(a + w, b + h - r); s.quadraticCurveTo(a + w, b + h, a + w - r, b + h); s.lineTo(a + r, b + h); s.quadraticCurveTo(a, b + h, a, b + h - r); s.lineTo(a, b + r); s.quadraticCurveTo(a, b, a + r, b)
  return s
}
function uvByPlace(g, k) { const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let i = 0; i < p.count; i++) { const along = Math.abs(n.getX(i)) > 0.5; u.setXY(i, p.getZ(i) * k, (along ? p.getY(i) : p.getX(i)) * k) } }
export { ORDER }
