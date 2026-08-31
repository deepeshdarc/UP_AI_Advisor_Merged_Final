# ODOP AI V54 — Environment-Controlled Runtime Limits

## Scope
This patch centralizes runtime-tunable AI and search/recommendation limits into `.env` while preserving the existing V54 defaults and deterministic business logic.

## AI policy
The AI presentation budget is controlled by:
- `AI_PRESENTATION_MAX_TOKENS`
- `AI_PRESENTATION_MAX_TOKENS_MIN`
- `AI_PRESENTATION_MAX_TOKENS_MAX`

Other AI runtime controls now also have `.env` policy entries for general output, understanding, verification, recommendation, timeouts, first-token/stall watchdogs, Ollama presentation context, and presentation prompt sizes.

## Search policy
Search/recommendation runtime limits are controlled by the `SEARCH_*` entries in `.env`, including:
- default result limit / max result limit
- single-result and high-precision thresholds
- targeted lookup limit
- ambiguity candidate display limit
- recommendation result and candidate-pool sizing
- expansion alternatives limit
- multi-scheme result limit

Existing effective defaults are unchanged.

## Safety boundary
No scheme facts, calculation rules, eligibility logic, comparison logic, deterministic answer authority, or milestone behavior is intentionally changed by this centralization patch.
