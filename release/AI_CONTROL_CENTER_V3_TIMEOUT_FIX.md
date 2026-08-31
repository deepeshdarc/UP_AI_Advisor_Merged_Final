# AI Control Center V3 — Provider Test Timeout Fix

## Fix
The provider connectivity test now uses a dedicated tolerant timeout (default 60s, bounded 10s–120s) so first-load local Ollama models are not aborted by a short presentation timeout.

## Safety
- Existing deterministic ODOP engine remains authoritative.
- AI mode defaults remain OFF.
- Other `.env` keys are preserved during saves.
- No provider API keys are returned to the browser in clear text.

## Expected Ollama test
For `llama3.2:3b` on a local machine, the Control Center test can take several seconds on the first request. A successful test should report provider/model/latency and the configured test prompt response.
