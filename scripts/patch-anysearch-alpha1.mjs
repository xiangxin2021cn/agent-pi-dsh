import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const dshVersion = '0.3.0-rc.1'
const cordisVersion = '4.2.0'
const schemasteryVersion = '3.20.0'
const dshPeers = ['credentials', 'system-prompt', 'tool-web', 'tools', 'typert-protocol', 'web'].map(name => '@deepseek-ai/dsh-' + name)
// Git may materialize LF sources as CRLF on Windows; hash normalized source text.
const text = value => value.toString().replaceAll('\r\n', '\n')
const sha = value => createHash('sha256').update(text(value)).digest('hex')

export function patchAnySearchManifest(source) {
  const manifest = JSON.parse(source)
  if (manifest.name !== '@anysearch/anysearch-dsh' || manifest.version !== '0.1.9') throw new Error('Unreviewed AnySearch version; refusing compatibility adaptation')
  for (const name of dshPeers) {
    if (!['*', dshVersion].includes(manifest.peerDependencies?.[name])) throw new Error('Unexpected AnySearch DSH peer: ' + name)
    manifest.peerDependencies[name] = dshVersion
  }
  if (!['*', cordisVersion].includes(manifest.peerDependencies['@deepseek-ai/cordis'])
    || !['^3.18.5', schemasteryVersion].includes(manifest.dependencies?.['@deepseek-ai/schemastery'])) {
    throw new Error('Unexpected AnySearch vendor range')
  }
  manifest.peerDependencies['@deepseek-ai/cordis'] = cordisVersion
  manifest.dependencies['@deepseek-ai/schemastery'] = schemasteryVersion
  if (manifest.engines.dsh !== undefined && manifest.engines.dsh !== dshVersion) throw new Error('Unexpected AnySearch DSH engine')
  manifest.engines.dsh = dshVersion
  return JSON.stringify(manifest, null, 2) + '\n'
}

function replace(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('AnySearch 0.1.9 source layout changed; refusing a partial patch')
  return source.replace(before, after)
}

