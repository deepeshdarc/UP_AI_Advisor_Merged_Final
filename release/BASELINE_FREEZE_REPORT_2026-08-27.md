# Protected Baseline Freeze — 2026-08-27

## Purpose
Refresh the protected baseline only after the current release candidate was independently exercised through the approved functional, semantic, calculation, security, and concurrency gates.

## Evidence used
- npm test: 192/192 PASS
- 714 benchmark: 714/714 PASS
- generated mixed: 280/280 PASS
- Golden: 50/50 PASS
- Boundary: 28/28 PASS
- ODOP CFC: 6/6 PASS
- Partial answer: 4/4 PASS
- Multi-intent: 3/3 PASS
- Long-question: 1/1 PASS
- Knowledge boundary: 5/5 OOD blocked + 4/4 valid definitions
- Source reconciliation: 3/3 PASS
- Exact process: 14 exact + 27 guided, all exact records PASS
- Data consistency: 0 review findings
- Phase 2F: 5/5 PASS
- Source dates: 41 reviewed, 0 untouched
- F6 upload security: PASS
- F12 error security: 10/10 PASS
- F13 admin allowlist: 12/12 PASS
- Static security audit: PASS
- Live security audit: 7/7 adversarial requests PASS
- Final stress: 185/185 semantic, 30/30 calculation, 0 throttled, RELEASE PASS=true
- Concurrency: 10/10, 25/25, 50/50, 100/100 PASS; session isolation 4/4 PASS

## Baseline change
The protected baseline was versioned from v2 to v3 and frozen to the SHA-256 hashes of the approved current release files. The checker was not weakened and no production logic was changed by the freeze itself.

## Important note
The concurrency certification utility is not part of the protected baseline entries. Its expected values were separately corrected only after independent sequential ground-truth validation.

## Verification
`node tools/check_protected_baseline.js` returns:

`✅ Protected baseline PASS (22 files)`
