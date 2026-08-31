# AI V10 — Compact Presentation + Stall Safety

AI presentation now uses compact verified evidence, short output limits, true provider streaming, and explicit first-token/stall watchdogs. Calculation rules are excluded from presentation evidence. Client disconnects and provider stalls are handled separately so stalled AI streams fall back to the deterministic verified response.

Default presentation settings:
- AI_PRESENTATION_MAX_TOKENS=180
- AI_PRESENTATION_TIMEOUT_MS=30000
- AI_STREAM_FIRST_TOKEN_TIMEOUT_MS=20000
- AI_STREAM_STALL_TIMEOUT_MS=10000
