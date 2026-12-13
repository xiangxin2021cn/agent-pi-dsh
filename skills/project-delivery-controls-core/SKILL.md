---
name: project-delivery-controls-core
description: Establish and audit an independent Delivery Workspace from explicit implementation-stage inputs. Use for project execution control, approved baselines, progress, resources, procurement, cost, cash flow, risk, change, and reporting; tender data is optional evidence only.
---

# Project Delivery Controls Core

Keep a versioned workspace workpaper in the project outputs. `delivery_audit` checks supplied JSON only. It cannot save data, inspect files, or grant approvals.

## Guardrails

- Use only files and knowledge items explicitly selected by the user.
- Do not scan the working directory.
- Register direct project sources before approving any local baseline.
- Treat tender and enterprise-knowledge imports as a frozen evidence snapshot with an immutable
  hash, producer revision, and explicit user confirmation.
- A snapshot may corroborate a delivery record but cannot approve a contract, scope, programme,
  budget, organization, or progress baseline by itself.
- Do not read or write Tender Workspace or Investment Workspace private files.
- Do not silently refresh a snapshot after its producer changes.
- Do not share project workpapers across plugins without explicit user approval.
- Keep conflicting and stale knowledge evidence visible until resolved.
- Do not spawn nested agents.

## Workflow

1. Confirm the delivery project ID, data date, currency, and selected direct source files.
2. Pause for user confirmation when the approved contract, scope, programme, budget, organization,
   progress cut-off, or governing revision is ambiguous.
3. Read `delivery_audit` with action=schema and prepare the workspace object. Never invent source hashes or approval states.
4. Record user-owned inputs; retain hashes and source revisions.
5. If requested, import a user-approved tender or knowledge artifact as a frozen snapshot. Never
   make another plugin's live directory a delivery dependency.
6. Link each local baseline to an active direct source. Verified snapshots may supplement it.
7. Record knowledge uses as corroborating, contradicting, derived, or superseding local evidence.
8. Call `delivery_audit` with action=validate and json containing {"workspace":...} as a JSON string. Correct broken evidence and unresolved conflicts before any approved-baseline
   or period-close claim.
9. Preserve the audit result and outstanding exceptions with the project workpaper. Do not publish automatically.

Core readiness means the delivery project has active direct inputs and internally valid evidence.
It does not approve later programme, cost, cash-flow, change, or reporting capability packs.
