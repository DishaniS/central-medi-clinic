import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

export function configure(template, origin) {
  const url = new URL(origin)
  if (
    url.protocol !== 'https:' ||
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.vercel\.app$/i.test(
      url.hostname,
    ) ||
    url.username ||
    url.password ||
    url.port ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    /REPLACE|ACTUAL-BACKEND-PRODUCTION-HOST|localhost/i.test(url.hostname)
  ) {
    throw new Error('Use the actual provider-generated backend HTTPS origin.')
  }
  const result = structuredClone(template)
  if (
    result.rewrites.length !== 3 ||
    result.rewrites[0].source !== '/api/:path*/' ||
    result.rewrites[1].source !== '/api/:path*' ||
    result.rewrites[2].source !== '/:path*' ||
    result.rewrites[2].destination !== '/index.html'
  ) {
    throw new Error('Both API slash variants must precede SPA fallback.')
  }
  for (const rewrite of result.rewrites.slice(0, 2)) {
    rewrite.destination = `${url.origin}/api/:path*/`
  }
  return result
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const template = JSON.parse(
    await readFile(new URL('../vercel.template.json', import.meta.url), 'utf8'),
  )
  const result = configure(template, process.argv[2])
  // Exclusive creation prevents silently replacing a previously reviewed config.
  await writeFile(
    new URL('../vercel.json', import.meta.url),
    JSON.stringify(result, null, 2) + '\n',
    { flag: 'wx' },
  )
  console.log(
    'Created vercel.json; review its backend origin before publication.',
  )
}
