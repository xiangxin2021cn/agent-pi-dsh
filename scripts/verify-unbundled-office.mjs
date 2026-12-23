import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function isOnDemandOfficeRelease(product) {
  if (!product) return false
  const manifest = join(product, 'package.json')
  if (!existsSync(manifest)) return false
  const { version, agentPiProduct } = JSON.parse(readFileSync(manifest, 'utf8'))
  return agentPiProduct?.edition === 'mainline' && ['3.9.3', '3.9.4', '3.9.5', '3.9.6', '3.9.7'].includes(version)
}

// Inspect the distributed trees without following dependency links.
export function assertUnbundledOffice(...roots) {
  const pending = roots.map(root => resolve(root))
  while (pending.length) {
    const dir = pending.pop()
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (/^(?:dsh-univer-office(?:$|@|(?:-[^/]+)?[.]tgz$)|[.]agent-pi-univer-previous$|@univerjs-pro(?:$|[+%]))/i.test(entry.name)) {
        throw new Error('Office on-demand release contains a bundled Office component: ' + path)
      }
      if (entry.isDirectory()) pending.push(path)
    }
  }
}

function main(args = process.argv.slice(2)) {
  if (args.length < 1 || args.length > 2) throw new Error('Usage: verify-unbundled-office.mjs <productRoot> [dshRoot]')
  assertUnbundledOffice(...args)
  process.stdout.write('Office is on demand. Distributed trees contain no bundled Office components.\n')
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main()
