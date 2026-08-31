# V18.4.7 — Language Preference / Hindi Hinglish Context Fix

## Purpose
Fix a real runtime failure where language-only requests such as:
- `hindi me samjhaiye pls`
- `hindi language pls`
- `please explain in hindi`
were falling through the knowledge boundary instead of being treated as a presentation/language request.

## Change
- Added conservative Roman-Hindi/Hinglish detection in `utils/helpers.js`.
- Added generic language-preference handling in the top-level runtime `mainHandler`.
- When an active canonical scheme/service exists, the same registry record is rendered in Hindi instead of starting a new factual lookup.
- Without an active record, the assistant acknowledges the Hindi preference.

## Safety
- No scheme ID, formula, benefit, eligibility rule, or canonical JSON data was changed.
- No scheme-specific hardcoding was introduced.
- Existing context lifecycle behavior remains intact.

## Verification
- Language detection characterization: 6/6 PASS.
- Main source files pass `node --check`.
- This patch must be re-certified in the user's Windows runtime with the existing full Jest + release gate suite.
