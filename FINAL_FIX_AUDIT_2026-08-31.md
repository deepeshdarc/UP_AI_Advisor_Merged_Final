# UP AI Advisor — Final Fix Audit — 31 Aug 2026

## Fixes validated
1. Ambiguous new subject no longer inherits stale calculation context.
   - Scenario: MSE-CDP CFC calculation -> `handloom me subsidy kitni`
   - Result: `clarification_needed`; candidates TECH-003/TECH-004/TECH-005/TECH-007; activeEntity cleared; calculationInputs cleared.
2. Explicit PMEGP portal query prefers the actual application portal when the canonical record distinguishes it from an informational scheme page.
   - Result: `https://www.kviconline.gov.in`
   - Informational/GO source remains separately surfaced.
3. MSME conversational follow-up retains prior turnover context.
   - `turnover ₹100 cr` -> asks investment
   - `investment ₹20 cr` -> Small Enterprise
   - `investment ₹30 cr` correction -> Medium Enterprise

## Automated checks run in this environment
- JS syntax: PASS for modified files
- Scheme validation: 41/41, 0 errors, 0 warnings
- Mandatory release-gate static checks: 34/35 PASS
- Failing release-gate item: `npm test -- --runInBand` could not be executed here because Jest CLI was not installed in the working container. `npm install` timed out in this environment.
- Direct regression scenarios above: PASS
- Existing final 714 benchmark artifact remains 714/714 from the previous full certification. Because the latest two fixes were made after that certification, a fresh complete 714 Jest-equivalent rerun could not be completed in this sandbox. Run the included benchmark on Windows after `npm install` for final post-patch certification.

## No-guess policy
No unavailable district/DIC/GO/contact fields were invented. Missing/unverified information remains explicitly marked for team collection.
