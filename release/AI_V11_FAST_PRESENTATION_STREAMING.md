# AI V11 — Fast Presentation + True Streaming

Purpose: improve the user-facing AI presentation experience without changing deterministic scheme resolution, calculations, ambiguity, context, or canonical data.

Changes:
- Compact, question-scoped presentation evidence.
- Overview questions no longer send documents/process/large fields to the model.
- Short AI presentation target (about 80 words / 6 bullets; max 140 tokens).
- Ollama keep-alive to reduce repeated model-load latency.
- True provider streaming retained.
- Streaming response appends the original deterministic verified answer after the short AI introduction.
- First-token and stall watchdogs remain enabled.
- SHADOW remains non-blocking.
- Protected calculation/eligibility/comparison/clarification paths remain outside AI presentation.

Rollback: set AI_MODE=off (or AI_ENABLED=false) to return to deterministic operation.
