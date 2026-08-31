# UP AI Advisor — Final Dynamic Context & Routing Fix Report

Date: 22 August 2026

## What was fixed

1. **Active scheme/service context is now dynamically locked.** Follow-up turns such as `20 lakh project hai`, `manufacturing hai`, `SC category hai`, `documents kya lagenge?`, and `apply kaha karna hai?` stay bound to the currently active JSON record unless the current turn contains a strong new JSON identity.
2. **Explicit/fuzzy context switching is data-driven.** Typo forms such as `mudrra` and `udyam regitration` can switch the active record using aliases/keywords/identity fields from the live JSON datasets. No scheme ID/name map was hardcoded.
3. **Calculation binding is dynamic.** Once a scheme is selected, calculation uses that exact record's `calculation` model instead of performing a fresh global search that can jump to another policy.
4. **Canonical identity ranking was hardened.** Shared tokens such as `prime minister`, `subsidy`, `loan`, `powerloom`, `kya`, `hai`, etc. cannot by themselves hijack entity selection. Compound identity evidence such as `solar + powerloom` can select the record that actually carries both terms in its JSON identity data.
5. **Context follow-up numeric extraction was corrected.** The amount extractor returns a numeric value, and follow-up code now handles that correctly.
6. **Fallback context binding was added.** When a follow-up helper cannot classify a generic continuation, the active JSON record is still used rather than global retrieval.
7. **AI single-switch behavior is enforced.** `AI_ENABLED=true/false` is now the master switch. Other provider flags cannot turn AI on when the master switch is false. No JS file needs editing to switch AI.
8. **Removed hardcoded PMEGP correction from the AI understanding layer.** AI hints are reconciled only against the live JSON registry; unknown IDs/names are rejected.
9. **Secret cleanup retained.** API-looking secrets are no longer present in `.env`/`.env.example`.

## Final checks run

- Adversarial V4: **714/714 PASS**, trueFailureCount **0**
- World-class acceptance: **58/58 PASS**
- Production regression: **31/31 PASS**
- Strict data authority: **9/9 PASS** + unrelated guard PASS + runtime source guard PASS
- Frontend smoke: **PASS**
- Scheme validator: **0 errors / 0 warnings**
- JavaScript syntax: **0 errors**
- Runtime hardcoded scheme IDs in the principal routing/AI runtime files scanned: **none found**
- AI master-switch status checks: `AI_ENABLED=false` => disabled; `AI_ENABLED=true` => enabled status (subject to model availability)

## Important runtime limitation

The supplied audit environment does not contain the local GGUF model and did not have the full production dependency tree installed. Therefore, these tests certify the deterministic/routing/calculation/source-guard behavior, not live LLM quality on the user's exact production machine.
