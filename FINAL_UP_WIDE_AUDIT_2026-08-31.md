# UP AI Advisor — Final UP-Wide Production Candidate Audit

**Date:** 31 August 2026

## Scope
Whole Uttar Pradesh baseline: 75 districts, district-wise ODOP products, official department/resource directory, deterministic scheme/calculation engine, applicant-advisor paths, local office routing and source/GO evidence routing.

## Final verified results
- JavaScript syntax: **256/256 PASS**
- Schemes validation: **41/41 records; 0 errors; 0 warnings**
- Data consistency: **0 review findings**
- UP-wide district semantic resolution: **75/75 PASS**
- ODOP product coverage: **75/75 PASS**
- DIC: **4/75 detailed verified; 71/75 portal-only, no guessed contacts**
- Official departments/support entries: **24**
- Official policy/document links: **22**
- Production static/feature audit: **PASS**
- 100-crore MSME classification suite: **PASS**
- Source verification dates: **41/41 dated**
- Exact process source traceability: **14/41**
- Knowledge boundary: **PASS**
- Protected baseline: **22/22 PASS**
- F12 security: **10/10 PASS**
- F6 upload security: **PASS**
- MasterPage final contract: **20/20 PASS**
- Qwen-derived adversarial benchmark: **714/714 PASS**, 0 runtime exceptions, 0 unknown mode, 0 foreign evidence, 0 oracle mismatches, fail-closed invariant true.

## 100-crore turnover tests
- ₹100 cr turnover alone → asks for investment; no unsafe final MSME category.
- ₹100 cr turnover + ₹20 cr investment → **Small Enterprise**.
- ₹100 cr turnover + ₹30 cr investment → **Medium Enterprise**.
- ₹500 cr turnover + ₹125 cr investment → **Medium Enterprise**.
- ₹501 cr turnover + ₹125 cr investment → **Outside current MSME turnover ceiling**.
- Hindi turnover phrasing and non-MSME context regression tests pass.

## Team data gap audit
Automated field-gap audit found **660 explicit missing/unverified field rows**: 146 scheme-field gaps + 514 district/DIC-field gaps. These are deliberately left unguessed. See `TEAM_DATA_GAP_MASTER_2026-08-31.csv` and `TEAM_DATA_COLLECTION_MASTER_2026-08-31.csv`.

## Major remaining data collection
- 71 DIC records need verified local contact/address/officer/hour/source fields.
- 820 development-block master data is not yet integrated.
- Tehsil/subdivision directory is not yet complete.
- CFC, training-centre and bank/branch directories remain partial.
- Some scheme GO links, exact processes, process sources, verification notes and scheme-specific document checklists remain missing as listed in the gap CSV.
- The local canonical registry contains 41 schemes; it should not yet be described as the complete universe of every UP Government scheme.

## Honest sandbox limitations
- Full Jest suite is not certified here because `node_modules/jest` is absent; package installation timed out in this sandbox. `release_gate.js` therefore reports this one environment failure.
- Full live HTTP/deployed-server testing is not certified because the sandbox could not establish the live local server connection.
- External Ollama/model-provider production behavior is not independently certifiable in this sandbox.
- Government information can change after release, so freshness still requires periodic official-source re-verification.

## Release conclusion
**PRODUCTION CANDIDATE — UP-WIDE / source-grounded / fail-closed for missing evidence.**

The build is not labeled “100% perfect” because the above sandbox limitations and future source changes are real. No unavailable local data has been fabricated.
