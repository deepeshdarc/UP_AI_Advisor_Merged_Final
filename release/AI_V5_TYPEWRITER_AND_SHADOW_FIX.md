# AI Control Center V5

Changes:
- SHADOW mode no longer waits for the AI provider before returning the deterministic answer.
- AI-formatted presentation responses can be displayed with a safe client-side typewriter effect.
- Loading indicator now communicates that a response is being prepared.
- Existing deterministic engine remains authoritative.
- No provider API keys are exposed to the browser.

Important: The typewriter is presentation behavior, not provider token streaming. It starts after the server response arrives.
