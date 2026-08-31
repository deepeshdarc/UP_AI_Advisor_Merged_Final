# V35 — Direct Local GGUF provider (final audited build)

This build uses the existing deterministic ODOP engine as the only source of truth. AI is a presentation-only layer.

## Modes
- `AI_MODE=off`: AI calls are hard-gated; existing deterministic behavior remains authoritative.
- `AI_MODE=presentation`: the deterministic reply is supplied to the selected AI provider for language/presentation polishing; one visible answer is returned.
- `AI_MODE=shadow`: AI may run in the background but the deterministic answer remains visible.

## Local GGUF
- Provider name: `local_gguf` (legacy `llama32` remains accepted as an alias).
- Default model path: `models/llama3.gguf`.
- The model file is intentionally not included in the ZIP. Keep the user's existing `models/llama3.gguf` in the project folder.
- Uses `node-llama-cpp` and `onTextChunk` for local streaming.
- Model is preloaded on server start when Local GGUF is active and `LOCAL_GGUF_PRELOAD_ON_START=true`.
- Control Center exposes the model path; changing it does not require editing source files.

## Safety
The deterministic engine retains scheme resolution, eligibility, calculations, comparisons, clarification candidates, official source data and benchmarks. The AI layer is not allowed to calculate, select schemes, add facts, alter numeric/URL tokens, or invent acronym expansions.
