import { WORKBENCH_PLUGIN_DEFAULTS, workbenchPluginDefaults } from './workbench-plugin-defaults.mjs'
import {
  copyFileSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { migrateSettings017 } from './migrate-settings-017.mjs'
import { repairDeepSeekModelCapacities, ensureDeepSeekOfficialModel, migrateDeepSeekDefault } from './deepseek-model-capacities.mjs'
import { removeProductParallelCap } from './heal-agent-loop-settings.mjs'
import { migrateLegacyAgentPresetSessions } from './migrate-legacy-agent-preset-sessions.mjs'
import { backupScheduleV1 } from './backup-schedule-v1.mjs'
import { repairProfessionalDepthSessions } from './repair-professional-depth-sessions.mjs'
import {
  removeMissingProductUniverDependency,
  UNIVER_OFFICE_NAME,
} from './univer-profile-migration.mjs'
import { patchUniverForDshAlpha1 } from './patch-univer-alpha1.mjs'
import { syncManagedUniverSkills } from './univer-skill-sync.mjs'
import { prepareKnownPluginCompatibility, inspectKnownPluginCompatibility, CLAUDE_CODE_PACKAGE, DSH_EMAIL_PACKAGE, VOICE_INPUT_PACKAGE, NATIVE_CUA_PACKAGE, MACOS_CUA_PACKAGE } from '../vendor/dshmarket/compatibility.js'
import { PRODUCT_PRESETS, shippedPresetPlugins, writePresetBundle } from './preset-bundle-017.mjs'
import { writeMacOSIntelCapabilities } from './macos-intel-capabilities.mjs'
import { retireCodexInText } from './enable-desktop-codex.mjs'
import { migrateProfilePnpm } from './migrate-profile-pnpm.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dsh = process.env.DSH_CHECKOUT || join(root, 'vendor/deepseek-harness')
const home = process.env.DSH_HOME || join(root, '.dsh-home')
const injectorDir = join(root, 'vendor/dsh-super-injector')
const agentPiCompactionDir = join(root, 'bundles/agent-pi-compaction')
const bundledUniver = join(root, 'vendor/dsh-univer-office')
const bundledAnysearch = join(root, 'vendor/anysearch-dsh')
const stageMacRuntime = process.argv[2] === '--stage-macos-bundle'
if (process.argv.length !== (stageMacRuntime ? 3 : 2)) throw new Error('Unsupported profile initializer arguments')
if (stageMacRuntime && process.platform !== 'darwin') throw new Error('macOS profile staging requires a macOS host')
const packagedLayout = basename(root) === 'product' && resolve(dsh) === join(dirname(root), 'deepseek-harness')
// The sealed Mac release workflow copies this helper alongside the initializer.
const macLinksUrl = new URL('./mac-bundled-profile-links.mjs', import.meta.url)
const sealedMacLayout = packagedLayout && process.env.AGENT_PI_SKIP_UNIVER_INSTALL === '1' && existsSync(macLinksUrl)
const macLinkModule = process.platform === 'darwin' && (stageMacRuntime || sealedMacLayout)
  ? await import(macLinksUrl.href) : null
const macRuntimeLinks = macLinkModule?.macBundledProfileLinks({ productRoot: root, dshRoot: dsh, home, stage: stageMacRuntime })
if (stageMacRuntime) {
  macLinkModule.sealMacDshLinks(dsh)
  embedInjectorInDshCli()
  wireAgentPiCompactionRuntimeDeps(agentPiCompactionDir)
  wireUniverPeerDependencies(bundledUniver)
  if (existsSync(join(bundledUniver, 'package.json'))) patchUniverForDshAlpha1({ pluginRoot: bundledUniver })
  wireAnysearchPeers(bundledAnysearch)
  wireBundledMarket()
  process.exit(0)
}
const { evaluatePluginCompatibility, readProfileVersionExemptions } = await import(
  pathToFileURL(join(dsh, 'packages/boot/app-boot/lib/index.js')).href
)
backupScheduleV1(home)
const profileDir = join(home, 'profiles/tender')
const manifestPath = join(profileDir, 'package.json')
const routerPresetSrc = join(root, 'vendor/dsh-router-standard/preset')
const routerPresetDest = join(home, '.agent-presets/router-standard')
const systemPresetRoot = join(home, '.agent-pi-presets')
const systemPresetIds = ['standard', 'ptc', 'minimal', 'cordis']
const presetYaml = createRequire(join(dsh, 'packages/settings/settings/package.json'))('yaml')
const { OPTIONAL_BUNDLES } = createRequire(realpathSync(join(dsh, 'packages/boot/app-boot/package.json')))('@deepseek-ai/dsh-official-bundles')

const INJECTOR_NAME = '@dsh-external/dsh-super-injector'
const GENUI_NAME = '@omdsh-dev/dsh-genui'
const ANYSEARCH_NAME = '@anysearch/anysearch-dsh'
const UNIVER_NAME = UNIVER_OFFICE_NAME
const WEB_FETCH_HTTP = '@deepseek-ai/dsh-web-fetch-http'
import { TEAM_BUNDLES, retireLegacyTeamLinks } from './agent-teams-profile.mjs'
const pluginRecovery = process.env.AGENT_PI_PLUGIN_RECOVERY === '1'
const teamsEnabled = !pluginRecovery && process.env.AGENT_PI_AGENT_TEAMS === '1'
const OAR_SUBAGENT = '@deepseek-ai/dsh-experimental-subagent-oar'
const OAR_TOOL = '@deepseek-ai/dsh-experimental-tool-subagent-oar'
const AGENT_PI_COMPACTION = 'dsh-agent-pi-compaction'
const DSH_IM_NAME = '@xmanrui/dsh-im'
const workbenchSeedPath = join(profileDir, '.agent-pi-workbench-defaults.json')
const priorManifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {}
const workbenchPriorDeps = priorManifest.dependencies || {}
const workbenchSeeded = existsSync(workbenchSeedPath) ? JSON.parse(readFileSync(workbenchSeedPath, 'utf8')) : []
const workbenchDefaults = workbenchPluginDefaults(workbenchPriorDeps, workbenchSeeded)
const UNLIMITED_EFFORT = 'dsh-unlimited-effort'
const bundledUnlimited = join(root, 'vendor', UNLIMITED_EFFORT)
const priorUnlimited = workbenchPriorDeps[UNLIMITED_EFFORT]
const hasBundledUnlimited = existsSync(join(bundledUnlimited, 'package.json'))
const seedUnlimited = hasBundledUnlimited && !pluginRecovery && !priorUnlimited && !workbenchSeeded.includes(UNLIMITED_EFFORT)
const priorBundles = priorManifest.dsh?.profile?.bundles
const enableUnlimited = seedUnlimited || (priorUnlimited && (!Array.isArray(priorBundles) || priorBundles.includes(UNLIMITED_EFFORT)))
const bundles = [
  '@deepseek-ai/dsh-base',
  '@deepseek-ai/dsh-web-app',
  PRODUCT_PRESETS,
  INJECTOR_NAME,
  'dsh-tender-host',
  ...workbenchDefaults.map(([name]) => name),
  'dsh-tender-web',
  'dshmarket',
  ANYSEARCH_NAME,
]

function findDshPackage(names) {
  const bases = [
    join(dsh, 'apps/cli/node_modules'),
    join(dsh, 'node_modules'),
    join(dsh, 'packages/core/tools/node_modules'),
    join(dsh, 'vendor'),
  ]
  for (const name of names) {
    const extraByName = {
      '@deepseek-ai/schemastery': [join(dsh, 'vendor/schemastery')],
      schemastery: [join(dsh, 'vendor/schemastery')],
      '@deepseek-ai/dsh-credentials': [join(dsh, 'packages/credentials/credentials')],
      '@deepseek-ai/dsh-web': [join(dsh, 'packages/web/web')],
      '@deepseek-ai/dsh-tool-web': [join(dsh, 'packages/web/tool-web')],
      '@deepseek-ai/dsh-system-prompt': [join(dsh, 'packages/core/system-prompt')],
      '@deepseek-ai/dsh-typert-protocol': [join(dsh, 'packages/typert/protocol')],
      '@deepseek-ai/dsh-attachment': [join(dsh, 'packages/attachment/attachment')],
      '@deepseek-ai/dsh-host-webserver': [join(dsh, 'packages/host/webserver')],
      '@deepseek-ai/dsh-session': [join(dsh, 'packages/core/session')],
      '@deepseek-ai/dsh-sandbox': [join(dsh, 'packages/sandbox/sandbox')],
      '@deepseek-ai/dsh-compaction-basic': [join(dsh, 'packages/compaction/compaction-basic')],
      '@deepseek-ai/dsh-skill': [join(dsh, 'packages/skill/skill')],
    }
    const extra = extraByName[name] ?? []
    const candidates = [
      ...bases.map((base) => join(base, name)),
      ...extra,
    ]
    for (const candidate of candidates) {
      if (existsSync(join(candidate, 'package.json'))) {
        try {
          return realpathSync(candidate)
        } catch {
          return candidate
        }
      }
    }
  }
  return null
}

function wireAgentPiCompactionRuntimeDeps(targetDir) {
  const deps = {
    '@deepseek-ai/dsh-compaction-basic': ['@deepseek-ai/dsh-compaction-basic'],
    '@deepseek-ai/dsh-llm': ['@deepseek-ai/dsh-llm'],
    '@deepseek-ai/schemastery': ['@deepseek-ai/schemastery'],
  }
  for (const [destName, names] of Object.entries(deps)) {
    const source = findDshPackage(names)
    if (!source) throw new Error(`Agent Pi compaction cannot resolve ${destName} under ${dsh}`)
    ensureJunction(source, join(targetDir, 'node_modules', ...destName.split('/')))
  }
}

function wireInjectorRuntimeDeps(targetDir) {
  const deps = {
    '@deepseek-ai/dsh-tools': ['@deepseek-ai/dsh-tools'],
    '@deepseek-ai/dsh-llm': ['@deepseek-ai/dsh-llm'],
    schemastery: ['schemastery', '@deepseek-ai/schemastery'],
    cordis: ['cordis', '@deepseek-ai/cordis'],
  }
  for (const [destName, names] of Object.entries(deps)) {
    const source = findDshPackage(names)
    if (!source) {
      throw new Error(`injector cannot resolve ${destName} under ${dsh}`)
    }
    ensureJunction(source, join(targetDir, 'node_modules', destName))
  }
}

function embedInjectorInDshCli() {
  if (!existsSync(join(injectorDir, 'lib/index.js'))) {
    throw new Error(`injector missing at ${injectorDir}`)
  }
  const bundledPath = join(dsh, 'apps/cli/node_modules/@dsh-external/dsh-super-injector')
  const checked = macRuntimeLinks?.destination(bundledPath)
  const dest = checked?.path ?? bundledPath
  if (checked && !checked.bundled) throw new Error('Embedded injector escaped the macOS runtime')
  if (checked && !stageMacRuntime) {
    if (!lstatSync(dest, { throwIfNoEntry: false })?.isDirectory() || !existsSync(join(dest, 'lib/index.js'))) {
      throw new Error('Missing sealed macOS embedded injector')
    }
    wireInjectorRuntimeDeps(dest)
    return dest
  }
  mkdirSync(dirname(dest), { recursive: true })
  if (lstatSync(dest, { throwIfNoEntry: false })) rmSync(dest, { recursive: true, force: true })
  cpSync(injectorDir, dest, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      const normalized = src.replace(/\\/g, '/').toLowerCase()
      return !normalized.includes('/node_modules/') && !normalized.endsWith('.map')
    },
  })
  wireInjectorRuntimeDeps(dest)
  return dest
}

