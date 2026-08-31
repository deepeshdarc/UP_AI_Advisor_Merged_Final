# ODOP AI Advisor — V18.4.3 Context + Ambiguity Certification

## Scope
This certification is deliberately surgical. It preserves the existing deterministic runtime, canonical registry, calculator, comparison, clarification, MasterPage, and security layers while hardening two failure modes:

1. A new ambiguous subject must supersede stale calculator/entity context.
2. A family-level financing query should not surface unrelated records that merely share the family words.

## Canonical data
- schemes.json: 41 schemes
- services.json: 14 services
- Total canonical records: 55

## Runtime rules preserved
- Ambiguous family words do not silently select a scheme.
- `ODOP` remains a clarification/list path when no specific ODOP record is named.
- `mukhyamantri` remains a family-level clarification when no specific scheme is named.
- `mukhyamantri me 10 lakh chahiye` is narrowed to relevant credit-assistance records (CM-YUVA / MYSY).
- `handloom` / `powerloom` generic benefit or subsidy wording remains clarification-first.
- Exact identities such as PMEGP, CM-YUVA, MYSY, and ODOP Margin Money remain exact and do not get broadened.
- True follow-up wording such as `subsidy kitni` can continue the active scheme context.
- A new subject such as `handloom me subsidy kitni` clears stale `activeEntity` and `calculationInputs`.

## Executed checks
- Universal ambiguity: 10/10 PASS
- V18.4 semantic safety: 4/4 PASS
- Context lifecycle: 3/3 PASS
- Feature preservation: 9/9 PASS
- Canonical registry count: 55/55 records loaded

## Full Jest limitation in this build environment
The recovery ZIP does not contain node_modules. `npm ci` could not complete within the execution window, and `npm test -- --runInBand` therefore could not be executed because the local Jest binary was unavailable. Existing targeted Node-based tests that do not require the Jest runner executed successfully.

This is an environment/dependency limitation, not a claimed product failure. The final Windows certification must run `npm ci`, `npm test -- --runInBand`, then the established live stress/concurrency/endurance/release-gate commands.

## Files changed in this release candidate
- services/queryParser.js
- tools/test_feature_preservation.js
- V18_4_3_FINAL_CONTEXT_AMBIGUITY_CERTIFICATION.md

No canonical scheme/service data was changed.
No scheme-specific formula was added.
