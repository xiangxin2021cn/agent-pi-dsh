# Third-party notices

## 3.9.7 macOS local build

The Apple Silicon build uses DeepSeek Harness 0.4.0-alpha.1 (master sync of
0.3.0-rc.5) from
https://github.com/deepseek-ai/deepseek-harness/commit/c6539ebc8944965a06ebcc78df817f79feaea9fb
(previous 3.9.7 baseline: 0.3.0-rc.4 at
`140960b16adc6c80927c1805077e182efd3b1db7`).
The bundled market 1.88.8, AnySearch 0.2.0, Unlimited Effort 0.5.0,
Router Standard 0.3.0 and Super Injector 0.3.5 retain their respective
licenses and notices. Source locations and adaptation receipts are listed
in `vendor/core-plugins.pin.json`. The official Office plugin
(https://www.npmjs.com/package/dsh-univer-office/v/0.8.2) remains excluded
from the distributed application and awaits an upstream 0.4.0-compatible
release (0.8.2 declares `^0.3.0-rc.1` peers).
The engineering workbook exporter uses the same SheetJS CE 0.20.3 archive
as the official DSH preview client. Its Apache-2.0 license is included
with the installed xlsx module (https://sheetjs.com/).

## 3.9.6 mainline

DeepSeek Harness 0.3.0-rc.1 is pinned at `bb6cdc38265d7e445b9ae6e18ff025cc918a9b87`
from https://github.com/deepseek-ai/deepseek-harness. Its own license and notices
remain in the upstream source. Office continues to be installed on demand.

DSH Market 1.88.1, AnySearch 0.1.9 and Router Standard 0.3.0 retain their
upstream license files. See vendor/core-plugins.pin.json, the per-plugin
adaptation receipts and vendor/dsh-router-standard.pin for provenance.
The optional Office plugin uses dsh-univer-office 0.7.0.

The public Windows hotfix.1 installer uses the clean CAD viewer and the
3.9.6 LibreDWG host decoder, with corresponding source archives provided
in the release. Lightweight IFC4 export runs in the application. The
installer does not bundle the native CAD candidate, IfcOpenShell, CGAL,
the Univer Office distribution or the Univer Pro SDK.

## 3.9.6 local Windows CAD candidate

The optional Windows x64 DWG reader uses ACadSharp 3.8.67 under MIT.
Its NuGet package records upstream commit `66e5ca98e93ee7de7a68ef661d64d8acc01a16e7`.
The self-contained helper includes Microsoft .NET Runtime 10.0.16.
The ACadSharp and .NET licenses and runtime third-party notices are
installed beside `AgentPiCadNative.exe` in this candidate.

## 3.9.4 local Windows CAD candidate

The native DWG candidate uses ACadSharp 3.8.60 under MIT. The exact NuGet
package identifies upstream commit `3a6bc59164f23529a4367a204c22710e821ea4df`.
The self-contained Windows x64 helper includes Microsoft .NET Runtime 10.0.15.
In this candidate, the original ACadSharp license, .NET license and runtime
third-party notices are installed beside `AgentPiCadNative.exe`. The helper
reads the source drawing directly. Technical evaluation and software license
provenance are recorded separately in [the migration record](docs/mainline-license-migration.md).

## 3.9.3 public release

Univer Office integration remains available as an optional plugin installed
through the official DSH plugin manager. The public mainline installers
omit the Univer Office distribution and Univer Pro SDK. Existing
user-managed installations are loaded from the user's own profile.
Historical notices below describe their respective releases.


## 3.8.7 component update

The official DSH master snapshot is fixed at
`ce7073d51254c26cd63b22a60835b8f948deb447` (package version
`0.2.2-alpha.2`). This is a source snapshot, not a newly named upstream release.
The original upstream source remains unmodified.

The product upgrades Electron to 45.2.0, Node.js LTS to 24.22.2, Codex CLI
to 0.166.0, Canvas to 1.1.0, marked to 18.1.2, DSH Market to 1.73.6 and
the complete official Univer Office distribution to 0.3.9. Their original
licenses and immutable package/source provenance remain included. Univer
retains exchange binding 1.0.4 and formula binding 1.0.3 in the exact
production dependency lock. Earlier version sections below are historical.

Sources: https://github.com/deepseek-ai/deepseek-harness/commit/ce7073d51254c26cd63b22a60835b8f948deb447,
https://github.com/electron/electron/releases/tag/v45.2.0,
https://nodejs.org/dist/v24.22.2/SHASUMS256.txt,
https://github.com/dream-num/dsh-univer-office/tree/v0.3.9,
https://github.com/openai/codex/tree/rust-v0.166.0,
https://registry.npmjs.org/dshmarket/1.73.6.

## huashu-report

Source: https://github.com/alchaincyf/huashu-report
Pinned commit: `bdc08bee5077462e1300431408c5237438a22d00`.
Copyright (c) 2026 alchaincyf. MIT License; the full notice is retained in
`skills/huashu-report/LICENSE` with the upstream references, assets and corpus.
Agent Pi adds `AGENT-PI-ADAPTATION.md`, a pointer in `SKILL.md`, and
`assets/check_runtime.py`; `assets/render.py` is modified for Windows file URLs,
explicit UTF-8 and subprocess failure reporting. `assets/chart.py` handles
all-zero and all-negative paired bar data. These additions do not change
the upstream MIT terms or the application's GPL-3.0-only distribution license.

## Agent Pi business core package

`@agent-pi/business-core` 2.2.4 is a locally developed Agent Pi component in
`packages/business-core`. Its package manifest declares `Apache-2.0`, and the
complete Apache License 2.0 text is distributed beside it as
`packages/business-core/LICENSE`.

This component first entered this repository at commit
`699c05a88723b14e785c0eb75ce041d05a99e0e8`; it is not imported from a
separate upstream project. Neither the component's current source nor its
repository history contains a package-level `NOTICE`, so this distribution
does not claim or synthesize one.

## dsh-super-injector

Agent Pi DSH distributes `@dsh-external/dsh-super-injector` 0.3.5 from the
upstream `v0.3.5` release, pinned locally by `vendor/dsh-super-injector.pin`.
The tag resolves to commit `735c212b136e3fb3f9769e1f07266cd091570a55`,
and the release archive is identified by
`sha256:49dc9c868704da0e73658976b37b55050bfefa8c22be5606dc290cdb77906f41`.

Source: https://github.com/yjh051108/dsh-super-injector/tree/v0.3.5

The upstream package manifest declares `BSD-3-Clause`. The tagged source tree
and the published release archive contain no `LICENSE` or `NOTICE` file. To
make the declared terms available in every Agent Pi source and binary
distribution, the standard BSD 3-Clause text is carried as
`vendor/dsh-super-injector/LICENSE`; its 2026 `yjh051108` attribution follows
the author identity on the tagged commit. No upstream `NOTICE` is claimed or
synthesized.

## dsh-univer-office integration

### 3.8.8 update to Office 0.4.0

The complete official `dsh-univer-office` 0.4.0 distribution is pinned to
`b16565732104b17f1b27e31f0c11e222b6398a6c` under Apache-2.0. Its Host,
Gateway, Worker, Viewer, render assets, skills and full license are retained.
The upstream SQLite persistence layer now uses Node.js `node:sqlite` and no
longer ships the retired libsql upgrade worker or libsql dependency closure.
Exchange binding 1.0.4 and formula binding 1.0.3 remain in the frozen runtime
lock. Archive integrity and the complete file inventory are recorded in
`vendor/dsh-univer-office.pin` and the materialized vendor receipt.

Sources: https://github.com/dream-num/dsh-univer-office/tree/v0.4.0,
https://registry.npmjs.org/dsh-univer-office/0.4.0.

### Earlier 0.3.7 integration

Agent Pi DSH distributes the complete official `dsh-univer-office` 0.3.7
package, pinned by `vendor/dsh-univer-office.pin`. Agent Pi integrates it with
DSH 0.2.1-alpha.5 through the product's compatibility adapter. The upstream package declares Apache-2.0;
its original LICENSE, bundled Gateway, Viewer, workers, converters and license
materials are retained in the verified package inventory. Platform runtime
dependencies are installed from the tracked production lock and retain their
own upstream terms. The package license does not relicense separately licensed
dependencies; upstream authorization checks and license files are unchanged.

The 0.3.7 official manifest declares both native worker packages:
`@univerjs-pro/exchange-node-binding` 1.0.1 and
`@univerjs-pro/engine-formula-rust-binding` 1.0.1.
The production lock includes matching platform binaries and original licenses.
Upstream also includes the Viewer WebSocket session-ticket and text/binary
framing fixes. The product retains the original official host bytes, authorization and
workspace scope checks. Upstream natively supports the current list-slot and
entry-backed settings contracts; no product host or client patch is applied.

Source: https://github.com/dream-num/dsh-univer-office

## 3.8.5 bundled host dependency pins

The DSH source is pinned by `DSH_PIN` to official commit
`22ddee3792402c3e70ec5f86a63c3e3e895a2f60` (0.2.1-rc.3 source snapshot).
The product host separately pins Codex CLI 0.164.0, Canvas 1.0.13 and undici
7.30.1 in its production package lock; upstream DSH keeps its own locked
Codex provider dependency. Electron is pinned to 45.0.0 for the standard
desktop distribution. The Windows bundled Node runtime is the official
24.22.1 LTS x64 distribution (https://nodejs.org/dist/v24.22.1/).
The Intel Monterey compatibility build retains its
separate Electron 43 pin and source-built native dependency checks.

AnySearch 0.1.8 and DSH Market 1.70.0 retain their MIT licenses. Their official
npm archive integrity, source commits and product adaptations are recorded in
`vendor/core-plugins.pin.json` and each plugin's `AGENT-PI-ADAPTATION.json`.
Product compatibility gates do not replace the original licenses.

Sources: https://github.com/openai/codex/tree/rust-v0.164.0,
https://github.com/Brooooooklyn/canvas/tree/v1.0.13,
https://github.com/nodejs/undici/tree/v7.30.1,
https://github.com/electron/electron/tree/v45.0.0,
https://github.com/anysearch-team/anysearch-dsh/tree/v0.1.8,
https://github.com/dsh-market/dsh-market/tree/b27986ab35d5834a54e0fe5113adc1e1ff11a95c.

## VectifyAI/PageIndex

Agent Pi DSH includes a small TypeScript adaptation of the Markdown heading
hierarchy algorithm and compatible tree-field semantics from PageIndex,
pinned for review at commit `9fee239b174fcc205fec28df105e519ac7171522`.
The PageIndex Python runtime, LiteLLM integration, OpenAI SDK integration and
OpenKB are not bundled.

Source: https://github.com/VectifyAI/PageIndex

MIT License

Copyright (c) 2025 Vectify AI

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

## MLightCAD DWG viewer (3.6.0)

The 3.6.0 CAD integration bundles these packages into the isolated CAD
viewer under `bundles/tender-web/lib/cad-viewer`:

- `@mlightcad/cad-simple-ui-plugin` 1.6.3 — MIT
- `@mlightcad/cad-simple-viewer` 1.6.3 — MIT
- `@mlightcad/data-model` 1.14.3 — MIT
- `@mlightcad/libredwg-converter` 3.14.3 — its package manifest declares GPL-3.0
- `@mlightcad/libredwg-web` 0.7.10 — its package manifest declares GPL-3.0
- Source Han Sans CN 2.005 — SIL Open Font License 1.1

Sources:

- https://github.com/mlightcad/cad-viewer
- https://github.com/mlightcad/realdwg-web
- https://github.com/mlightcad/libredwg-web
- https://github.com/mlightcad/mtext-renderer
- https://github.com/mlightcad/mtext-parser
- https://github.com/mlightcad/shx-parser
- https://github.com/adobe-fonts/source-han-sans

The emitted viewer includes its dependency inventory in
`cad-viewer/THIRD_PARTY_NOTICES.md` and license copies in
`cad-viewer/licenses/`. In particular, `GPL-3.0.txt` accompanies the
worker/WASM conversion runtime. The inventory preserves the upstream
`@mlightcad/libredwg-converter` LICENSE text verbatim and explicitly records
that its MIT text conflicts with the package manifest's GPL-3.0 declaration.
The release corresponding-source archive contains the exact tagged source
exports for all MLightCAD packages listed here; other permissive production
dependencies retain exact source-acquisition metadata in the archived lockfile.

The MLightCAD MIT packages carry this notice:

MIT License

Copyright (c) 2026 mlightcad

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

This 3.6.0 integration follows the conservative GPL-3.0-only distribution
route. Release packaging accepts only the clean rebuilt worker/WASM and its
matching receipt, corresponding-source archive and checksum. A package
`LICENSE` file that conflicts with its manifest is not used to relax the
manifest's GPL-3.0 declaration; third-party MIT components retain their own
terms.

The unmodified `SourceHanSansCN-Regular.otf` Simplified Chinese subset is used
as the offline CAD text fallback. Copyright 2014-2025 Adobe, with Reserved Font
Name `Source`. Its complete SIL Open Font License 1.1 text is included as
`cad-viewer/licenses/SourceHanSansCN-OFL-1.1.txt` and beside the font payload.

## Patched CAD host decoder

The agent's DWG-to-DXF conversion uses a separately rebuilt LibreDWG Web
0.9.11 host decoder with a minimal bit-position arithmetic patch. It is
distributed under GPL-3.0-only, with its license, exact build receipt and
matching corresponding source under `bundles/tender-host/lib/cad-decoder`.
The original clean-built CAD viewer files and their source identity are retained.
The default `cad-viewer/host-decoder/` HTTP namespace reuses those front-end
files and serves a matched parser worker and WASM from this patched decoder.
`scripts/cad-browser-decoder-release.json` binds both builds and sources.
The 3.9.6 host also uses @mlightcad/data-model and common 1.16.21 (MIT),
geometry-engine and graphic-interface 3.16.21 (MIT), @mlightcad/libredwg-converter
3.16.21 (GPL-3.0) and emf-converter 5.0.15 (Apache-2.0).
The original viewer receipt does not authorize the patched binary, which retains
its independent host receipt, GPL license and corresponding source. See `docs/cad-dwg-conversion.md` and
`scripts/build-cad-host-clean.sh` for the patch and rebuild instructions.

## Local project plan engine (MPXJ)

MPP, Project XML and Primavera P6 previews use MPXJ 16.10.0 (LGPL-2.1-or-later)
with a local Java 17 runtime. The unmodified MPXJ jar, dependency source archives,
upstream license files and rebuild instructions are distributed in
`bundles/project-plan`. See `bundles/project-plan/THIRD_PARTY_NOTICES.md` for
component licenses, corresponding-source locations and replacement instructions.

## Microsoft Visual C++ runtime for Windows

The Windows installer and bundled Node runtime include Microsoft Corporation’s
64-bit Visual C++ runtime libraries (14.44.35208.0) for native Office bindings.
The Microsoft-signed DLLs are distributed unmodified. The original license is
provided beside them in `resources/runtime/node/MSVC-LICENSE.rtf`.

## Official DSH Office runtime

DSH 0.1.7-rc.2 includes `@deepseek-ai/libreoffice-kit` 0.1.1 (MPL-2.0),
from https://github.com/deepseek-harness/libreoffice-kit. Its matching platform
engine is distributed with the upstream integrity manifest, `sources/` recipes
and patches, and `licenses/` notices intact. Windows/macOS use native engines;
Linux uses the upstream WASM engine. These terms do not change Univer licensing.

## dsh-unlimited-effort

The bundled dsh-unlimited-effort 0.4.1 is distributed under the MIT license.
Agent Pi adapts its prompt context and session switch to the DSH host.
The upstream copyright notice is included in `vendor/dsh-unlimited-effort/LICENSE`.

Source and archive integrity are recorded in `vendor/core-plugins.pin.json`.
https://github.com/lizilong1993/dsh-unlimited-effort
