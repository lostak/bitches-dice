import { createServer } from 'node:http'; import { readFileSync, existsSync } from 'node:fs'
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2' }, root = new URL('../www/', import.meta.url).pathname
createServer((q, r) => { const f = root + (q.url.split('?')[0].slice(1) || 'index.html'); if (!existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); r.end(readFileSync(f)) }).listen(8123)