export function patchAnySearchClient(source) {
  source = replace(source, '    async search(request, signal) {\n', `    async search(request, signal) {
        if (typeof request.query !== 'string' || request.query.trim().length === 0)
            throw new AnySearchClientError('AnySearch query must be a non-empty string', { operation: 'search' });
        if (request.maxResults !== undefined && (!Number.isInteger(request.maxResults) || request.maxResults < 1 || request.maxResults > 10))
            throw new AnySearchClientError('AnySearch maxResults must be an integer from 1 to 10', { operation: 'search' });
        if (request.zone !== undefined && !['cn', 'intl'].includes(request.zone))
            throw new AnySearchClientError('AnySearch zone must be cn or intl', { operation: 'search' });
        if (request.format !== undefined && !['json', 'markdown'].includes(request.format))
            throw new AnySearchClientError('AnySearch format must be json or markdown', { operation: 'search' });
`)
  source = replace(source, '                query: request.query,', '                query: request.query,\n                format: request.format ?? \'markdown\',')
  source = replace(source, '    async extract(request, signal) {\n', `    async extract(request, signal) {
        if (typeof request.url !== 'string' || !isAbsoluteHTTPURL(request.url) || new URL(request.url).username || new URL(request.url).password)
            throw new AnySearchClientError('AnySearch extract requires a public HTTP(S) URL without credentials', { operation: 'extract' });
`)
  source = replace(source, '`AnySearch ${operation} request failed: ${String(error)}`, { operation, cause: error }', '`AnySearch ${operation} request failed`, { operation }')
  source = replace(source, '`AnySearch ${operation} returned invalid JSON: ${String(error)}`', '`AnySearch ${operation} returned invalid JSON`')
  source = replace(source, 'const diagnosticRequestId = optionalStringField(value, \'request_id\');', 'const diagnosticRequestId = safeRequestId(optionalStringField(value, \'request_id\'));')
  source = replace(source, 'const requestId = optionalStringRecordField(envelope, \'request_id\', \'request_id\');', 'const requestId = safeRequestId(optionalStringRecordField(envelope, \'request_id\', \'request_id\'));')
  source = replace(source, 'const retryAfter = response.headers.get(\'retry-after\') ?? undefined;', "const retryAfterValue = response.headers.get('retry-after');\n        const retryAfter = retryAfterValue && /^\\d{1,8}$/.test(retryAfterValue) ? retryAfterValue : undefined;")
  source = replace(source, '`AnySearch ${operation} credential resolution failed: ${String(error)}`, { operation, cause: error }', '`AnySearch ${operation} credential resolution failed`, { operation }')
  const start = source.indexOf('function upstreamError(')
  const end = source.indexOf('/** Actionable,', start)
  const detail = source.indexOf('function boundedUpstreamDetail(', end)
  const aborted = source.indexOf('function aborted(', detail)
  if (start < 0 || end < 0 || detail < 0 || aborted < 0) throw new Error('AnySearch error boundary changed')
  source = source.slice(0, start) + `// Upstream error messages may contain generated passwords and API keys (HTTP 402).
function safeRequestId(value) {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value) ? value : undefined;
}
function upstreamError(operation, _detail, httpStatus, authentication, requestId, retryAfter, errorCode) {
    const safeCodes = new Set(['extract_canceled', 'invalid_extract_url', 'extract_target_blocked', 'extract_content_too_large', 'extract_unsupported_content', 'extract_timeout']);
    const safeCode = safeCodes.has(errorCode) ? errorCode : undefined;
    const facts = [\`HTTP \${httpStatus}\`, \`auth \${authentication}\`, ...requestId === undefined ? [] : [\`request_id \${requestId}\`]];
    const advice = remediationFor(httpStatus, authentication, safeCode);
    return new AnySearchClientError(\`AnySearch \${operation} failed (\${facts.join(', ')})\` + (advice ? " " + advice : ""), {
        operation, httpStatus, authentication,
        ...requestId === undefined ? {} : { requestId },
        ...retryAfter === undefined ? {} : { retryAfter },
        ...safeCode === undefined ? {} : { errorCode: safeCode },
    });
}
` + source.slice(end, detail) + source.slice(aborted)
  source = replace(source, 'message: error instanceof Error ? error.message.slice(0, 300) : String(error).slice(0, 300),', "message: 'AnySearch credential resolution failed',")
  source = replace(source, 'message: (error instanceof Error ? error.message : String(error)).slice(0, 300),', "message: 'AnySearch verification failed',")
  // No response-parser cause is retained: a JSON parser can include response bytes.
  source = source.replaceAll('                cause: error,\n', '').replaceAll('            cause: error,\n', '')
  source = source.replaceAll('returned an invalid response: ${errorMessage(error)}', 'returned an invalid response')
  source = replace(source, 'function errorMessage(error) {\n    return error instanceof Error ? error.message : String(error);\n}\n', '')
  source = replace(source, 'MAX_CANONICAL_CONTENT_CHARS, MAX_UPSTREAM_ERROR_CHARS,', 'MAX_CANONICAL_CONTENT_CHARS,')
  return source
}

export function patchAnySearchSearch(source) {
  source = source.replaceAll('from 1 to 20', 'from 1 to 10')
  source = replace(source, 'args.maxResults > 20', 'args.maxResults > 10')
  source = replace(source, "    const tag = optionalNonBlank(args.tag, 'tag');", "    if (args.zone !== undefined && !['cn', 'intl'].includes(args.zone)) throw new Error('zone must be cn or intl');\n    if (args.format !== undefined && !['json', 'markdown'].includes(args.format)) throw new Error('format must be json or markdown');\n    const tag = optionalNonBlank(args.tag, 'tag');")
  source = replace(source, '            query,', "            query,\n            format: args.format ?? 'markdown',")
  return replace(source, "            language: { type: 'string', description: 'Provider language hint.' },", "            language: { type: 'string', description: 'Provider language hint.' },\n            format: { type: 'string', enum: ['json', 'markdown'], description: 'Result content format. Defaults to markdown.' },")
}

