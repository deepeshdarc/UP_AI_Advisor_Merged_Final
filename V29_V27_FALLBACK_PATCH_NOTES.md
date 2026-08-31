# V29 targeted fallback patch

This patch fixes the isolated V27 deterministic Hindi presentation fallback regression found in V28.

## Change
When Hindi is requested and Hindi source fields are unavailable, the deterministic fallback no longer copies long English descriptive prose into the Hindi response. It preserves the verified acronym, implementing agency, and maximum-limit facts verbatim, with minimal Hindi framing.

## Safety
- No comparison logic changed.
- No calculation/search logic changed.
- No AI authority changed.
- No validator relaxation performed.
- Existing protected facts remain exact.

## Expected regression
`test/ai_v54_v27_validated_stream_fallback.test.js` should now accept the fallback while preserving PMEGP, KVIC and the verified maximum limits.
