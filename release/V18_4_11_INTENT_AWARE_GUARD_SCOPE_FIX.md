# V18.4.11 — Intent-Aware Guard Scope Fix

## Root cause
V18.4.10 applied the semantic-parser candidate preservation block to every request carrying an ambiguous recommendation. This intercepted unrelated recommendation, multi-intent, and age-recommendation flows.

## Fix
The preservation block now runs only when `nluResult.intent === 'AMBIGUOUS_SCHEME_MATCH'`. This keeps the V18.4.10 intent-aware fix while allowing recommendation/age/multi-intent handlers to keep their existing orchestration.

Also includes the corrected language-context regression fixture so the test itself triggers canonical registry loading.
