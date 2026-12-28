// other screens: small phone, big letters, landscape, tablet; looks for words cut or off the screen
const { chromium } = require('playwright'), [, , name, w, h, fs] = process.argv
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true })
  await p.addInitScript(fs => { window.BitchesApp = { load: () => '', save: () => {}, fontScale: () => fs }; document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.setProperty('--nat-t', '40px'); document.documentElement.style.setProperty('--nat-b', '24px') }) }, +fs)
  await p.goto('http://localhost:8123/'); await p.waitForFunction(() => window.__app, null, { timeout: 25000 })
  await p.evaluate(() => { window.requestAnimationFrame = () => 0; const A = __app, d = A.scene.draw.bind(A.scene); A.scene.draw = () => {}; window.run = (s, until) => { for (let t = 0; t < s; t += 1 / 60) { A.advance(1 / 60); if (until && until()) break } d() } })
  const cut = async where => { const bad = await p.evaluate(() => [...document.querySelectorAll('button,b,p,span,h1,h2,output,td,small')].filter(e => { if (!e.offsetParent || e.closest('#names')) return false; const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > innerWidth + 1 || e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline') }).map(e => e.textContent.slice(0, 40))); if (bad.length) console.log(name, where, 'CUT:', bad) }
  await p.evaluate(() => run(2.5)); await cut('setup'); await p.screenshot({ path: `/tmp/q-${name}-1.png` })
  await p.fill('[data-i="0"]', 'Bartholomew Featherstone'); await p.click('#start'); await p.waitForTimeout(350); await cut('how'); await p.click('[data-do=shut]')
  await p.evaluate(() => { run(1.2); __app.pickUp('button'); run(0.45); __app.letGo(); run(12, () => __app.phase === 'choose'); run(1.6) }); await p.waitForTimeout(1200); await cut('choose'); await p.screenshot({ path: `/tmp/q-${name}-2.png` })
  // bars: words and buttons stay clear of them
  console.log(name, await p.evaluate(() => { const t = document.getElementById('name').getBoundingClientRect().top, r = document.getElementById('roll').getBoundingClientRect(); const sh = __app.scene.screen([0, 0.8, -12.5]).y, hd = document.getElementById('hud').getBoundingClientRect().bottom; return [t >= 40, r.bottom <= innerHeight - 24, Math.round(sh), Math.round(hd)].join(' ') }))
  await p.evaluate(() => { while (__app.g.turn.live.some(d => !d.keep)) __app.keep(__app.g.turn.live.find(d => !d.keep).id); run(1) }); await p.click('#roll'); await p.waitForTimeout(400); await cut('pass'); await p.screenshot({ path: `/tmp/q-${name}-3.png` })
  await b.close()
})().catch(e => { console.log(name, 'FAILED', e.message.slice(0, 300)); process.exit(1) })
