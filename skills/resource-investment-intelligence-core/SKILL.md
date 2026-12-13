---
name: resource-investment-intelligence-core
description: Establish and audit an independent Resource Investment Intelligence workspace from explicit investment inputs, with frozen cross-plugin knowledge snapshots and approved local assumptions.
---

# Resource Investment Intelligence Core

Keep a versioned workspace workpaper in the project outputs. `investment_audit` checks supplied JSON only. It cannot save data, inspect files, or grant approvals.

## Guardrails

- Use only user-selected investment sources and registered Investment Workspace records.
- Do not scan the working directory.
- Do not read Tender Workspace or Delivery Workspace private files.
- Share cross-plugin evidence only through an immutable enterprise knowledge snapshot with producer,
  workspace revision, managed path, content hash, approval state, import time, and user confirmation.
- A tender, delivery, investment, or knowledge snapshot may corroborate local analysis but cannot be the sole basis for an approved assumption or investment decision.
- Require at least one active direct investment source and one approved local assumption set.
- Keep conflicted, stale, unverified, superseded, and withdrawn evidence visible.
- Do not share project workpapers across plugins without explicit user approval.
- Do not spawn nested agents.

## Workflow

1. Confirm working directory, investment project ID, stage, base currency, valuation date, and direct sources.
2. Pause for user confirmation when mandate, stage, currency, valuation date, source revision,
   assumption ownership, or snapshot relevance is ambiguous.
3. Read `investment_audit` with action=schema and prepare the workspace object. Never invent source hashes or approval states.
4. Register direct sources with identity, type, revision, hash, and status.
5. Import optional cross-plugin publications only as frozen snapshots; never follow private-store paths.
6. Register approved local assumption sets with active direct evidence.
7. Record explicit knowledge-use relationships and verification state.
8. Call `investment_audit` with action=validate and json containing {"workspace":...} as a JSON string and resolve direct-input, assumption, snapshot, conflict, and staleness findings.
9. Preserve the audit result and outstanding exceptions with the project workpaper. Do not publish automatically.

Report workspace revision, stage, readiness, direct-source count, snapshot count, approved assumption
sets, knowledge conflicts, and audit path. Core readiness does not approve technical, market, legal,
financial, transaction, or investment-committee conclusions.
