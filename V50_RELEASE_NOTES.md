# V50 — Targeted Live AI/Comparison Fix

## Scope
- Preserve V49 core behavior.
- Resolve pending numeric comparison selections before the generic external-knowledge boundary.
- Give the preloaded Local GGUF provider a realistic first-token watchdog (45s default; configurable up to 60s) while keeping remote providers at a 10s default.

## Preserved
- Existing deterministic routing, calculators, comparison handler, family normalization, and AI OFF hard gate.

## New regression tests
- `test/ai_v50_boundary_selection_order.test.js`
- `test/ai_v50_local_stream_timeout_policy.test.js`
