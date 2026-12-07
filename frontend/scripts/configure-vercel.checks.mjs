import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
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
    'https://unit-test-only.vercel.app/api/:path*/',
  )
  assert.equal(result.rewrites[1].destination, result.rewrites[0].destination)
  assert.equal(result.rewrites[2].destination, '/index.html')
  assert.deepEqual(result.headers, template.headers)
  assert.match(JSON.stringify(result.headers), /no-store/)
  assert.match(JSON.stringify(result.headers), /Content-Security-Policy/)
  assert.match(template.rewrites[0].destination, /BACKEND_HOST.invalid/)
})

test('both explicit API slash forms precede SPA without redirects', () => {
  const result = configure(template, 'https://unit-test-only.vercel.app')
  assert.deepEqual(
    result.rewrites.map(({ source }) => source),
    ['/api/:path*/', '/api/:path*', '/:path*'],
  )
  assert.equal('trailingSlash' in result, false)
  assert.equal('redirects' in result, false)
  for (const source of ['/api/:path*/', '/api/:path*']) {
    const headers = result.headers.find(
      (rule) => rule.source === source,
    ).headers
    assert.ok(
      headers.some(
        ({ key, value }) =>
          key === 'Cache-Control' && value === 'private, no-store',
      ),
    )
    assert.ok(
      headers.some(
        ({ key, value }) =>
          key === 'Vercel-CDN-Cache-Control' && value === 'no-store',
      ),
    )
  }
})

test('rejects missing slash form or API rules behind SPA', () => {
  const missing = structuredClone(template)
  missing.rewrites.shift()
  assert.throws(() => configure(missing, 'https://unit-test-only.vercel.app'))
  const reordered = structuredClone(template)
  reordered.rewrites.unshift(reordered.rewrites.pop())
  assert.throws(() => configure(reordered, 'https://unit-test-only.vercel.app'))
})

test('active production routing equals generated configuration', async () => {
  const active = JSON.parse(
    await readFile(new URL('../vercel.json', import.meta.url), 'utf8'),
  )
  assert.deepEqual(
    active,
    configure(template, 'https://backend-eight-lac-nm6zfham0n.vercel.app'),
  )
})

test('CLI refuses to overwrite an existing reviewed active configuration', async () => {
  const active = new URL('../vercel.json', import.meta.url)
  const before = await readFile(active, 'utf8')
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(new URL('./configure-vercel.mjs', import.meta.url)),
      'https://unit-test-only.vercel.app',
    ],
    { encoding: 'utf8' },
  )
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /EEXIST/)
  assert.equal(await readFile(active, 'utf8'), before)
})
