# V31 Release Notes — Validator Order Hotfix

Targeted fix for AI presentation validation: malformed mixed-script acronym errors are now detected before the implementing-agency guard. This preserves the expected reason `malformed_mixed_script_acronym` for outputs such as `कVIC`, while valid protected `KVIC` usage remains accepted.

No search, calculation, comparison, rate-limit, provider, or presentation-prompt behavior was changed.

Validation performed in this package:
- `PMEGP is implemented through कVIC.` -> `malformed_mixed_script_acronym`
- canonical PMEGP + KVIC -> accepted
- Hindi PMEGP + KVIC -> accepted
- wrong agency -> `missing_protected_field:implementing_agency`

Run on Windows before release:
`npm run test:ai-v54-v27-validated-fallback`
`npm test -- --runInBand`
`npm run test:ai-v54-v28-odop-mda`
