# AI V12 — Grounded Presentation + True Streaming

Date: 2026-08-29

Purpose: improve AI presentation quality without changing the deterministic ODOP decision/calculation engine.

Changes:
- Informational modes remain eligible for AI presentation; protected calculation/eligibility/documents/comparison/clarification modes remain untouched.
- Presentation prompt explicitly forbids unsupported acronym expansions, new facts, new numbers, URLs, percentages, agency names and process claims.
- Added post-generation grounding validation for numeric/URL tokens and acronym expansions.
- Streaming output is released to the browser in sentence-sized validated chunks; the provider still streams natively underneath.
- Frontend smooths validated chunks with a visible typewriter queue.
- Presentation output defaults to a compact 72-token budget in `.env.example`.
- Existing deterministic answer is appended as authoritative detail after the AI presentation.

Safety:
- AI cannot calculate, select an unverified scheme, or modify canonical data.
- Validation failure falls back to the deterministic answer.
- No changes to mainHandler, calculator, schemeData, universal semantic interpreter, or canonical JSON data.

Verification performed in build workspace:
- JS syntax checks: PASS
- AI presentation grounding regression: 4/4 PASS
