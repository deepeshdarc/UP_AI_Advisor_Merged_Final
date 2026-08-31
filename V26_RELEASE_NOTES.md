# ODOP V18.4 AI V26 — Single Visible AI Presentation

## Goal
When AI PRESENTATION mode is enabled, the user sees one polished AI-generated response for eligible textual scheme/service answers. The deterministic engine remains the source of truth and provides the verified answer as evidence to the AI. When AI is OFF, the deterministic program remains unchanged.

## Changes
- AI presentation prompt now receives the full deterministic verified reply plus supporting canonical fields.
- The selected AI provider rewrites that verified reply in the user's detected language (Hindi, English, or natural Hinglish).
- Presentation success no longer sends/renders a second visible "verified details" block.
- Existing SSE token streaming remains in place; the streamed AI response is the visible answer.
- If AI generation or validation fails, the deterministic verified reply is used as the fallback.
- Numeric, percentage and URL facts present in the authoritative reply are required to remain present in the AI answer; unsupported new factual tokens are rejected.
- Clarification/candidate UI remains deterministic so interactive options are never invented by the AI.
- No changes to the deterministic scheme/calculation engines.

## Verification in build workspace
- `node --check` passed for modified JavaScript files.
- Focused unit/static tests are included: `test:ai-v26-single-answer`.

## Windows verification required
1. `npm ci`
2. `npm run test:ai-v26-single-answer`
3. `npm test -- --runInBand`
4. Start server and verify `AI_MODE=presentation` with Ollama using `PMEGP kya hai`, `PMEGP ko simple Hindi me samjhao`, and `handloom me subsidy kitni`.
5. Verify AI OFF reproduces the deterministic response without any AI label or provider call.
