# UP AI Advisor — Merged Production Candidate Audit
Date: 2026-08-31 (IST)

## Build basis
- Canonical base: AI_Test merged build
- Selective hardening/certification corpus: qwen-ai-app
- Canonical scheme records: 41 schemes
- Service records: 14 services
- Total registry records: 55
- JavaScript files checked: 256

## Features added in this iteration
1. Deterministic Applicant Advisor Toolkit
   - applicant profile extraction
   - explainable scheme recommendations
   - eligibility/application readiness
   - evidence / official-source / GO view
   - district DIC lookup
   - action-plan generation
2. UI Advisor Toolkit panel
3. New API endpoints for profile/recommend/readiness/evidence/action-plan/health
4. Improved Hindi-field completeness checks
5. Government-source refreshes for high-impact records
6. Udyam portal/classification official-resource coverage
7. Varanasi DIC address cross-check to Lahartara, with travel-confirmation warning
8. AI presentation prompt strengthened against unsupported acronym expansion
9. Qwen 714-case certification tool now supports bounded shards for reliable audit execution

## Current official-source refreshes
- CM-YUVA: current UP MSME 1-Connect scheme page
- MYSY: current UP MSME 1-Connect scheme page
- PMEGP: current UP MSME 1-Connect scheme page
- MUDRA/PMMY: current Department of Financial Services page
- ODOP Training & Toolkit: current UP MSME official PDF
- ODOP MDA: current UP MSME scheme page
- Udyam Registration/classification: current Udyam official portal and 24-10-2025 clarification PDF

## Test results
### Static / schema / data
- JavaScript syntax: 256/256 PASS
- schemes.json validation: PASS — 0 errors, 0 warnings
- Data consistency: PASS — 0 review findings
- Source verification dates: PASS — 41/41 dated
- Effective exact process source traceability: 14/41 exact; remaining 27 are guided/template flows

### Applicant Advisor Toolkit
- Certification: 15/15 PASS
- DIC routing: Varanasi, Jaunpur, Ghazipur, Chandauli PASS
- Readiness: PASS
- Evidence/GO: PASS
- Action plan: PASS

### Direct functional smoke
- 10/10 PASS
- Includes DIC, PMEGP clarification, MUDRA, training, CFC, GO/source, comparison and generic-loan ambiguity.

### Semantic / routing / context
- Universal ambiguity: 10/10 PASS
- Universal semantic interpreter v1: 10/10 PASS
- Universal semantic interpreter v2: 10/10 PASS
- Comparison ambiguity: 4/4 PASS
- Multi-intent execution: 3/3 PASS
- Long-question understanding: 1/1 PASS
- Context lifecycle: 3/3 PASS
- Calculation follow-up requirements: 4/4 PASS
- Feature preservation: 9/9 PASS
- Knowledge boundary: 5/5 out-of-domain blocked + 4/4 valid definitions preserved

### Security / admin / presentation
- Release gate: 34/35 PASS; the only non-pass is the local Jest CLI availability check.
- F12 error security: 10/10 PASS
- F13 admin allowlist: 12/12 PASS
- MasterPage final contract: 20/20 PASS
- MasterPage admin contract: 10/10 PASS
- MasterPage V10 contract: 15/15 PASS
- AI presentation grounding: 4/4 PASS
- AI presentation compaction: PASS
- AI presentation UX compaction: PASS
- AI control center: PASS
- Language detection: 6/6 PASS

### Qwen adversarial certification corpus
The full 714-case corpus was executed in 6 bounded shards because the unbounded runner can exceed the sandbox execution ceiling.

Shard 0-120: 120/120 contract-safe
Shard 120-240: 120/120 contract-safe
Shard 240-360: 120/120 contract-safe
Shard 360-480: 120/120 contract-safe
Shard 480-600: 120/120 contract-safe
Shard 600-714: 114/114 contract-safe

Combined: 714/714 cases executed.
- Runtime exceptions: 0
- Foreign evidence: 0
- Unknown mode: 0
- Legacy oracle scheme mismatches: 0
- Fail-closed invariant: PASS for every shard

## Known limitations / remaining work
1. Full Jest suite was not runnable in this sandbox because node_modules/jest is absent. An npm install attempt timed out. This is an environment/dependency limitation, not a code failure finding.
2. Live HTTP security audit could not connect in this sandbox; the live check returned fetch failed. Static security contracts pass.
3. Data completeness audit currently reports only 10/55 records as core-complete, with 45 needing additional data and 39 needing further verification. This is the most important remaining content-quality work.
4. Exact process-source coverage is 14/41; 27 schemes use guided/template process coverage. These should be upgraded to exact official process evidence where official documentation permits.
5. ODOP CFC official documentation contains an internal funding-rule tension between a broad up-to-90% statement and detailed SPV contribution slabs. The assistant is configured to surface the conflict rather than silently produce a sanction-final figure.
6. District directory records for some districts use legacy/public-listing evidence and therefore include a confirmation-before-travel warning.
7. Images are only treated as useful when a trustworthy asset/source exists; random web images are not inserted as official scheme evidence.

## Release recommendation
Status: PRODUCTION CANDIDATE

The current build is materially stronger than either source build alone. The next highest-value improvement is a field-by-field verification and enrichment pass across all 41 schemes, followed by a full dependency-installed Jest/live-HTTP certification outside the sandbox.

This report intentionally does not claim mathematical or universal 100% accuracy. The system is designed to fail closed when facts are ambiguous, unsupported or missing.
