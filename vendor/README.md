# Vendored DSH plugins

Agent Pi DSH 3.9.7 for Apple Silicon uses the official DSH 0.4.0-alpha.1 master sync commit `c6539ebc8944965a06ebcc78df817f79feaea9fb` (syncing `dsh-v0.3.0-rc.5`, advancing from `0.3.0-rc.4` / `140960b1`) and its frozen dependency lock. Official Team support is part of the native base/web bundles, with a per-session switch.

| Directory | Bundled version | Product role |
|---|---|---|
| dshmarket | 1.88.8 | Settings plugin market, with host peer gates, Electron restart and managed-component protection retained. |
| anysearch-dsh | 0.2.0 | Native search and fetch provider, settings and tools adapted for 0.4.0-alpha.1. |
| dsh-super-injector | 0.3.5 | Local plugin injection host; incompatible legacy DOM settings section stays disabled. |
| dsh-router-standard | 0.3.0 | Optional routing preset with the product session and prompt integration. |
| dsh-univer-office | On demand only | Official npm package 0.8.2 declares `^0.3.0-rc.1` peers; awaiting upstream 0.4.0-compatible release. No Office plugin or Pro SDK is bundled. |
| dsh-unlimited-effort | 0.5.0 | Opt-in reasoning prompt in the highest supported effort tier. Task and review controls remain authoritative. |
| dsh-genui | not bundled | Retired from factory profile; market installation remains a user choice. |
| dsh-vision-router | not bundled | Retired; official DeepSeek model handles native images. |

## Product compatibility changes

- Market: `compatibility.js` preserves the known IM boundary and the application-managed Team/compaction state. `src/verify.ts`, `hot.ts` and `routes.ts` retain these checks around activation and mutations. `src/restart.ts` delegates supervised restarts to Electron; the client uses the desktop relaunch API when present. Upstream's newer approval, rollback, dependency and origin checks remain in place. Anonymous market telemetry requires a saved user opt-in. Mainline uses the Office catalog for on-demand installation. `node scripts/build-dshmarket.mjs` rebuilds the adapted host/client using the existing DSH toolchain. Source and compiled artifacts are shipped together.
- Market runtime: `js-yaml` and `undici` are pinned by tender-host's production lock and wired locally during profile initialization; schemastery resolves to the bundled DSH package. No dependency is downloaded on application launch.
- AnySearch 0.2.0 is pinned to DSH 0.4.0-alpha.1, Cordis 4.2.2-alpha.1 and Schemastery 3.20.2-alpha.1. The adaptation records hashes in `AGENT-PI-ADAPTATION.json`, limits search results to 1–10, strips credential-bearing errors and leaves web_fetch registration to the host.
- Injector: the product supplies React settings and removes the global rejection shield so host startup diagnostics remain effective. Reapply these bounded changes with `scripts/patch-super-injector.mjs`. Package pins and archive integrity are recorded in `core-plugins.pin.json` and the individual pins.
- The Office entry is available from the official plugin channel. The `office-on-demand.pin.json` receipt records the reviewed package and its owner-only route adaptation. The archive stays outside the application. The legacy materializer pin applies only to older builds.
- User-installed registry plugins remain user-owned; upgrading the application does not install, update or remove the user's IM/mail packages. Their data and configuration are preserved. Incompatible IM generations and email builds still calling removed settings.register stay inactive with a concrete compatibility reason instead of breaking startup.

Developer-only DSH `.agents/skills` are excluded from the product runtime. The product skill directory is discovered through native DSH skills; file-delivery and report references load on demand. Templates and knowledge selections remain explicit user actions.

The 3.9.3 mainline review is recorded in `release/core-plugin-audit-3.9.3.json`. Super Injector 0.3.5 is the latest published release; 0.3.6 is an unreleased source version. Writing-DNA retains the reviewed MIT commit: the newer source adds a noncommercial restriction and is not shipped in customer document workflows.