const embeddedInjector = embedInjectorInDshCli()
wireAgentPiCompactionRuntimeDeps(agentPiCompactionDir)

const localPlugins = [
  ...workbenchDefaults.map(([name, dir]) => ({ name, dir: join(root, 'bundles', dir) })),
  { name: 'dsh-tender-host', dir: join(root, 'bundles/tender-host') },
  { name: '@deepseek-ai/dsh-tool-session-query', dir: join(dsh, 'packages/experimental/tool-session-query') },
  { name: 'dsh-tender-web', dir: join(root, 'bundles/tender-web') },
  { name: AGENT_PI_COMPACTION, dir: agentPiCompactionDir },
  { name: OAR_SUBAGENT, dir: join(dsh, 'packages/experimental/subagent-oar') },
  { name: OAR_TOOL, dir: join(dsh, 'packages/experimental/tool-subagent-oar') },
  { name: INJECTOR_NAME, dir: embeddedInjector },
  // Vendored npm tarball of the community plugin market (offline preinstall;
  // the market updates itself through its own update channel afterwards).
  { name: 'dshmarket', dir: join(root, 'vendor/dshmarket'), updatable: true },
  // Vendored AnySearch: already-built lib/. Official docs say --profile web;
  // this product must use tender. Do not run prepare (it is tsc).
  { name: ANYSEARCH_NAME, dir: bundledAnysearch, updatable: true },
]
if (hasBundledUnlimited && (seedUnlimited || priorUnlimited === 'link:' + bundledUnlimited.replaceAll('\\', '/'))) {
  localPlugins.push({ name: UNLIMITED_EFFORT, dir: bundledUnlimited })
}
// The public mainline uses Office on demand, including development checkouts
// where a historical adapter fixture can still be present under vendor/.
const productFile = join(root, 'package.json')
const onDemandOffice = existsSync(productFile) && JSON.parse(readFileSync(productFile, 'utf8')).agentPiProduct?.edition === 'mainline'
if (!onDemandOffice && existsSync(join(bundledUniver, 'package.json'))) {
  localPlugins.push({ name: UNIVER_NAME, dir: bundledUniver, updatable: true })
}

