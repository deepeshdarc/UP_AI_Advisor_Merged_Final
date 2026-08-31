# V18.4.12 — Two Runtime Fixes

## Fix 1: ODOP training intent precedence
Generic canonical identity `ODOP` no longer overrides a stronger purpose discriminator such as `training` when the parser has a multi-candidate family match. This preserves exact identities such as `ODOP Margin Money` and `ODOP CFC`.

## Fix 2: Active calculation continuation
The final active-context guard can now use the canonical calculation state's `entity_id`/`scheme_id` as an authoritative fallback when `activeEntity` is absent. This prevents a completed calculation from falling back into a global ambiguity search for generic follow-ups such as `subsidy kitni`.

## Data / formula safety
No scheme-specific formula, rate, eligibility rule, or canonical JSON record was changed.

## Local verification
- V18.4.12 runtime regression: 2/2 PASS
- Intent-aware ambiguity: 10/10 PASS
- Original 714 benchmark: 714/714 PASS

Full Jest and release-gate execution must be repeated in the Windows deployment environment because this build workspace does not contain installed node_modules.
