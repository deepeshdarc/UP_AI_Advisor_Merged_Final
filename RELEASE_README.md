# UP AI Advisor — Final Clean V6

यह release data-driven scheme/calculation architecture को preserve करता है और backend response contract को frontend presentation से अलग रखता है।

## Response contract

- Backend responses intentionally Markdown-first हैं।
- `public/script-improved.js` में `marked` उपलब्ध होने पर GFM renderer और उसके अभाव में deterministic local fallback renderer है।
- Automated tests backend Markdown contract verify करते हैं; browser/E2E visible HTML rendering verify करता है।

## Hardening

- Configurable active API rate limiting
- Header-only timing-safe admin authentication
- Configurable security headers
- Central AI master gate
- Context-safe conversational calculations
- Output formula से required input inference blocked
- Hindi UTF-8 parser/follow-up repair
- Clean release packaging

- MUDRA/loan eligibility routing recognizes Hinglish forms such as “kaun le sakta hai”.
- The 714-question benchmark runner resolves canonical data relative to the project root and enforces exactly 714 cases.


## V4 presentation-test fix
The admin safe-presentation test uses a 120s timeout, 180 max output tokens and temperature 0.1 so local models are not penalized by an unnecessarily large test generation. This does not change the deterministic ODOP engine.
