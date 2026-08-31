# UP AI Advisor — Priority Correction Audit
Date: 2026-08-31

## Corrections applied
1. MSME classification semantic precedence for turnover/investment questions.
2. MSME follow-up preserves prior turnover and accepts number-first investment phrasing.
3. Same active scheme name is preserved for same-scheme calculation follow-ups.
4. Explicit canonical identity (short name/synonym) wins over topic-level ranking.
5. Official resource hub is bypassed for explicit financial calculation queries with numeric inputs.
6. Textile & Garmenting Policy 2022 calculation redesigned to use official Plant & Machinery investment/employment slabs and actual annual interest paid.
7. Textile numeric extraction is field-specific; employment/loan/interest/P&M values are not inferred from unrelated numbers.
8. Textile `capital subsidy` and `interest subsidy` requests are output-specific.
9. Added priority regression tests covering these behaviors.

## Direct runtime verification
- MSME 100 crore turnover -> asks for investment.
- Follow-up 30 crore investment -> Medium Enterprise.
- PMEGP 10 lakh -> urban/general/manufacturing -> generic PMEGP subsidy follow-up stays on CREDIT-004 and returns 1.5 lakh.
- Textile generic investment-only subsidy -> clarification; no guessed calculation.
- Textile 5 crore P&M + 200 employment + Madhyanchal -> capital subsidy 125 lakh.
- Textile 10 crore P&M + 300 employment + Purvanchal -> capital subsidy capped at 200 lakh.
- Textile 2 crore P&M + 50 employment + Poorvanchal -> capital subsidy 70 lakh.
- Textile 3 crore P&M + 200 employment + Bundelkhand + annual interest paid 16.2 lakh -> 9.72 lakh annual / 68.04 lakh over 7 years.

## Test limitation
Full Jest was attempted in the sandbox but timed out during multi-suite execution. Therefore this report does NOT claim a fresh full Jest PASS. Existing user-side Windows certification previously reached 62/62 suites and 317/317 tests; after this latest patch, direct priority runtime probes and the JavaScript syntax sweep pass. The user should rerun `npm test -- --runInBand` and `node tools/run_714_benchmark.js` on Windows for final post-patch certification.
