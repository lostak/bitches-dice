// node build.mjs: everything the app needs, in www/ (three.js and the physics engine bundled into one file, no network needed)
import { build } from 'esbuild'
import { cpSync, mkdirSync, rmSync } from 'node:fs'
rmSync('www', { recursive: true, force: true }); mkdirSync('www')
await build({ entryPoints: ['src/main.js'], bundle: true, minify: true, format: 'iife', target: 'chrome90', outfile: 'www/app.js', legalComments: 'none' })
cpSync('index.html', 'www/index.html'); cpSync('src/app.css', 'www/app.css')
cpSync('node_modules/@fontsource/shrikhand/files/shrikhand-latin-400-normal.woff2', 'www/shrikhand.woff2')
cpSync('node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2', 'www/figtree.woff2')
