# AI V19 — Ollama streaming + presentation routing fix

- Uses a dedicated Ollama NDJSON streaming path with separate system prompt.
- Adds explicit response diagnostics for Ollama headers/latency.
- Streams provider chunks immediately to the browser; final validation still gates completion.
- On validation failure, client receives reset + deterministic fallback.
- Keeps calculation, eligibility, comparison, multi-intent and clarification protected.
- Adds `npm run test:ai-ollama-presentation` for a live Ollama stream check.
