import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { isAbsolute, join, relative, sep } from 'node:path'
import { distributionPolicy, isSelectedMainline } from './dsh-distribution-policy.mjs'
import { isOnDemandOfficeRelease } from './verify-unbundled-office.mjs'

// Adapt the official Desktop dependency-graph check to our existing HTTP shell
// and pnpm workspace layout. Inspect manifests rather than require.resolve(name):
// ESM-only packages may legitimately have no require export.
export function verifyDependencyClosure(roots, runtimeRoots = roots) {
  const boundaries = runtimeRoots.map(path => realpathSync(path))
  const visited = new Set()
  const failures = []
  function visit(directory, chain) {
    const canonical = realpathSync(directory)
    if (!boundaries.some(root => {
      const child = relative(root, canonical)
      return child === '' || (!isAbsolute(child) && child !== '..' && !child.startsWith('..' + sep))
    })) throw new Error(`Runtime dependency resolves outside the packaged runtime: ${chain} -> ${canonical}`)
    if (visited.has(canonical)) return
    visited.add(canonical)
    const manifest = JSON.parse(readFileSync(join(canonical, 'package.json'), 'utf8'))
    const require = createRequire(join(canonical, 'package.json'))
    const optional = manifest.optionalDependencies ?? {}
    const workspacePeers = Object.fromEntries(Object.entries(manifest.peerDependencies ?? {}).filter(([, range]) => range.startsWith('workspace:')))
    for (const name of Object.keys({ ...manifest.dependencies, ...optional, ...workspacePeers })) {
      const path = (require.resolve.paths(name) ?? []).map(base => join(base, name))
        .find(candidate => existsSync(join(candidate, 'package.json')))
      if (!path) {
        const optionalPeerOnly = !(name in (manifest.dependencies ?? {})) && manifest.peerDependenciesMeta?.[name]?.optional
        if (!(name in optional) && !optionalPeerOnly) failures.push(`${chain} -> ${name}`)
        continue
      }
      visit(path, `${chain} -> ${name}`)
    }
  }
  for (const root of roots) visit(root, root)
  if (failures.length) throw new Error('运行时依赖不完整 / runtime dependencies missing:\n' + failures.join('\n'))
  return { packages: visited.size }
}

export function verifyProductDependencyClosure(dsh, product) {
  const roots = [join(dsh, 'apps/cli')]
  if (isSelectedMainline(product)) roots.push(...distributionPolicy.requiredWorkspaces.map(path => join(dsh, path)))
  if (product) {
    roots.push(join(product, 'bundles/tender-host'), join(product, 'packages/business-core'))
    const office = join(product, 'vendor/dsh-univer-office')
    if (existsSync(office) || !isOnDemandOfficeRelease(product)) roots.push(office)
  }
  return verifyDependencyClosure(roots, [dsh, ...(product ? [product] : [])])
}