mkdirSync(profileDir, { recursive: true })
retireLegacyTeamLinks(profileDir)
const pnpmMigration = await migrateProfilePnpm({ profileDir, dshRoot: dsh })
if (pnpmMigration.status === 'recovery-required') throw new Error(`profile dependency migration requires recovery (${pnpmMigration.error ?? 'verification failed'}); ${pnpmMigration.backup ? `retained backup: ${pnpmMigration.backup}` : 'profile was not modified'}`)
if (pnpmMigration.status !== 'not-needed') {
  process.stdout.write(`profile pnpm migration: ${pnpmMigration.status} (${pnpmMigration.previous ?? 'unknown'} -> ${pnpmMigration.target ?? 'unknown'}; ${pnpmMigration.error ?? 'verified'}); previous dependencies retained\n`)
}

let dependencies = {}
if (existsSync(manifestPath)) {
  try {
    dependencies = JSON.parse(readFileSync(manifestPath, 'utf8')).dependencies ?? {}
  } catch {
    dependencies = {}
  }
}
const univerMigration = removeMissingProductUniverDependency({ dependencies, profileDir, productRoot: root })
if (univerMigration.changed) {
  process.stdout.write('removed obsolete Agent Pi dsh-univer-office link; a user-installed registry package was not changed\n')
}

function packageDeclaresBundle(packageName) {
  try {
    const manifest = JSON.parse(readFileSync(join(moduleDest(packageName), 'package.json'), 'utf8'))
    return manifest.dsh?.bundle !== undefined
  } catch {
    return false
  }
}

function readExistingBundles() {
  try {
    const listed = JSON.parse(readFileSync(manifestPath, 'utf8')).dsh?.profile?.bundles
    return Array.isArray(listed) ? listed.filter((name) => typeof name === 'string') : []
  } catch {
    return []
  }
}

/** Conversation / injector installs must survive the next boot. */
/** J-Space shipped as a bundled skill, not a market plugin. It hijacked the
 *  skill catalog and must not come back from a leftover conversation install. */
function isRetiredJSpaceName(name) {
  const n = String(name || '').toLowerCase()
  return n === 'j-space' || n === 'jspace' || n === 'dsh-jspace'
    || n.endsWith('/j-space') || n.endsWith('/jspace') || n.endsWith('/j-space-dsh')
}

/** Official DeepSeek-V4-Flash-Vision-Exp replaces the third-party vision plugin. */
function isRetiredVisionRouterName(name) {
  const n = String(name || '').toLowerCase()
  return n === 'dsh-vision-router' || n.endsWith('/dsh-vision-router')
}

function isRetiredPluginName(name) {
  return isRetiredJSpaceName(name) || isRetiredVisionRouterName(name)
}

/**
 * DSH 0.1.2-alpha.1 removed apiProxy. Keep dsh-im 3.x installed but inactive;
 * prepare dsh-im 4.x to discover Typert Gateway through Context#get before the
 * strict bundle loader sees it. Unknown majors stay quarantined safely.
 */
