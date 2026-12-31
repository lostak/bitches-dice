// A stand-in for the online relay, speaking its language (Phoenix channels, version 2) as far as the app uses it: join,
// heartbeat, broadcast. So browser tests run the app's real line without the internet. node test/relay.mjs [port]
import { WebSocketServer } from 'ws'
export function relay(port) {
  const server = new WebSocketServer({ port }), rooms = new Map(), stats = { messages: 0 }
  server.on('connection', ws => {
    ws.binaryType = 'arraybuffer'; const mine = new Map(), reply = (j, r, t, response = {}) => ws.send(JSON.stringify([j, r, t, 'phx_reply', { status: 'ok', response }]))
    ws.on('message', (data, bin) => {
      if (bin) { // a broadcast: kind 3, five lengths, the encoding, then the parts
        const u = new Uint8Array(data), d = new TextDecoder(), [, j, r, t, e, m] = u; let o = 7; const cut = n => d.decode(u.subarray(o, (o += n))); cut(j); cut(r); const topic = cut(t), event = cut(e); cut(m)
        const body = u.subarray(o), T = new TextEncoder().encode(topic), E = new TextEncoder().encode(event), out = new Uint8Array(5 + T.length + E.length + body.length); out.set([4, T.length, E.length, 0, u[6]]); out.set(T, 5); out.set(E, 5 + T.length); out.set(body, 5 + T.length + E.length)
        stats.messages++; for (const o of rooms.get(topic) || []) if (o !== ws && o.readyState === 1) { stats.messages++; o.send(out) }
        return
      }
      const [j, r, topic, event, payload] = JSON.parse(new TextDecoder().decode(data))
      if (event === 'phx_join') { if (!rooms.has(topic)) rooms.set(topic, new Set()); rooms.get(topic).add(ws); mine.set(topic, 1); reply(j, r, topic, { postgres_changes: [] }) }
      else if (event === 'phx_leave') { rooms.get(topic)?.delete(ws); reply(j, r, topic) }
      else if (event === 'heartbeat') reply(null, r, 'phoenix')
      else if (event === 'broadcast') { stats.messages++; for (const o of rooms.get(topic) || []) if (o !== ws && o.readyState === 1) { stats.messages++; o.send(JSON.stringify([null, null, topic, 'broadcast', payload])) } }
    })
    ws.on('close', () => { for (const t of mine.keys()) rooms.get(t)?.delete(ws) })
  })
  return { server, stats, rooms }
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) relay(+process.argv[2] || 8124)