function patchAnySearchRegistration(source) {
  // The pinned host's Web preset owns web_fetch and filters it by Agent route.
  const fallback = source.indexOf('/**\n * Register the host')
  if (fallback < 0 || !source.slice(fallback).includes('function registerFallbackFetch(ctx)')) throw new Error('AnySearch fallback layout changed')
  source = source.slice(0, fallback)
  source = replace(source, "import { applyWebFetchTool, DEFAULT_FETCH_MAX_OUTPUT_CHARS, DEFAULT_WEB_TOOL_TIMEOUT_MS, inject as TOOL_WEB_INJECT, } from '@deepseek-ai/dsh-tool-web';\n", '')
  source = replace(source, "    if (ctx.tools.get('web_fetch') === undefined) {\n        registerFallbackFetch(ctx);\n    }\n", '')
  return replace(source, '    ctx.web.registerSearchProvider(new AnySearchProvider(client));', "    ctx.provide?.('agentPiAnySearch', { client, get apiKeyRef() { return credentialReferenceOf(config); } });\n    ctx.web.registerSearchProvider(new AnySearchProvider(client));")
}

const patches = {
  'lib/index.js': ['9b97ca96a2ef1149ac7273a37fc57bd1fe83f9fab430b9a1c7e34b05038f0c66', patchAnySearchRegistration],
  'lib/provider.js': ['2c0bf8b79abbc7589abc19634e424c73ae1a407de09b6dda42c159a5d5d0c24d', source => replace(source, '{ maxResults: request.maxResults }', '{ maxResults: Math.min(10, request.maxResults) }')],
  'lib/client.js': ['2f32a1ea82a405213b0d98d16ede34e0140f897ac88891ccf55d8ba409b6af85', patchAnySearchClient],
  'lib/tools/search.js': ['7f498adda8a55114759ee3953ac25a038757a7a346ecb9000627ec80f9ce9b6e', patchAnySearchSearch],
  'lib/tools/batch.js': ['b61cea693476af23ecd340d7f5f629ed02ce1ad7cecbcb2c6b50e1c38417cc8b', source => replace(source.replaceAll('from 1 to 20', 'from 1 to 10'), "        language: { type: 'string', description: 'Provider language hint.' },", "        language: { type: 'string', description: 'Provider language hint.' },\n        format: { type: 'string', enum: ['json', 'markdown'], description: 'Result content format. Defaults to markdown.' },")],
  'lib/types.d.ts': ['6d01fb2ec9452bf23db4531a0bffc27b5f4782176e025ad07dc28e3df20fad70', source => replace(source, '    maxResults?: number;', "    maxResults?: number;\n    format?: 'json' | 'markdown';")],
  'lib/tools/search.d.ts': ['c68f8e4428217b38e87ed0dec9c603577367a20599cbaacc200f68ddcb7b05d8', source => replace(source, '    maxResults?: number;', "    maxResults?: number;\n    format?: 'json' | 'markdown';")],
  'lib/tools/batch.d.ts': ['e703df24a6ee1b10c08ad0a1ddf2f51cdad704f8d40ca12b3fa95a1d0d0578af', source => replace(source, '    maxResults?: number;', "    maxResults?: number;\n    format?: 'json' | 'markdown';")],
}
const adaptedHashes = {
  'lib/index.js': '6afec37fb7bb6a69d0baa569a0eedc28e7355d605326b8dad23c901ee5ac828e',
  'lib/provider.js': 'd208b5864e403695bab918b65a7fc163a247f795317dfbf596fed15ea26688f8',
  'lib/client.js': '00d94529028081d5af53d3a55b0f4b2bff5bbfd7df5755850e9f4d56075a91d8',
  'lib/tools/search.js': 'd65f00f192500be75698a91ccb8677df9e873fd90055bc62e73ff9d7c6e7fd6b',
  'lib/tools/batch.js': '63f6836e56a9dca9d2c326e2900431543e945767aaf6fff120ffb4ed097e3bfa',
  'lib/types.d.ts': '5273c5ffa0e4bfe8fff1065db756a3e7d2b109a31f55e2b792a73b3b64b57da9',
  'lib/tools/search.d.ts': '34bbe462c3fb6436d2a808f300617080020f3023d288ec3f598a456bcd05aea8',
  'lib/tools/batch.d.ts': '4e138a7d3a51763b472427c581329fc962b834e7d37f5193e746c0ed9506666c',
}
const sourceManifestSha256 = '1bec2d1e88cbd1c00a88b1086560aec539230ba5c2b2c9cc5753626a685e8aaf'
const adaptedManifestSha256 = 'e0d2ec04d2b28458f64672b90ec0469140ad5f7433aea3a07865f5a4d99f34d2'

