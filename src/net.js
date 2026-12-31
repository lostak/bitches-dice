// The line between phones: small messages through a free relay (Supabase Realtime, the project Kickline uses too).
// Nothing is stored there. The key is a public one, made to be shipped in apps.
import { RealtimeClient } from '@supabase/realtime-js'

const URL = 'wss://whgqvirfdxwnpljnfqnk.supabase.co/realtime/v1'
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndoZ3F2aXJmZHh3bnBsam5mcW5rIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY5OTA2MTMsImV4cCI6MjExMjU2NjYxM30.5aGGmHV4B7Rf48n2eXBR26jPmK-NVl40SsehaXU1_qc'
const HEAL = 9000 // a line that has not come back by itself after this long is thrown away and made new

export class Relay {
  constructor(url = URL) { this.url = url; this.status = 'connecting'; this.onMessage = this.onStatus = null; this.sent = 0 }
  open(code) {
    this.code = code; this.shut = false; this.join()
    this.timer = setInterval(() => { if (this.status !== 'live' && Date.now() - this.since > HEAL) this.join() }, 1500)
    this.wake = () => { if (document.visibilityState === 'visible' && this.status !== 'live' && Date.now() - this.since > 1000) this.join() }
    addEventListener('online', this.wake); document.addEventListener('visibilitychange', this.wake)
  }
  join() {
    this.drop(); this.set('connecting'); this.since = Date.now()
    const client = (this.client = new RealtimeClient(this.url, { params: { apikey: KEY }, heartbeatIntervalMs: 15000 }))
    const ch = (this.ch = client.channel('bitches:' + this.code, { config: { broadcast: { self: false, ack: false } } }))
    ch.on('broadcast', { event: 'm' }, ({ payload }) => { if (ch === this.ch && this.onMessage) this.onMessage(payload) })
    ch.subscribe(s => {
      if (ch !== this.ch) return
      if (s === 'SUBSCRIBED') this.set('live'); else { if (this.status === 'live') this.since = Date.now(); this.set('connecting') }
    })
  }
  set(s) { if (s === this.status) return; this.status = s; if (this.onStatus) this.onStatus(s) }
  send(m) { if (!this.ch || this.status !== 'live') return false; this.sent++; this.ch.send({ type: 'broadcast', event: 'm', payload: m }); return true }
  drop() { const c = this.client; this.client = this.ch = null; if (c) try { c.removeAllChannels(); c.disconnect() } catch { /* gone already */ } }
  close() { clearInterval(this.timer); removeEventListener('online', this.wake); document.removeEventListener('visibilitychange', this.wake); this.status = 'closed'; setTimeout(() => this.drop(), 250) } // the goodbye still has to get out
}
