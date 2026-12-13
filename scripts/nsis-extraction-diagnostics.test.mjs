import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'

const repository = resolve(import.meta.dirname, '..')
const write = (path, body) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, body) }
const nsis = value => value.replaceAll('$', () => '$$').replaceAll('"', '$\\"')

test('real NSIS retains extraction status and missing paths across rollback without reporting success as failure', {
  skip: process.platform !== 'win32' && 'Windows NSIS fixture', timeout: 60000,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'agent-pi-nsis-extract-report-'))
  t.after(() => { assert.ok(resolve(root).startsWith(resolve(tmpdir()) + sep)); rmSync(root, { recursive: true, force: true }) })
  const compiler = [process.env.MAKENSIS, process.env['ProgramFiles(x86)'] && join(process.env['ProgramFiles(x86)'], 'NSIS/makensis.exe')].find(path => path && existsSync(path))
  const archiver = join(repository, 'apps/desktop/dist-nsis/7za.exe')
  assert.ok(compiler && existsSync(archiver), 'NSIS and the packaged 7za are required')
  const source = readFileSync(join(repository, 'scripts/nsis/setup.nsi'), 'utf8')
  const block = source.match(/  DetailPrint "Extracting Agent Pi DSH\.\.\."[\s\S]*?  extract_ok:/)?.[0]
  assert.ok(block, 'The production extraction transaction is required')
  const observedBlock = block.replaceAll('$PLUGINSDIR', '$ProbePluginsDir')
    .replace(/^\s*MessageBox[^\r\n]*$/gm, '    FileOpen $9 "$INSTDIR\\observed.txt" w\n    FileWriteUTF16LE /BOM $9 "$7$\\r$\\n$6$\\r$\\n$8"\n    FileClose $9')
    .replace(/^\s*Abort\s*$/gm, '    Quit')
  const required = ['agent-pi-DSH.exe', 'resources/app.asar', 'resources/runtime/node/node.exe',
    'resources/runtime/node/msvcp140.dll', 'resources/runtime/node/vcruntime140.dll', 'resources/runtime/node/vcruntime140_1.dll',
    'resources/runtime/deepseek-harness/apps/cli/lib/bin.js', 'resources/runtime/product/scripts/repair-dsh-links.mjs',
    'resources/runtime/product/scripts/installer-univer-lifecycle.mjs']
  for (const value of ['corrupt-archive', 'missing-required-file', 'success']) await t.test(value, () => {
    const area = join(root, value), plugins = join(area, 'plugins'), install = join(area, 'install')
    mkdirSync(plugins, { recursive: true })
    copyFileSync(archiver, join(plugins, '7za.exe'))
    const payload = join(plugins, 'payload.7z'), inputs = join(area, 'payload')
    if (value === 'corrupt-archive') write(payload, 'Not a valid 7z archive')
    else {
      for (const path of required) if (value !== 'missing-required-file' || path !== required.at(-1)) write(join(inputs, path), `Fixture ${path}`)
      const packed = spawnSync(archiver, ['a', '-t7z', '-mx=0', '-bd', payload, '.'], { cwd: inputs, encoding: 'utf8', windowsHide: true, timeout: 15000 })
      assert.equal(packed.status, 0, packed.stderr)
    }
    const binary = join(area, 'report-probe.exe'), script = join(area, 'report-probe.nsi')
    write(script, `Unicode true\nSilentInstall silent\nAutoCloseWindow true\nRequestExecutionLevel user\n!include "LogicLib.nsh"\n!define PRODUCT_EXE "agent-pi-DSH"\nVar ProbePluginsDir\nOutFile "${nsis(binary)}"\nFunction RollbackUniverVendor\nStrCpy $0 "clobbered-code"\nStrCpy $6 "clobbered-path"\nStrCpy $8 "clobbered-summary"\nFunctionEnd\nFunction RollbackAppAsar\nStrCpy $0 "clobbered-again"\nFunctionEnd\nSection\nStrCpy $INSTDIR "${nsis(install)}"\nStrCpy $ProbePluginsDir "${nsis(plugins)}"\nSetOutPath "$INSTDIR"\n${observedBlock}\nFileOpen $9 "$INSTDIR\\success.txt" w\nFileWrite $9 "success"\nFileClose $9\nSectionEnd\n`)
    const compiled = spawnSync(compiler, ['/V2', '/INPUTCHARSET', 'UTF8', script], { encoding: 'utf8', windowsHide: true, timeout: 15000 })
    assert.equal(compiled.status, 0, `${compiled.stdout}\n${compiled.stderr}`)
    const run = spawnSync(binary, [], { windowsHide: true, timeout: 15000 })
    assert.equal(run.status, value === 'success' ? 0 : 3, run.error?.message)
    assert.equal(existsSync(join(install, 'success.txt')), value === 'success')
    if (value === 'success') assert.equal(existsSync(join(install, 'observed.txt')), false)
    else {
      const result = readFileSync(join(install, 'observed.txt')).subarray(2).toString('utf16le')
      const [code, detail, ...summary] = result.split('\r\n')
      assert.equal(code, value === 'corrupt-archive' ? '2' : '0')
      assert.ok(!result.includes('clobbered'), result)
      if (value === 'corrupt-archive') {
        assert.match(detail, /Archive extraction failed/)
        // ExecToStack may return no text for a quickly exited process. The
        // original exit status and stage remain authoritative in that case.
        assert.ok(summary.join('\r\n').length <= 384)
      } else assert.ok(detail.includes('resources\\runtime\\product\\scripts\\installer-univer-lifecycle.mjs'), detail)
    }
  })
})
