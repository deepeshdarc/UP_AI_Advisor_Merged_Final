# V18.4.10 — Intent-Aware Runtime Routing Fix

## Root cause
The main runtime's registry family safety guard could replace a stronger parser result with a broader family candidate list. This caused purpose-aware queries such as `mukhyamantri me 10 lakh chahiye` to lose the parser's recommended financial candidates, and could also interfere with exact identities such as the solar-linked Mukhyamantri scheme.

## Fix
`services/mainHandler.js` now preserves stronger parser-derived results:
- exact `entity_id` on the current turn is not overwritten by family safety;
- when the parser provides `ambiguous_recommended_id` plus multiple candidate records, those ranked candidates are returned as-is with the recommended flag;
- the broad family list remains the fallback for genuinely generic family queries.

No scheme-specific formula, eligibility rule, or canonical JSON data was changed.

## Test alignment
`tools/test_intent_aware_ambiguity.js` was aligned to the intended contract:
- `mukhyamantri me 10 lakh chahiye` -> CREDIT-001 recommended;
- distinctive `mukhyamantri solar subsidy chahiye` -> exact TECH-008 / CHECK_ELIGIBILITY;
- ODOP marketing/training remain ambiguity with relevant recommended first;
- live runtime recommendation must preserve CREDIT-001 as recommended.

## Verification
- Targeted intent-aware runtime test: 10/10 PASS
- `node --check services/mainHandler.js`: PASS
- `node --check tools/test_intent_aware_ambiguity.js`: PASS

A full Jest run from the isolated packaging environment could not be rerun after patch because the copied workspace did not contain `node_modules`; the user's Windows V18.4.4 environment previously showed 199/199 PASS before this surgical change.
