# UP AI Advisor — Final Priority Fixed Release 2026-08-31

## Changes
- MSME turnover/investment statements route to MSME classification utility.
- Explicit non-MSME canonical scheme identity prevents classification hijacking.
- Textile Policy alias and canonical calculation contract added.
- Textile capital subsidy uses plant & machinery investment + employment + region.
- Textile interest subsidy uses 60% of actual annual interest paid; loan principal is never treated as interest.
- Count fields use field-specific extraction and cannot fall back to generic money extraction.
- Generic subsidy requests avoid forcing interest-paid input unless loan/interest context is present.

## Verification
- Priority regression: 5/5 PASS
- 714 benchmark after changes: 714/714 PASS (100%)
- JS syntax sweep: PASS
- Public JSON validation: PASS

## Honest limitation
This package has not been independently certified against every possible Windows/Jest production environment after this exact patch by the assistant runtime. The user's Windows machine should run `npm test -- --runInBand` as the final environment-level gate.
