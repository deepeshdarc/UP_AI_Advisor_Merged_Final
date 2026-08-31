# AI V25 — Early Verified Details + Streaming UX

This patch keeps the deterministic ODOP engine authoritative while making presentation mode non-blocking for the user.

## Changes
- Sends the canonical verified reply to the SSE client immediately after the presentation stream opens.
- Frontend renders the verified block immediately while the AI summary is still streaming.
- AI summary remains labeled as AI-assisted presentation and is never used as the authoritative calculation/source record.
- Reject/fallback behavior remains unchanged for protected or invalid AI output.
- Local Ollama presentation defaults are tightened to a short 40-token summary.

## Safety
- No changes to scheme data, calculator rules, semantic routing, or deterministic calculations.
- AI remains presentation-only.
