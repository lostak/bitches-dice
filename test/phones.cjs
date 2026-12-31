// Three phones, two of them with one player and one with two, play a whole game by the real buttons over a stand-in relay:
// the same dice, numbers and points everywhere, a line that breaks, an app that is closed, a player who leaves.
// WEBKIT=1: the third phone is Safari's engine, as on an iPhone.
// node test/phones.cjs [folder for pictures]     needs test/serve.mjs and test/relay.mjs running
const { chromium, webkit } = require('playwright'), assert = require('assert'), out = process.argv[2] || '/tmp', SIDES = { d4: 4, d6: 6, bitch: 6, d8: 8, d10: 10, d12: 12, d20: 20 }, errs = []
;(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const open = async (name, ctx) => {
    ctx ||= await b.newContext({ viewport: { width: 412, height: 892 }, hasTouch: true, isMobile: true })
    const p = await ctx.newPage(); p.nick = name; p.ctx_ = ctx; p.on('console', m => m.type() === 'error' && !/WebSocket|ERR_|navigator.vibrate/.test(m.text()) && errs.push(name + ': ' + m.text())); p.on('pageerror', e => errs.push(name + ': ' + e.stack))
    // time runs by the clock, pictures are drawn only now and then: three software-drawn 3D tables would crawl
    await p.addInitScript(() => { localStorage.setItem('bitches.relay', 'ws://127.0.0.1:8124/realtime/v1'); let last = 0; const q = []; window.requestAnimationFrame = f => { q.push(f); return q.length }; setInterval(() => { const l = q.splice(0); last = performance.now(); for (const f of l) f(last) }, 33) })
    await p.goto('http://localhost:8123/' + (p.hash || '')); await p.waitForFunction(() => window.__app, null, { timeout: 30000 }); await p.evaluate(() => { const s = __app.scene, d = s.draw.bind(s); s.draw = () => {}; window.paint = d }); return p
  }
  const T = (p, s) => p.locator(s).innerText(), shot = async (p, n) => { await p.evaluate(() => paint()); await p.screenshot({ path: `${out}/p-${n}.png` }) }
  const state = p => p.evaluate(() => { const r = __app.room, S = r && r.S; return S && { v: S.v, e: S.e, on: S.on, g: S.g, mine: r.mine(), up: r.up } }), until = (p, f, a, ms = 30000) => p.waitForFunction(f, a, { timeout: ms, polling: 50 }).catch(async e => { console.log(p.nick, 'waited in vain for', String(f), await p.evaluate(() => [__app.mode, __app.phase, __app.open && __app.open.name, !!__app.film, JSON.stringify(__app.room && __app.room.S).slice(0, 700)])); await shot(p, 'stuck-' + p.nick); throw e })
  const synced = async ps => { for (let i = 0; i < 100; i++) { const l = await Promise.all(ps.map(state)); if (l.every(x => x && l[0] && JSON.stringify([x.v, x.g]) === JSON.stringify([l[0].v, l[0].g]))) return l[0]; await ps[0].waitForTimeout(100) } assert.fail('the phones do not agree') }

  // ---- a room: one starts it, one types the code, one opens the link
  const A = await open('A'), B = await open('B')
  await A.locator('#several').click(); await A.locator('[data-do=host]').click(); assert.equal(await A.locator('.card .qr').count(), 0, 'a name first')
  await A.fill('[data-n="0"]', 'Alex'); await shot(A, 'join'); await A.locator('[data-do=host]').click(); await until(A, () => __app.room.up); const code = await T(A, '.code'); assert.match(code, /^[B-Z]{5}$/); assert.ok(await A.locator('[data-do=begin]').isDisabled())
  await B.locator('#several').click(); await B.fill('[data-n="0"]', 'Bea <b>'); await B.locator('[data-do=moreName]').click(); await B.fill('[data-n="1"]', 'Ben'); await B.fill('#code', 'abc'); await B.locator('[data-do=join]').click(); assert.ok(await B.locator('.bad').isVisible())
  await B.fill('#code', code.toLowerCase()); await B.locator('[data-do=join]').click(); await until(B, () => __app.open && __app.open.name === 'lobby')
  const ctx = await (process.env.WEBKIT ? await webkit.launch() : b).newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true }), C0 = await ctx.newPage(); await C0.close(); let C = await open('C', ctx); await C.evaluate(c => { location.hash = c }, code); await until(C, () => __app.open && __app.open.name === 'join'); assert.equal(await C.inputValue('#code'), code); await C.fill('[data-n="0"]', 'Cy'); await C.locator('[data-do=join]').click()
  await until(A, () => __app.room.S.phones.length === 3); await synced([A, B, C]); assert.match(await T(A, '[data-do=begin]'), /Play with 4/); assert.equal(await C.locator('[data-do=begin]').count(), 0)
  // the first phone picks the dice, the third changes its name; the others see it
  await A.locator('[data-do=edit]').click(); await A.locator('#presets button', { hasText: 'Quick 8' }).click(); await A.locator('#toRoom').click(); await C.locator('[data-do=edit]').click(); assert.ok(!await C.locator('#kinds').isVisible()); await C.fill('[data-i="0"]', 'Cyd'); await C.locator('#toRoom').click()
  await until(B, () => /8 dice/.test(document.getElementById('card').innerText) && /Cyd/.test(document.getElementById('card').innerText)); await until(C, () => __app.open && __app.open.name === 'lobby' && /Cyd/.test(document.getElementById('card').innerText)); await A.waitForTimeout(500); await shot(A, 'lobby-first'); await shot(C, 'lobby-other')
  await A.locator('[data-do=begin]').click(); const all = [A, B, C]; for (const p of all) { await until(p, () => __app.mode === 'play'); if (await p.locator('#card ol').count()) await p.locator('[data-do=shut]').click() }

  // ---- whole turns by hand
  const names = ['Alex', 'Bea <b>', 'Ben', 'Cyd'], phone = [A, B, B, () => C], at = i => (typeof phone[i] === 'function' ? phone[i]() : phone[i]), pts = {}
  const roll = async (p, others) => {
    const r = p.locator('#roll'); await until(p, () => !__app.room.mine() || (!__app.open && !document.getElementById('roll').disabled)); await p.waitForTimeout(120); const x = await r.boundingBox(), n0 = await p.evaluate(() => __app.g.turn.rolls)
    await p.mouse.move(x.x + 40, x.y + 20); await p.mouse.down(); await p.waitForTimeout(500); await p.mouse.up()
    let saw = null; if (others) { await until(others[0], () => __app.film && __app.film.t > 0.7); if (others.shoot) await shot(others[0], 'watching'); saw = await others[0].evaluate(() => [...__app.scene.dice.values()].map(o => o.p[1])); assert.ok(saw.some(y => y > 1.2), 'dice in the air on the other phone too'); assert.ok(!await others[0].locator('#roll').isVisible()) }
    await until(p, n => __app.phase === 'choose' && __app.g.turn.rolls > n, n0)
    if (others) for (const o of others) { await until(o, n => __app.phase === 'choose' && !__app.film && __app.g.turn.rolls > n, n0); await o.waitForTimeout(700) }
    if (others) { // the picture itself: every die lies on the same number in the same place
      const look = q => q.evaluate(() => Object.fromEntries(__app.g.turn.live.filter(d => !d.keep).map(d => { const o = __app.scene.dice.get(d.id); return [d.id, [d.value, ...o.p.map(v => +v.toFixed(1)), ...o.q.map(v => +v.toFixed(1))]] }))), want = await look(p); for (const o of others) { const got = await look(o); for (const id in want) assert.ok(want[id].every((v, i) => Math.abs(v - got[id][i]) < 0.21), `${o.nick} ${id}: ${want[id]} / ${got[id]}`) }
    }
  }
  const turn = async (i, others, big) => {
    const p = at(i); await until(p, i => __app.room.mine() && __app.g.rows[__app.g.r].who[__app.g.p] === i, i); if (await p.evaluate(() => !!__app.open)) { assert.match(await T(p, '#card .main'), new RegExp(names[i].replace(/[<>]/g, '.'))); await p.locator('[data-do=next]').click() }
    for (let k = 0; ; k++) {
      await roll(p, k < big ? others : null)
      await p.evaluate(() => { const l = __app.g.turn.live.filter(d => !d.keep).sort((a, b) => b.value - a.value); for (const d of l.slice(0, Math.ceil(l.length * 0.6))) __app.keep(d.id) }); await p.waitForTimeout(250)
      if (k < big && others) { const kept = await p.evaluate(() => __app.g.turn.live.filter(d => d.keep).map(d => d.id).join()); for (const o of others) { await until(o, k => __app.g.turn && __app.g.turn.live && __app.g.turn.live.filter(d => d.keep).map(d => d.id).join() === k, kept); assert.equal(await T(o, '#sum'), await T(p, '#sum')); assert.equal(await T(o, '#name'), names[i]) } if (others.shoot) { await others[0].waitForTimeout(500); await shot(others[0], 'chosen') } }
      if ((await T(p, '#roll')).startsWith('Done')) break
    }
    pts[i] = await p.evaluate(S => { const t = __app.g.turn; return [...t.locked, ...t.live].reduce((s, d) => s + S[d.kind] - d.value, 0) }, SIDES); assert.equal(+(await T(p, '#sum')), pts[i])
    await p.locator('#roll').click(); await p.waitForTimeout(200); return p
  }
  const w = [B, C]; w.shoot = true; await turn(0, w, 2); await shot(A, 'done')
  await until(C, n => document.getElementById('hint').textContent.includes(n), 'Alex: ' + pts[0]); await until(B, () => __app.open && __app.open.name === 'next'); await shot(B, 'yourturn'); if (await A.evaluate(() => !!__app.open)) await A.locator('[data-do=next]').click()
  await until(A, () => [...__app.scene.dice.values()].every(o => o.p[2] > -7 && o.scale === 1)) // the dice are back in the tray for the next player
  // somebody claps
  await C.locator('#react button').first().click(); await until(A, () => /👏/.test(document.getElementById('bubbles').textContent) && /Cyd/.test(document.getElementById('bubbles').textContent)); await shot(A, 'bubble')
  // B rolls with the line cut: nothing is lost, and the others catch up
  await until(B, () => __app.room.mine()); if (await B.evaluate(() => !!__app.open)) await B.locator('[data-do=next]').click(); await B.ctx_.setOffline(true); await B.evaluate(() => { const r = __app.room.relay; r.join_ = r.join; r.join = () => {}; r.drop(); r.set('connecting') }); await until(B, () => /No connection/.test(document.getElementById('sub').textContent)); await shot(B, 'noline')
  await turn(1, null, 0); assert.equal((await state(A)).g.p, 1); await B.ctx_.setOffline(false); await B.evaluate(() => { const r = __app.room.relay; r.join = r.join_; r.join() }); await until(B, () => __app.room.up); let S = await synced(all); assert.equal(S.g.rows[0].points[1], pts[1])
  // same phone, next player
  assert.match(await T(B, '#card .main'), /Pass to Ben/); await B.locator('[data-do=next]').click(); const w2 = [A]; await turn(2, w2, 1)
  // C is closed in the middle of a roll and opened again: back at the same table
  await until(C, () => __app.room.mine()); await C.locator('[data-do=next]').click(); await roll(C, [A]); await C.close(); C = await open('C', ctx); await until(C, () => __app.mode === 'play' && __app.phase === 'choose' && __app.room.mine()); S = await synced([A, B, C]); await C.evaluate(() => __app.keep(__app.g.turn.live[0].id)); await turnRest(C, 3)
  async function turnRest(p, i) { while (true) { await p.evaluate(() => { for (const d of [...__app.g.turn.live]) if (!d.keep) __app.keep(d.id) }); await p.waitForTimeout(100); if ((await T(p, '#roll')).startsWith('Done')) break; await roll(p, null) } pts[i] = +(await T(p, '#sum')); await p.locator('#roll').click() }
  for (const p of [A, B, C]) await until(p, () => __app.open && __app.open.name === 'over'); S = await synced([A, B, C]); for (const i in pts) assert.equal(S.g.rows[0].points[i], pts[i])
  const best = Math.min(...Object.values(pts)), win = names.filter((_, i) => pts[i] === best), title = win.length > 1 ? win.join(' and ') + ' tie' : win[0] + ' wins'; for (const p of [A, B, C]) assert.equal(await T(p, '#card h1'), title); await B.waitForTimeout(400); await shot(A, 'over-first'); await shot(B, 'over-other'); console.log(JSON.stringify(pts), title)

  // ---- the first phone leaves for good: the next one leads, plays again, and rolls for a phone out of reach
  await A.locator('[data-do=setup],[data-do=lobby]').first().click(); await until(B, () => __app.open && __app.open.name === 'lobby'); await A.locator('[data-do=quit]').click(); assert.equal(await A.evaluate(() => __app.room), null); await until(B, () => /Play with 3/.test(document.getElementById('card').innerText)); await B.locator('[data-do=begin]').click()
  await until(C, () => __app.mode === 'play' && __app.g.names.length === 3); if (await B.evaluate(() => !!__app.open)) await B.locator('#card .main').click(); names.shift(); phone.shift(); await turn(0, [C], 1); await B.locator('[data-do=next]').click(); await turn(1, null, 0); if (await B.evaluate(() => __app.open && __app.open.name === 'next')) await B.locator('[data-do=next]').click()
  await C.close(); await until(B, () => /out of reach/.test(document.getElementById('hint').textContent), null, 40000); assert.equal(await T(B, '#roll'), 'Roll for Cyd'); await shot(B, 'outofreach'); await B.locator('#roll').click(); await until(B, () => __app.room.mine() && /Roll all 8/.test(document.getElementById('roll').textContent)); await roll(B, null); await turnRest(B, 2); await until(B, () => __app.open && __app.open.name === 'over')
  C = await open('C', ctx); await until(C, () => __app.open && __app.open.name === 'over'); await synced([B, C]); await C.locator('[data-do=quit]').click(); assert.ok(await C.locator('#several').isVisible()); assert.equal(await C.evaluate(() => __app.me.room), null)
  // a code nobody has
  await C.locator('#several').click(); await C.fill('#code', code === 'BBBBB' ? 'CCCCC' : 'BBBBB'); await C.locator('[data-do=join]').click(); await until(C, () => /No room/.test(document.getElementById('card').innerText), null, 15000); await shot(C, 'noroom')
  assert.deepEqual(errs, []); console.log('PHONES OK'); process.exit(0)
})().catch(e => { console.log('FAILED', e.stack, errs.slice(0, 5)); process.exit(1) })
