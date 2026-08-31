# V23 — Ollama warmup latency fix

Purpose: reduce cold-start latency for local Ollama presentation requests.

- Adds optional non-blocking Ollama warmup on server start.
- Keeps model loaded with configurable `OLLAMA_KEEP_ALIVE` (default 30m).
- Adds `npm run test:ai-ollama-warmup`.
- Does not change deterministic scheme/calculation routing.

This is an experimental AI_Test build, not a production-certified release.
