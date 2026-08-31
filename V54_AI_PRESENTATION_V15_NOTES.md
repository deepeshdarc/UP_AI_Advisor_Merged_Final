# V54 AI Presentation V15 — Controlled Presentation Contract

This patch changes only the AI presentation configuration/prompt/validation surface plus its regression test.

## Contract
- User language (Hindi/English/Hinglish) may change ordinary explanatory prose.
- User length instructions (short/detailed/normal) are honored.
- User scope instructions (only/just/sirf/केवल) constrain what is presented.
- Verified factual content remains authoritative.
- Official names, agencies/acronyms, URLs, numbers, percentages, dates, limits, and eligibility terms must not be invented or altered.
- Unsupported numeric/URL tokens, unsupported acronym expansions, malformed mixed-script acronyms, and presentation meta-lead-ins are rejected.
- Presentation temperature defaults to 0 and is controlled by `AI_PRESENTATION_TEMPERATURE`.

No calculator/search/scheme-data logic is intentionally changed by this V15 patch.