export function verifyAnySearchDirectory(directory) {
  const source = text(readFileSync(join(directory, 'package.json'), 'utf8'))
  if (patchAnySearchManifest(source) !== source || sha(source) !== adaptedManifestSha256) throw new Error('AnySearch manifest compatibility adaptation missing or changed')
  const receipt = JSON.parse(readFileSync(join(directory, 'AGENT-PI-ADAPTATION.json'), 'utf8'))
  if (receipt.sourceManifestSha256 !== sourceManifestSha256 || receipt.adaptedManifestSha256 !== adaptedManifestSha256
    || receipt.version !== '0.1.9' || receipt.dsh !== dshVersion || receipt.cordis !== cordisVersion || receipt.schemastery !== schemasteryVersion
    || receipt.license !== 'MIT' || receipt.upstream !== 'https://github.com/anysearch-team/anysearch-dsh'
    || Object.keys(receipt.files || {}).length !== Object.keys(patches).length) throw new Error('AnySearch adaptation receipt invalid')
  for (const [path, [originalSha256]] of Object.entries(patches)) {
    if (sha(readFileSync(join(directory, path))) !== adaptedHashes[path]
      || receipt.files[path]?.originalSha256 !== originalSha256 || receipt.files[path]?.adaptedSha256 !== adaptedHashes[path]) throw new Error('AnySearch adapted source hash mismatch: ' + path)
  }
  return receipt
}

export function patchAnySearchDirectory(directory) {
  const manifestPath = join(directory, 'package.json')
  const manifest = patchAnySearchManifest(readFileSync(manifestPath, 'utf8'))
  if (sha(manifest) !== adaptedManifestSha256) throw new Error('Unreviewed AnySearch manifest; refusing a partial adaptation')
  const receiptPath = join(directory, 'AGENT-PI-ADAPTATION.json')
  const writes = [[manifestPath, manifest]]
  const files = {}
  for (const [path, [originalSha256, patch]] of Object.entries(patches)) {
    const target = join(directory, path)
    const before = text(readFileSync(target, 'utf8'))
    const hash = sha(before)
    const after = hash === originalSha256 ? patch(before)
      : adaptedHashes[path] === hash ? before : undefined
    if (after === undefined) throw new Error('Unreviewed AnySearch source: ' + path)
    if (sha(after) !== adaptedHashes[path]) throw new Error('AnySearch adaptation hash mismatch: ' + path)
    writes.push([target, after])
    files[path] = { originalSha256, adaptedSha256: sha(after) }
  }
  for (const [path, value] of writes) writeFileSync(path, value)
  writeFileSync(receiptPath, JSON.stringify({ upstream: 'https://github.com/anysearch-team/anysearch-dsh', version: '0.1.9', license: 'MIT', dsh: dshVersion, cordis: cordisVersion, schemastery: schemasteryVersion, sourceManifestSha256, adaptedManifestSha256: sha(manifest), changes: [`exact reviewed DSH ${dshVersion} and vendor versions`, 'search count 1..10 and content format', 'safe upstream diagnostics without credential-bearing messages', 'per-request credential resolution retained', 'product probe reuses the registered client and credential reference', 'web_fetch is owned by the host preset and follows per-Agent route availability'], files }, null, 2) + '\n')
  verifyAnySearchDirectory(directory)
  return files
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const verify = process.argv.includes('--verify')
  const directory = process.argv.slice(2).find(value => value !== '--verify') || join(dirname(fileURLToPath(import.meta.url)), '../vendor/anysearch-dsh')
  if (verify) verifyAnySearchDirectory(directory)
  else patchAnySearchDirectory(directory)
  console.log(`AnySearch 0.1.9 reviewed DSH ${dshVersion} adaptation verified`)
}
