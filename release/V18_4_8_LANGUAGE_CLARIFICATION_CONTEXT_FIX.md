# V18.4.8 — Language + Clarification Context Fix

## Root cause
Language-only requests were handled as a presentation preference, but the exact candidate list from the previous ambiguity turn was not reliably persisted in session context. This caused `hindi me samjhaiye pls` to lose the handloom clarification state and return a generic acknowledgement.

## Fix
- Persist the exact clarification candidate set generically from any `clarification_needed` result with multiple candidates.
- Persist `lastUserQuestion` for conversation continuity.
- Respect a persisted `preferredLanguage` for subsequent API turns.
- When a language-only request arrives, re-render the exact pending clarification in Hindi instead of starting a new semantic search.
- Keep active canonical scheme rendering for language-only requests after a concrete scheme is selected.

## Non-goals
- No scheme-specific formulas were changed.
- No canonical scheme/service data was changed.
- No scheme ID was hardcoded into routing logic.
