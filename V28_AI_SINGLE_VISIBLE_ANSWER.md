# AI V28 — Single Visible Answer Architecture

## Contract
- AI OFF: deterministic `mainHandler` result is returned unchanged; no AI presentation call is made.
- AI PRESENTATION: deterministic answer is generated first and becomes the sole factual input to the presentation layer.
- AI may polish/rephrase language and presentation only; it may not select schemes, calculate values, invent facts, change numeric/URL tokens, or expand unsupported acronyms.
- Interactive candidate/comparison/calculation UI remains owned by the deterministic engine. These structured modes are not streamed as plain text; they can still be AI-polished through the non-stream presentation path when enabled.
- Question-understanding AI is disabled automatically while `AI_MODE=presentation`, so presentation mode cannot alter deterministic routing.
- Existing benchmarks/tests are retained. The legacy V25 early-verified test is updated to assert compatibility with the current single-visible-answer contract rather than requiring the obsolete duplicate `verified` SSE event.

## Scope
Only AI presentation routing and the associated regression contract were changed. Canonical scheme data, calculator logic, semantic interpreter, ambiguity logic and benchmark corpora are preserved from the prior release.
