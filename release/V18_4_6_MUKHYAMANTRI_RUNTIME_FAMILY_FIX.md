# ODOP AI Advisor V18.4.6

## Fix
Runtime registry-family candidate resolution now derives the canonical Latin family token `mukhyamantri` from Devanagari canonical identity fields containing `मुख्यमंत्री`.

This closes the runtime/parser parity gap where `mukhya mantri`, `mukhyamantry`, `mukhmantri`, and `mulkha mantri` could degrade to the generic token `mantri`, while `CM Handicrafts Pension Scheme` (whose Hindi canonical name contains `मुख्यमंत्री`) could be omitted from the family candidate set.

## Preserved behavior
- Canonical `schemes.json` and `services.json` unchanged.
- No scheme-specific formula or eligibility logic added.
- Existing exact identity routing remains authoritative.
- Context lifecycle behavior remains unchanged.
- Generic `mantri` wording is not promoted to a family by itself.

## Validation
- Runtime Mukhyamantri family parity: PASS
- Mukhyamantri name/family variants: PASS
- Context lifecycle regression: 3/3 PASS
- Universal ambiguity: 10/10 PASS
- V18.4 semantic safety: 4/4 PASS
- Syntax check for `services/mainHandler.js`: PASS

## Deployment certification note
The supplied Windows environment has already demonstrated 195/195 Jest tests and 35/35 release-gate checks on V18.4.4. V18.4.6 should be certified in that same environment after extraction with `npm ci`, then full Jest/release gate/live tests rerun.
