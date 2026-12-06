import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { configure } from './configure-vercel.mjs'

const template = JSON.parse(
  await readFile(new URL('../vercel.template.json', import.meta.url), 'utf8'),
)
test('rejects unsafe and placeholder origins', () => {
  for (const value of [
    'http://localhost:19001',
    'https://BACKEND_HOST.invalid',
    'https://replace.vercel.app',
    'https://x.vercel.app/path',
    'https://u:p@x.vercel.app',
    'https://x.vercel.app?x=1',
    'https://x.vercel.app:4433',
    'https://x.vercel.app.evil.invalid',
    'https://.vercel.app',
    'https://bad_name.vercel.app',
  ])
    assert.throws(() => configure(template, value))
})
test('keeps API first, same path, SPA, no-store and CSP', () => {
  assert.match(
    configure(template, 'https://clinic-backend.vercel.app').rewrites[0]
      .destination,
    /^https:\/\/clinic-backend\.vercel\.app\/api\//,
  )
  const result = configure(template, 'https://unit-test-only.vercel.app')
  assert.equal(
    result.rewrites[0].destination,
    'https://unit-test-only.vercel.app/api/:path*',
  )
  assert.equal(result.rewrites[1].destination, '/index.html')
  assert.deepEqual(result.headers, template.headers)
  assert.match(JSON.stringify(result.headers), /no-store/)
  assert.match(JSON.stringify(result.headers), /Content-Security-Policy/)
  assert.match(template.rewrites[0].destination, /BACKEND_HOST.invalid/)
})