function isRuntimeIncompatibleBundle(name) {
  if (name === DSH_EMAIL_PACKAGE || name === CLAUDE_CODE_PACKAGE || name === VOICE_INPUT_PACKAGE || name === NATIVE_CUA_PACKAGE || name === MACOS_CUA_PACKAGE) {
    const status = inspectKnownPluginCompatibility(profileDir, name)
    if (status.status === 'incompatible') process.stderr.write(`${status.reason}\n`)
    return status.status === 'incompatible'
  }
  if (name === DSH_IM_NAME) {
    if (macRuntimeLinks?.destination(join(moduleDest(name), 'package.json')).bundled) return true
    return prepareKnownPluginCompatibility(profileDir, name).status !== 'compatible'
  }
  if (name !== UNIVER_NAME) return false
  try {
    const pluginRoot = moduleDest(name)
    const checked = macRuntimeLinks?.destination(join(pluginRoot, 'package.json'))
    if (checked?.bundled) {
      if (!samePath(pluginRoot, bundledUniver)) throw new Error('Univer link does not resolve to the signed plugin')
    } else {
      patchUniverForDshAlpha1({ pluginRoot })
    }
    return false
  } catch (error) {
    process.stderr.write(`dsh-univer-office kept installed but inactive: ${error}\n`)
    return true
  }
}

function composeBundles(deps) {
  const hidden = new Set([
    ...TEAM_BUNDLES,
    WEB_FETCH_HTTP,
    '@deepseek-ai/dsh-experimental-agent-team-web-profile',
    '@deepseek-ai/dsh-subagent-codex',
    // Alpha.3 folds the old standalone worktree entry into the Forge bundle.
    '@deepseek-ai/dsh-experimental-tool-worktree',
  ])
  const extras = []
  const add = (name) => {
    if (pluginRecovery || (name === UNLIMITED_EFFORT && !enableUnlimited)) return
    if (!name || hidden.has(name) || isRetiredPluginName(name) || isRuntimeIncompatibleBundle(name) || bundles.includes(name) || extras.includes(name)) return
    extras.push(name)
  }
  for (const name of Object.keys(deps)) {
    if (!hidden.has(name) && packageDeclaresBundle(name)) add(name)
  }
  for (const name of readExistingBundles()) {
    // DSH records selected installation-provided bundles without a profile dependency.
    if (deps[name] ? packageDeclaresBundle(name) : OPTIONAL_BUNDLES.includes(name)) add(name)
  }
  return [...bundles.filter(name => name !== PRODUCT_PRESETS), ...extras, PRODUCT_PRESETS]
}

function writeManifest(deps) {
  delete deps[WEB_FETCH_HTTP]
  // 0.1.7 merges the former Web bundle into agent-team-profile.
  delete deps['@deepseek-ai/dsh-experimental-agent-team-web-profile']
  for (const name of Object.keys(deps)) {
    if (isRetiredPluginName(name)) delete deps[name]
  }
  writeFileSync(manifestPath, `${JSON.stringify({
    name: 'dsh-profile-tender',
    private: true,
    dependencies: deps,
    dsh: { profile: { bundles: composeBundles(deps) } },
  }, null, 2)}\n`)
}

writeManifest(dependencies)

