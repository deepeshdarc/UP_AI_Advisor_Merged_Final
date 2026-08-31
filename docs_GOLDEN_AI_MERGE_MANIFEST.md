# Golden + AI Merge Manifest

## Baseline
The source is the supplied golden ODOP archive. The golden deterministic engine, datasets, calculation rules, comparison logic, recommendation logic, session model, and certification/test artifacts were preserved.

## New AI sidecar
Added:
- `services/questionUnderstanding.js` — deterministic understanding plus optional AI enrichment.
- `services/localLlamaService.js` — Ollama JSON-NLU adapter using the existing `llama3.2:3b` setup.
- `services/aiPresentationBridge.js` — optional presentation-only formatter; protected modes are never rewritten.
- `/api/understand` — diagnostic endpoint for AI/question understanding only.

## Minimal core hooks
Modified only:
- `routes/api.js` — invokes question understanding, stores it as session diagnostic context, and optionally applies safe presentation formatting.
- `services/queryParser.js` — in advisory mode only, fills missing age/amount/name/district/registry-validated entity facts from AI. Deterministic intent remains authoritative.

## Safety model
- `AI_UNDERSTANDING_MODE=shadow`: AI is diagnostic only.
- `AI_UNDERSTANDING_MODE=advisory`: AI enriches missing facts but cannot override a clear deterministic intent.
- `AI_UNDERSTANDING_MODE=off`: pure golden behavior.
- `AI_PRESENTATION_MODE=off`: certified default.
- `AI_PRESENTATION_MODE=safe`: optional non-protected informational formatting only.

## Rollback
Original golden copies of the two modified core files are stored under:
`golden_core_original/routes/api.js`
`golden_core_original/services/queryParser.js`

## Verification completed in this environment
- `node --check` passed for all new/modified JavaScript files.
- Golden `production_regression.js`: PASS, exit 0.
- Golden `test-calculations.js`: PASS, exit 0.
- AI advisory parser smoke test: PASS; deterministic intent remains authoritative and only missing facts are enriched.

## Important
The original 714/714 golden certification remains the reference certification. Do not call the merged build a new golden until the full certification suite is rerun with AI off/shadow first, then advisory mode separately.
