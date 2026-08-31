# UP AI Advisor — Final Merge & Audit (2026-08-31)

## Build decision
AI_Test is the canonical production base. Qwen/`AI_Test.zip` strengths were merged selectively: adversarial certification corpus, benchmark runner/tooling, and regression-oriented assets. The Qwen runtime was **not** allowed to overwrite the canonical deterministic engine or canonical scheme data.

## Current contents
- 41 canonical scheme records + 14 services in `public/`.
- `public/officialResources.json` contains current official government hubs and verified scheme/document links.
- District directory covers Varanasi, Jaunpur, Ghazipur and Chandauli with DIC contact guidance. Ghazipur/Chandauli entries carry explicit verification warnings where the evidence is not fully authoritative.
- Hindi UI fields were filled where safe. Missing official facts were replaced with explicit “current record has no detail; verify official source” guidance rather than invented facts.
- Official GO/document links are shown on scheme detail/portal responses. Direct PDF links are stored only when verified; otherwise the official scheme page is used as the document hub.
- AI remains subordinate to deterministic/source-grounded outputs; the AI presentation layer cannot be treated as a new factual source.

## Final tests executed in this environment
- JavaScript syntax sweep: **254/254 files passed**.
- Qwen adversarial certification: **714/714 passed**; runtimeExceptions=0; foreignEvidence=0; oracle mismatches=0; unknownMode=0; failClosedInvariant=true.
- Direct user-facing core smoke: **10/10 passed**.
- Natural-language ambiguity audit: **96 pass / 4 review / 0 fail**. Reviews are conservative routing cases, not runtime failures.
- Intent-aware ambiguity: **10/10 passed**.
- Universal ambiguity: **10/10 passed**.
- Multi-intent: **3/3 passed**.
- Long-question understanding: **1/1 passed**.
- Context lifecycle: **3/3 passed**.
- Calculation follow-up requirements: **4/4 passed**.
- Source verification dates: **41 reviewed records; 0 untouched**.
- Exact process source traceability: **14/14 exact process records**; remaining records intentionally use guided process templates rather than fabricated scheme-specific steps.
- Data consistency audit: **0 findings**.
- ODOP CFC current-rule internal contract: **6/6 passed**.
- Source reconciliation: **3/3 passed**.
- Knowledge-boundary: **5/5 blocked invalid OOD requests + 4/4 valid definitions preserved**.
- Security static audit: **PASS**.
- F12 error security: **10/10**.
- F13 admin allowlist: **12/12**.
- F6 upload security: **PASS**.
- F9 Udyam Assist routing: **4/4**.
- V16.2 routing regression: **6/6**.

## Important source-quality limitation
The current official ODOP CFC PDF itself contains an internal rule tension: it states up to 90% State assistance for projects up to ₹15 crore, while also listing SPV contribution slabs of 10%/20%/30% for different ranges up to ₹10 crore. The merged build preserves the existing deterministic calculation contract but now surfaces this source conflict and advises proposal/GO-level confirmation before treating a CFC funding split as sanction-final.

## Environment limitation
The sandbox did not have project `node_modules`; repeated `npm install/npm ci` attempts timed out before dependency installation. Therefore live HTTP-server testing through Express could not be completed here. Core `mainHandler` runtime tests, 714-case certification, syntax, routing, calculation, context and security-contract tests were executed directly. A normal local installation using the supplied `package-lock.json` is required before starting `server-improved.js`.

## Recommended production principle
Treat official government sources + canonical structured data + deterministic calculators as the source of truth. Keep LLM output in a constrained explanation/presentation role, and fail closed when current official sources conflict or when required calculation inputs are missing.