const workspacePath = join(profileDir, 'pnpm-workspace.yaml')
if (!existsSync(workspacePath)) {
  writeFileSync(workspacePath, 'packages:\n  - .\n\nnodeLinker: hoisted\nautoInstallPeers: false\n')
}
// Product defaults live below the user profile overlay. Keep the legacy marker
// only to migrate old generated overlays without overwriting saved UI settings.
const PATCH_MANAGED_MARK = '# agent-pi:managed-defaults'
const patchPath = join(profileDir, 'cordis.patch.yml')
function patchIsEmptyTemplate(text) {
  const body = text
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.trim().startsWith('#'))
    .join('\n')
    .trim()
  return body === '' || body === '[]'
}
function buildManagedPatch(deps) {
  const activeBundles = composeBundles(deps)
  // The native loader disables incompatible bundles. Do not select a provider
  // from a disabled bundle; preserve it and any user-owned exemption unchanged.
  const anysearchManifest = activeBundles.includes(ANYSEARCH_NAME)
    ? JSON.parse(readFileSync(join(moduleDest(ANYSEARCH_NAME), 'package.json'), 'utf8')) : null
  const anysearchIssue = anysearchManifest
    ? evaluatePluginCompatibility(anysearchManifest, readProfileVersionExemptions(profileDir)) : null
  const searchProvider = anysearchManifest && (!anysearchIssue || anysearchIssue.exempted)
    ? 'anysearch'
    : 'deepseek-official'
  // The boot preflight sees profile-local packages before the installation.
  const sessionQueryManifest = join(moduleDest('@deepseek-ai/dsh-session-query-sqlite'), 'package.json')
  let shadowedSessionQuery = false
  if (existsSync(sessionQueryManifest)) {
    try {
      shadowedSessionQuery = Boolean(evaluatePluginCompatibility(JSON.parse(readFileSync(sessionQueryManifest, 'utf8'))))
    } catch {
      // Native preflight rejects unreadable or invalid requirements as well.
      shadowedSessionQuery = true
    }
  }
  const sessionQueryConfig = { path: join(home, 'session-query.sqlite'), openAt: 'first-search' }
  const sessionQueryPatch = shadowedSessionQuery ? [
    { id: 'session-query-sqlite', disabled: true },
    { insert: [{
      id: 'agent-pi-session-query-sqlite',
      name: pathToFileURL(join(dsh, 'packages/session-query/session-query-sqlite/lib/index.js')).href,
      config: sessionQueryConfig,
    }] },
  ] : [{ id: 'session-query-sqlite', config: sessionQueryConfig }]
  const hasUniver = activeBundles.includes(UNIVER_NAME)
  const univerVersion = hasUniver
    ? JSON.parse(readFileSync(join(moduleDest(UNIVER_NAME), 'package.json'), 'utf8')).version : null
  const univerConfig = hasUniver
    ? `# Product privacy default for the licensed Office workbench. The plugin
# still owns its other defaults; saved profile settings override this bundle.
- id: univer
  config:
    telemetry: false
${['0.5.0', '0.5.1', '0.6.2', '0.7.0', '0.8.2'].includes(univerVersion) ? '    activationSkills: []\n' : ''}
`
    : ''
  return `${PATCH_MANAGED_MARK}
# Generated product defaults. User changes belong in the higher-precedence
# profile cordis.patch.yml and are preserved across application starts.

# Keep the core Workspace wire contract registered across Loader-entry changes.
# This pins strict metadata only; Gateway still requires a live authorized service.
- id: typert-loader
  config:
    packages:
      - "@deepseek-ai/dsh-api-workspace-controller"

# Model catalog and default selection come directly from the official dsh-base.
# Do not shadow upstream multimodal capabilities with a product catalog.

# Teams are supplied by DSH; the saved preference sets only new root sessions.
- id: agent-team
  config:
    defaultEnabled: ${teamsEnabled}

# Keep the existing read-before-edit and concurrent change checks.
- id: fs-observation-policy
  disabled: false

# Native history retrieval uses a disposable local index. Exact events remain
# in the native session store; only authorized same-workspace reads are exposed.
# Use the bundled backend if an incompatible profile copy shadows it.
${presetYaml.stringify(sessionQueryPatch).trimEnd()}

# Extra provider metadata is opt-in for professional workspaces.
- id: session-log-deepseek
  config:
    enabled: false
- id: plugin-package-inventory-deepseek
  config:
    enabled: false

# Keep one file-management entry: Agent Pi owns outputs, uploads and KB actions.
# Native document previews and delivery cards stay enabled.
- id: ui-sidebar-files
  disabled: true

# Presets are declared by the product bundle over official DSH definitions.
- id: agent-preset-registry
  config:
    default: standard

# DSH owns execution and delegates independent tasks through the official OAR
# tool. Native CLI installation/authentication is checked only on delegation.
# Keep native model/effort defaults and explicit workspace safety settings.
- insert:
    - id: agent-pi-oar-codex
      name: '${OAR_SUBAGENT}'
      config:
        runtime: codex
        providerName: oar-codex
        timeoutMs: 600000
        launchArgs:
          - -c
          - sandbox_mode="workspace-write"
    - id: agent-pi-oar-claude
      name: '${OAR_SUBAGENT}'
      config:
        runtime: claude
        providerName: oar-claude
        timeoutMs: 600000
        launchArgs:
          - --permission-mode
          - dontAsk
          - --permission-prompts
          - none
    - id: agent-pi-tool-subagent-oar
      name: '${OAR_TOOL}'
      config:
        providers:
          codex: oar-codex
          claude: oar-claude

# Parallelism stays on the DSH native agent-loop rolling pool (omit
# maxParallelToolCalls → default 10). Do not stamp a product cap here.
# Electron owns the window. rc.8 web-runtime defaults openBrowser: true.
- id: web-runtime
  config:
    openBrowser: false

${univerConfig}# Desktop workbench: alpha.1 dsh-base already owns web-fetch-http. Reuse that
# row; inserting it again makes the loader reject the profile as a duplicate.
# Select AnySearch only when the native compatibility gate permits its bundle.
- id: web
  config:
    searchProvider: ${searchProvider}
    fetchProvider: http
- id: tool-web
  config:
    fetch: true
    searchTimeoutMs: 60000
`
}
function migrateWrapperOverrides(text) {
  if (!text.includes('goal-round-driver')) return text
  const { parseDocument } = createRequire(join(dsh, 'packages/settings/settings/package.json'))('yaml')
  const document = parseDocument(text)
  if (document.errors.length) throw new Error('Cannot migrate invalid profile cordis.patch.yml')
  const rows = document.contents?.items
  if (!Array.isArray(rows)) return text
  const replacements = {
    'goal-round-driver': { id: 'agent-pi-goal-round-driver', previous: '@deepseek-ai/dsh-goal-round-driver', name: 'dsh-tender-host/goal-round-driver' },
  }
  const existing = new Set(rows.map(row => row?.get?.('id')))
  let changed = false
  for (const row of rows) {
    const id = row?.get?.('id')
    const replacement = Object.hasOwn(replacements, id) ? replacements[id] : undefined
    if (!replacement) continue
    const name = row.get('name')
    if (name !== undefined && name !== replacement.previous && name !== replacement.name) continue
    if (existing.has(replacement.id)) {
      // A saved product row is authoritative. Retain the legacy config, but
      // never reactivate its native instance alongside the product provider.
      if (row.get('disabled') !== true) { row.set('disabled', true); changed = true }
      if (name === replacement.name) { row.set('name', replacement.previous); changed = true }
    } else {
      row.set('id', replacement.id)
      if (name !== undefined) row.set('name', replacement.name)
      changed = true
    }
  }
  return changed ? document.toString() : text
}
function writeManagedPatch(deps) {
  let currentPatch = null
  try {
    currentPatch = readFileSync(patchPath, 'utf8')
  } catch {
    // Missing overlay: treat as managed.
  }
  if (currentPatch !== null) {
    const migrated = migrateWrapperOverrides(retireCodexInText(currentPatch, presetYaml))
    if (migrated !== currentPatch) writeFileSync(patchPath, migrated)
    currentPatch = migrated
  }
  // DSH 0.1.7 saves UI settings in this profile overlay. Never regenerate it.
  // Product defaults now live in a lower-precedence bundle of their own.
  mkdirSync(systemPresetRoot, { recursive: true })
  writeFileSync(join(systemPresetRoot, 'product-defaults.patch.yml'), buildManagedPatch(deps))
  if (currentPatch === null || patchIsEmptyTemplate(currentPatch)) {
    writeFileSync(patchPath, '[]\n')
  } else if (currentPatch.includes(PATCH_MANAGED_MARK)) {
    const retained = currentPatch.replace(PATCH_MANAGED_MARK, '# Agent Pi legacy defaults; user settings are preserved here.')
      .replace(/^- id: agent-presets\r?\n(?:[ \t]+.*(?:\r?\n|$)|\r?\n)*/gm, '')
    writeFileSync(patchPath, retained)
  }
  retireVisionRouterResidue()
}

