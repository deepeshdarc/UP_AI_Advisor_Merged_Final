# AI V6 — True Streaming + Configurable Understanding

## Purpose
Adds provider-native streaming to AI Presentation mode while preserving the deterministic ODOP engine as the authority.

## Provider streaming
- Ollama: native `/api/generate` NDJSON streaming (`stream: true`).
- OpenAI-compatible providers (OpenAI, Groq, DeepSeek, custom compatible): `/chat/completions` SSE streaming (`stream: true`).
- Gemini: `streamGenerateContent?alt=sse` with `x-goog-api-key` authentication.

## Application behavior
- `Accept: text/event-stream, application/json` is sent by the main browser client.
- Presentation-eligible answers stream incrementally in the browser with a live cursor.
- Protected responses (calculation, clarification, comparison, full scheme/service detail, etc.) stay on the existing deterministic JSON path.
- OFF and SHADOW do not block the deterministic user response on AI presentation.
- Stream failures emit a deterministic fallback event so the browser replaces the AI message with the verified response.
- AI query-understanding assistance is explicitly controlled via the AI Control Center and defaults to OFF, preventing an unintended pre-query local-LLM delay.

## Safety boundary
The AI presentation prompt receives the deterministic evidence object as authoritative input and is instructed not to calculate, change business facts, select unverified schemes, or invent sources/eligibility. No canonical scheme JSON or calculation formula was modified by this increment.

## Scope of code changes
Only AI/presentation integration files were changed from the preceding AI Control Center build: `services/aiProviderManager.js`, `routes/api.js`, `public/script-improved.js`, `public/AIControl.html`, `public/ai-control.js`, `package.json`, `.env.example`, and release documentation/tests. Core scheme data, calculators, resolver, semantic interpreter, and existing regression corpus are preserved.

## Certification to re-run on Windows
- `npm test -- --runInBand`
- `npm run benchmark:714`
- `npm run test:intent-aware-ambiguity`
- `npm run test:odop-cfc`
- `npm run test:partial-answer`
- `npm run test:multi-intent`
- `npm run test:golden`
- `npm run test:universal-ambiguity`
- `npm run test:universal-interpreter`
- `npm run test:context-lifecycle`
- `npm run test:mukhyamantri-variants`
- `npm run test:calculation-followup-requirements`
- `npm run test:ai-streaming`
- `node tools/release_gate.js`
- live provider test, concurrency, session isolation, endurance, and final stress on the deployment machine.
