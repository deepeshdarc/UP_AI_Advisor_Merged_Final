# ODOP AI Advisor — Production Release Checklist

## Release identity
- Release: V18.4 Final Freeze
- Code line: V18.4.12 functional baseline with final certification fixes
- Freeze date: 2026-08-29
- Entrypoint: `server-improved.js`

## Code/data freeze
- [x] No canonical `public/schemes.json` changes during release hygiene
- [x] No canonical `public/services.json` changes during release hygiene
- [x] No calculation-formula changes during release hygiene
- [x] No `.bak`, `.pem`, `.key`, or `.secret` files in distributable package
- [x] `node_modules` excluded from distributable package
- [x] Legacy `server.js` excluded from production root; use `server-improved.js`
- [x] Debug/obsolete frontend artifacts excluded

## Verification evidence
- [x] Jest: 204/204
- [x] 714-question benchmark: 714/714
- [x] Intent-aware ambiguity: 10/10
- [x] Release gate: 35/35
- [x] Final stress: 185/185 semantic + 30/30 calculation
- [x] Final stress throttling: 0 HTTP 429
- [x] Concurrency: 10/25/50/100 all pass
- [x] Session isolation: 4/4
- [x] Endurance: 2439/2439; 0 x 429/5xx/timeouts
- [x] Mukhyamantri variant parity: pass
- [x] Calculation follow-up: 4/4
- [x] Language context: 2/2
- [x] MasterPage final contract: 20/20
- [x] MasterPage V7: 16/16

## Static/security
- [x] 189 JavaScript files syntax-checked; 0 failures
- [x] F6 upload security: PASS
- [x] F12 error security: 10/10 PASS
- [x] Admin key not accepted from query/body in current runtime/UI scan
- [x] Data consistency: 0 review findings
- [x] Source verification dates: 41/41 reviewed
- [x] Exact process coverage: PASS
- [x] District resolution: PASS

## Target environment requirements
1. Run `npm ci`.
2. Configure `NODE_ENV`, `PORT`, `ADMIN_SECRET_KEY`, rate-limit/security settings, and any AI/provider variables only through environment configuration.
3. Keep secrets out of source control and browser URLs.
4. Start with `npm start` (uses `server-improved.js`).
5. Run the release gate and final live smoke tests after deployment.

## Smoke tests after deployment
- `ODOP` → ODOP family clarification
- `mukhyamantri` and common spelling variants → same family resolution
- `ODOP training scheme kya hai` → CAP-002-led clarification
- `PMEGP me 20 lakh project` → required inputs
- Completed PMEGP calculation → `subsidy kitni` follows the same calculation context
- New `handloom me subsidy kitni` after MSE-CDP → fresh handloom clarification; no stale MSE-CDP context

## Release disposition
Functional/load/security evidence is green based on the supplied Windows certification runs. Final deployment should still execute the release gate once on the exact extracted clean package before production cutover.