function repairExistingDeepSeekModelCapacities() {
  const settingsPath = join(home, 'settings.yaml')
  if (!existsSync(settingsPath)) return
  const current = readFileSync(settingsPath, 'utf8')
  const repaired = repairDeepSeekModelCapacities(current)
  if (repaired.changed) writeFileSync(settingsPath, repaired.yaml)
}

function repairLegacyAgentPresetDefault() {
  const settingsPath = join(home, 'settings.yaml')
  if (!existsSync(settingsPath)) return
  const current = readFileSync(settingsPath, 'utf8')
  const { parseDocument } = createRequire(join(dsh, 'packages/settings/settings/package.json'))('yaml')
  const document = parseDocument(current)
  if (document.errors.length) throw new Error('Cannot migrate invalid legacy settings.yaml')
  const repaired = migrateSettings017(document).toString()
  if (repaired !== current) writeFileSync(settingsPath, repaired)
}

/** Retire the old router and grey model; let new profiles inherit DSH defaults. */
function retireVisionRouterResidue() {
  const settingsPath = join(home, 'settings.yaml')
  if (!existsSync(settingsPath)) return
  const text = readFileSync(settingsPath, 'utf8')
  const next = text.replace(/(?:^|\n)vision-router:\s*\n(?:[ \t].*\n)*/g, '\n')
  const withCatalog = ensureDeepSeekOfficialModel(next)
  const healed = removeProductParallelCap(migrateDeepSeekDefault(withCatalog))
  if (healed !== text) writeFileSync(settingsPath, healed)
}

function hasCommand(name) {
  const result = spawnSync(name, ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
    windowsHide: true,
  })
  return result.status === 0
}

function runDsh(args) {
  const bin = join(dsh, 'apps/cli/lib/bin.js')
  const src = join(dsh, 'apps/cli/src/bin.ts')
  const nodeArgs = existsSync(bin)
    ? [bin, ...args]
    : ['--import', 'tsx/esm', src, ...args]
  return spawnSync(process.execPath, nodeArgs, {
    cwd: dsh,
    env: { ...process.env, DSH_HOME: home, DSH_CHECKOUT: dsh },
    stdio: 'inherit',
    windowsHide: true,
  })
}

function moduleDest(packageName) {
  return join(profileDir, 'node_modules', ...packageName.split('/'))
}

function samePath(a, b) {
  try {
    return realpathSync(a).toLowerCase() === realpathSync(b).toLowerCase()
  } catch {
    return false
  }
}

function ensureJunction(sourceDir, dest) {
  const planned = macRuntimeLinks?.plan(sourceDir, dest)
  if (planned === null) return
  const target = planned?.target ?? sourceDir
  dest = planned?.destination ?? dest
  mkdirSync(dirname(dest), { recursive: true })
  try {
    const stat = lstatSync(dest)
    if ((stat.isSymbolicLink() || stat.isDirectory()) && samePath(sourceDir, dest)
      && (!stageMacRuntime || (stat.isSymbolicLink() && readlinkSync(dest) === target))) return
    rmSync(dest, { recursive: !stat.isSymbolicLink(), force: true })
  } catch {
    // dest does not exist
  }
  try {
    symlinkSync(target, dest, process.platform === 'win32' ? 'junction' : 'dir')
  } catch (error) {
    if (error && error.code === 'EEXIST') {
      try { rmSync(dest, { recursive: true, force: true }) } catch {}
      symlinkSync(target, dest, process.platform === 'win32' ? 'junction' : 'dir')
      return
    }
    throw error
  }
}

function wireUniverPeerDependencies(pluginDir = moduleDest(UNIVER_NAME)) {
  if (!existsSync(join(pluginDir, 'package.json'))) return
  const manifest = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8'))
  for (const name of Object.keys(manifest.peerDependencies ?? {})) {
    const source = findDshPackage([name])
    if (!source) throw new Error(`dsh-univer-office cannot resolve peer ${name} under ${dsh}`)
    ensureJunction(source, join(pluginDir, 'node_modules', ...name.split('/')))
  }
}

function linkLocalBundle(packageName, sourceDir) {
  if (!existsSync(join(sourceDir, 'package.json'))) {
    throw new Error(`missing plugin package at ${sourceDir}`)
  }
  ensureJunction(sourceDir, moduleDest(packageName))
  dependencies[packageName] = `link:${sourceDir.replace(/\\/g, '/')}`
}

function alreadyLinked(packageName, sourceDir) {
  const dest = moduleDest(packageName)
  return existsSync(join(sourceDir, 'package.json')) && existsSync(dest) && samePath(sourceDir, dest)
}

function dshPluginAdd(spec) {
  const result = runDsh(['plugin', '--profile', 'tender', 'add', spec])
  if (result.status !== 0) throw new Error(`dsh plugin add failed for ${spec}`)
}

function packageVersion(dir) {
  try {
    const version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version
    return typeof version === 'string' ? version : null
  } catch {
    return null
  }
}

