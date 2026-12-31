// whole games by the real buttons, with checks; pictures of the cards
const { chromium } = require('playwright'), assert = require('assert')
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 412, height: 892 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), errs = global.E = []
  p.on('console', m => /error/i.test(m.type()) && !/navigator.vibrate/.test(m.text()) && errs.push(m.text())); p.on('pageerror', e => errs.push(e.stack))
  const boot = async () => { await p.waitForFunction(() => window.__app, null, { timeout: 15000 }); await p.evaluate(() => { window.requestAnimationFrame = () => 0; const A = __app, d = A.scene.draw.bind(A.scene); A.scene.draw = () => {}; window.run = (s, until) => { for (let t = 0; t < s; t += 1 / 60) { A.advance(1 / 60); if (until && until()) break } d() } }) }
  await p.goto('http://localhost:8123/'); await boot()
  const T = s => p.locator(s).innerText(), shot = n => p.screenshot({ path: `/tmp/w-${n}.png` })
  await p.evaluate(() => run(3))
  await p.fill('[data-i="0"]', 'Alex'); await p.fill('[data-i="1"]', 'Samantha-Jo'); await p.click('#addPlayer'); await p.fill('[data-i="2"]', 'Mo')
  // one more 12-sided, no 10-sided
  await p.click('[data-k=d12] [data-d="1"]'); await p.click('[data-k=d10] [data-d="-1"]'); assert.equal(await T('#diceCount'), '15 dice'); await p.click('[data-k=d20] [data-d="1"]'); assert.equal(await T('#diceCount'), '16 dice')
  await p.locator('#setup .scroll').evaluate(e => e.scrollTo(0, 9999)); await p.click('[data-r="1"]'); await p.evaluate(() => run(3)); await shot('setup')
  await p.click('#start'); await p.click('[data-do=shut]'); await p.evaluate(() => run(1))
  let turns = 0; const totals = [0, 0, 0]
  while (true) {
    const who = await p.evaluate(() => __app.g.rows[__app.g.r].who[__app.g.p])
    for (let roll = 0; ; roll++) {
      if (roll % 2) { // flick the dice with a finger
        await p.mouse.move(200, 560); await p.mouse.down(); await p.mouse.move(200, 480, { steps: 3 }); await p.evaluate(() => run(0.5)); await p.mouse.move(230, 300, { steps: 4 }); await p.mouse.up()
      } else { const r = p.locator('#roll'), x = await r.boundingBox(); await p.mouse.move(x.x + 50, x.y + 20); await p.mouse.down(); await p.evaluate(() => run(0.5)); await p.mouse.up() }
      assert.equal(await p.locator('#names button').count(), 0) // no buttons for dice in the air
      const n = await p.evaluate(() => { run(20, () => __app.phase === 'choose'); run(1); return [__app.phase, __app.g.turn.live.length] }); assert.equal(n[0], 'choose')
      // what the picture shows is what the game counts
      assert.ok(await p.evaluate(() => __app.g.turn.live.every(d => __app.table.results()[d.id] === d.value)))
      if (n[1] > 1) assert.ok(await p.locator('#roll').isDisabled())
      if (await p.locator('#tops').isVisible()) await p.click('#tops')
      // and by finger: the best other die (three quarters of the rest, to be quick)
      const at = await p.evaluate(() => { const A = __app; run(0.6); return A.g.turn.live.filter(d => !d.keep).sort((a, b) => b.value - a.value).slice(0, Math.ceil(A.g.turn.live.length * 0.55)).map(d => { const s = A.scene.screen(A.scene.dice.get(d.id).p); return [d.id, s.x, s.y] }) })
      for (const [id, x, y] of at) { await p.touchscreen.tap(x, y); assert.ok(await p.evaluate(id => __app.g.turn.live.find(d => d.id === id).keep, id), 'tap keeps ' + id) }
      if (roll === 0 && turns === 0) { // putting one back
        const s = await p.evaluate(id => { run(1); return __app.scene.screen(__app.scene.dice.get(id).p) }, at[0][0]); await p.touchscreen.tap(s.x, s.y); assert.ok(!await p.evaluate(id => __app.g.turn.live.find(d => d.id === id).keep, at[0][0])); await p.evaluate(id => { run(1); __app.keep(id) }, at[0][0])
        await p.evaluate(() => run(1)); await shot('choose')
      }
      await p.evaluate(() => run(0.5))
      if ((await T('#roll')).startsWith('Done')) break
    }
    const pts = +(await T('#sum')), want = await p.evaluate(() => { const S = { d4: 4, d6: 6, bitch: 6, d8: 8, d10: 10, d12: 12, d20: 20 }, t = __app.g.turn; return [...t.locked, ...t.live].reduce((s, d) => s + S[d.kind] - d.value, 0) })
    assert.equal(pts, want); assert.equal(await p.evaluate(() => __app.g.turn.locked.length + __app.g.turn.live.length), 16)
    totals[who] += pts; turns++
    if (turns === 2) { // closed and opened in the middle of a game
      await p.reload(); await boot(); await p.evaluate(() => run(0.5)); assert.equal(await T('#sum'), String(pts)); assert.equal(await p.evaluate(() => __app.mode), 'play')
    }
    await p.click('#roll'); await p.evaluate(() => run(0.4)); await p.waitForTimeout(350)
    if (turns === 1 || turns === 4) await shot('pass' + turns)
    if (await p.evaluate(() => __app.g.over)) break
    if (turns === 3) { await p.click('[data-do=next]'); await p.evaluate(() => run(1)); await p.click('#menuBtn'); await p.waitForTimeout(350); await shot('menu'); await p.click('[data-mode=high]'); await p.click('[data-mode=low]'); assert.ok(await p.evaluate(() => appBack())); await shot('turn4'); continue }
    await p.click('[data-do=next]'); await p.evaluate(() => run(1))
  }
  await p.evaluate(() => run(0.6)); await shot('over')
  const best = Math.min(...totals), win = ['Alex', 'Samantha-Jo', 'Mo'].filter((_, i) => totals[i] === best); console.log(totals, turns, await T('#card h1'))
  assert.equal(await T('#card h1'), win.length > 1 ? win.join(' and ') + ' tie' : win[0] + ' wins'); assert.equal(await T('#card .big'), String(best)); assert.equal(turns, 6)
  await p.click('[data-do=setup]'); await p.evaluate(() => run(2)); assert.equal(await p.inputValue('[data-i="2"]'), 'Mo'); assert.equal(await p.locator('#resume').isVisible(), false)
  assert.deepEqual(errs, []); console.log('WALK OK'); await b.close()
})().catch(e => { console.log('FAILED', e.stack, global.E); process.exit(1) })