function compareVersions(a, b) {
  const parse = (value) => String(value).split('-')[0].split('.').map((part) => Number.parseInt(part, 10) || 0)
  const [aParts, bParts] = [parse(a), parse(b)]
  for (let index = 0; index < 3; index += 1) {
    const diff = (aParts[index] ?? 0) - (bParts[index] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

// The in-app updater can replace a product-managed junction with a real
// registry install. Keep such user-owned installs for the vendored plugins
// that remain part of the public runtime.
function keepsRegistryInstall(plugin) {
  if (!plugin.updatable) return false
  const dest = moduleDest(plugin.name)
  try {
    if (lstatSync(dest).isSymbolicLink()) return false
  } catch {
    return false
  }
  if (samePath(dest, plugin.dir)) return false
  const installed = packageVersion(dest)
  const vendored = packageVersion(plugin.dir)
  if (!installed || !vendored) return false
  return compareVersions(installed, vendored) >= 0
}

const preferOfficialAdd = process.env.AGENT_PI_OFFICIAL_PLUGIN_ADD === '1' && hasCommand('pnpm')
for (const plugin of localPlugins) {
  if (keepsRegistryInstall(plugin)) {
    dependencies[plugin.name] ||= `^${packageVersion(moduleDest(plugin.name))}`
    continue
  }
  if (alreadyLinked(plugin.name, plugin.dir)) {
    dependencies[plugin.name] = `link:${plugin.dir.replace(/\\/g, '/')}`
    continue
  }
  if (preferOfficialAdd) {
    try {
      dshPluginAdd(plugin.dir)
      continue
    } catch (error) {
      process.stderr.write(`official plugin add failed for ${plugin.name}, falling back to junction: ${error}\n`)
    }
  }
  linkLocalBundle(plugin.name, plugin.dir)
}

wireUniverPeerDependencies()

writeManifest(dependencies)

function wireDesktopWebFetch() {
  const src = join(dsh, 'packages/web/web-fetch-http')
  if (!existsSync(join(src, 'package.json'))) {
    throw new Error(`web-fetch-http missing under ${src}`)
  }
  if (!existsSync(join(src, 'lib/index.js'))) {
    throw new Error(`web-fetch-http has no built lib/ at ${src}`)
  }
  ensureJunction(src, moduleDest(WEB_FETCH_HTTP))
}
wireDesktopWebFetch()

function wireAnysearchPeers(pluginDir) {
  if (!pluginDir) {
    try {
      pluginDir = realpathSync(moduleDest(ANYSEARCH_NAME))
    } catch {
      pluginDir = bundledAnysearch
    }
  }
  if (!existsSync(join(pluginDir, 'package.json'))) return
  const peers = [
    ['@deepseek-ai/cordis', ['@deepseek-ai/cordis', 'cordis']],
    ['@deepseek-ai/dsh-credentials', ['@deepseek-ai/dsh-credentials']],
    ['@deepseek-ai/dsh-tools', ['@deepseek-ai/dsh-tools']],
    ['@deepseek-ai/dsh-web', ['@deepseek-ai/dsh-web']],
    ['@deepseek-ai/schemastery', ['@deepseek-ai/schemastery', 'schemastery']],
  ]
  const declaredPeers = JSON.parse(readFileSync(join(pluginDir, 'package.json'), 'utf8')).peerDependencies || {}
  for (const name of ['@deepseek-ai/dsh-tool-web', '@deepseek-ai/dsh-system-prompt', '@deepseek-ai/dsh-typert-protocol']) {
    if (declaredPeers[name]) peers.push([name, [name]])
  }
  for (const [destName, names] of peers) {
    const source = findDshPackage(names)
    if (!source) {
      throw new Error(`anysearch cannot resolve ${destName} under ${dsh}`)
    }
    ensureJunction(source, join(pluginDir, 'node_modules', ...destName.split('/')))
  }
}
wireAnysearchPeers()

// The bundled market uses the same lock-installed runtime dependencies as
// tender-host. User-managed registry installations retain their own closure.
function wireBundledMarket() {
  const bundledMarket = join(root, 'vendor/dshmarket')
  const manifest = JSON.parse(readFileSync(join(bundledMarket, 'package.json'), 'utf8'))
  if (manifest.peerDependencies?.['@deepseek-ai/schemastery']) {
    const source = findDshPackage(['@deepseek-ai/schemastery'])
    if (!source) throw new Error('market cannot resolve @deepseek-ai/schemastery')
    ensureJunction(source, join(bundledMarket, 'node_modules/@deepseek-ai/schemastery'))
  }
  for (const name of ['js-yaml', 'undici']) {
    if (manifest.dependencies?.[name]) {
      const source = join(root, 'bundles/tender-host/node_modules', name)
      if (!existsSync(join(source, 'package.json'))) throw new Error(`market runtime dependency missing: ${name}`)
      ensureJunction(source, join(bundledMarket, 'node_modules', name))
    }
  }
}
wireBundledMarket()

writeManifest(dependencies)
writeManagedPatch(dependencies)

function syncSystemPresets() {
  mkdirSync(systemPresetRoot, { recursive: true })
  for (const id of systemPresetIds) {
    const source = join(dsh, 'packages/bundle/web-app/presets', `${id}.patch.yml`)
    if (!existsSync(source)) throw new Error(`DSH shipped preset missing: ${id}`)
    mkdirSync(join(systemPresetRoot, id), { recursive: true })
    writeFileSync(join(systemPresetRoot, id, 'agent.cordis.yml'), shippedPresetPlugins(readFileSync(source, 'utf8'), presetYaml))
  }
}

function desktopPresetFiles() {
  return [
    ...['standard', 'ptc', 'cordis'].map((id) => join(systemPresetRoot, id, 'agent.cordis.yml')),
    join(routerPresetDest, 'agent.cordis.yml'),
  ].filter((file) => existsSync(file))
}

function enableDesktopWebFetch() {
  const helper = join(root, 'scripts/enable-desktop-web-fetch.mjs')
  if (!existsSync(helper)) return
  const files = desktopPresetFiles()
  if (files.length === 0) return
  const result = spawnSync(process.execPath, [helper, ...files], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.status !== 0) {
    process.stderr.write(`desktop web_fetch overlay skipped (presets not writable): ${result.stderr || result.status}\n`)
  }
}

function retireDesktopCodex(files) {
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    const next = retireCodexInText(text, presetYaml)
    if (next !== text) writeFileSync(file, next)
  }
}

function enableDesktopCompaction() {
  const helper = join(root, 'scripts/enable-desktop-compaction.mjs')
  if (!existsSync(helper)) return
  const files = desktopPresetFiles()
  if (files.length === 0) return
  const args = process.env.AGENT_PI_COMPACTION_FALLBACK === '0'
    ? ['--no-fallback', ...files]
    : files
  const result = spawnSync(process.execPath, [helper, ...args], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.stdout) process.stdout.write(result.stdout)
  if (result.status !== 0) {
    throw new Error(`desktop compaction overlay failed: ${result.stderr || result.status}`)
  }
}

function installRouterPreset() {
  const required = ['agent.cordis.yml', 'preset.yml', 'router-bootstrap.mjs', 'router-core.mjs']
  for (const name of required) {
    if (!existsSync(join(routerPresetSrc, name))) {
      throw new Error(`router-standard preset missing ${name} under ${routerPresetSrc}`)
    }
  }
  mkdirSync(routerPresetDest, { recursive: true })
  for (const name of required) {
    copyFileSync(join(routerPresetSrc, name), join(routerPresetDest, name))
  }
}

function removeRetiredJSpace() {
  const dirs = [join(home, 'skills', 'j-space')]
  if (!macRuntimeLinks) {
    dirs.push(join(root, 'skills', 'j-space'))
    if (process.env.AGENT_PI_SKILLS_ROOT) dirs.push(join(process.env.AGENT_PI_SKILLS_ROOT, 'j-space'))
    if (process.env.DSH_BUNDLED_SKILL_DIR) dirs.push(join(process.env.DSH_BUNDLED_SKILL_DIR, 'j-space'))
  }
  for (const dir of dirs) {
    if (!existsSync(dir)) continue
    const checked = macRuntimeLinks?.destination(dir)
    if (!checked?.bundled) rmSync(checked?.path ?? dir, { recursive: true, force: true })
  }
  for (const name of Object.keys(dependencies)) {
    if (!isRetiredJSpaceName(name)) continue
    delete dependencies[name]
    try {
      rmSync(moduleDest(name), { recursive: true, force: true })
    } catch {
      // Junction or missing dest: the manifest strip is enough.
    }
  }
}

function removeRetiredVisionRouter() {
  for (const name of Object.keys(dependencies)) {
    if (!isRetiredVisionRouterName(name)) continue
    delete dependencies[name]
    try {
      rmSync(moduleDest(name), { recursive: true, force: true })
    } catch {
      // Junction or missing dest: the manifest strip is enough.
    }
  }
  retireVisionRouterResidue()
}

function dropFactoryGenuiSkill() {
  if (dependencies[GENUI_NAME]) return
  const dest = join(home, 'skills/genui')
  if (existsSync(dest)) rmSync(dest, { recursive: true, force: true })
}

installRouterPreset()
syncSystemPresets()
enableDesktopCompaction()
enableDesktopWebFetch()
retireDesktopCodex(desktopPresetFiles())
writePresetBundle({ systemRoot: systemPresetRoot, userRoot: join(home, '.agent-presets'), ids: systemPresetIds,
  parseYaml: presetYaml.parse, yaml: presetYaml })
// User preset sources remain intact; retire product bridges in their generated
// runtime copies as well, before the strict loader resolves removed exports.
retireDesktopCodex([join(systemPresetRoot, 'cordis.patch.yml')])
linkLocalBundle(PRODUCT_PRESETS, systemPresetRoot)
removeRetiredJSpace()
removeRetiredVisionRouter()
dropFactoryGenuiSkill()
writeManifest(dependencies)
writeManagedPatch(dependencies)
syncManagedUniverSkills({
  home,
  pluginRoot: moduleDest(UNIVER_NAME),
  active: readExistingBundles().includes(UNIVER_NAME),
})
repairExistingDeepSeekModelCapacities()
repairLegacyAgentPresetDefault()
const legacyPresetMigration = migrateLegacyAgentPresetSessions(home)
const depthRepair = repairProfessionalDepthSessions(home)
const macOSIntelCapabilities = await writeMacOSIntelCapabilities({ productRoot: root, dshRoot: dsh, home })
if (macOSIntelCapabilities) process.stdout.write(`Intel compatibility: voice input disabled; ${macOSIntelCapabilities.nativeEntries} optional native-provider entries isolated\n`)
if (depthRepair.repaired || depthRepair.errors.length) process.stdout.write(`professional depth session repair: ${JSON.stringify(depthRepair)}\n`)
if (!legacyPresetMigration.skipped && (legacyPresetMigration.migrated > 0 || legacyPresetMigration.errors > 0)) {
  process.stdout.write(`legacy Agent preset sessions: ${JSON.stringify(legacyPresetMigration)}\n`)
}

process.stdout.write(`tender profile ready at ${profileDir}\n`)
process.stdout.write(`router-standard preset at ${routerPresetDest}\n`)
process.stdout.write(readFileSync(manifestPath, 'utf8'))

const seeded = WORKBENCH_PLUGIN_DEFAULTS.map(([name]) => name)
if (seedUnlimited || priorUnlimited || workbenchSeeded.includes(UNLIMITED_EFFORT)) seeded.push(UNLIMITED_EFFORT)
writeFileSync(workbenchSeedPath, JSON.stringify(seeded) + '\n')
