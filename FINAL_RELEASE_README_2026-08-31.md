# UP AI Advisor — Final UP-Wide Production Candidate

This package uses the hardened AI_Test engine as canonical runtime and the Qwen adversarial certification layer as a regression benchmark. It covers 75 UP districts and 75 district-wise ODOP products, with fail-closed behavior for unverified local data.

## Start

```bash
npm install
npm start
```

## Key tests

```bash
npm run test:upwide
npm run test:production-candidate
npm run audit:team-gaps
npm run benchmark:qwen714
```

For the full Jest suite, run `npm test -- --runInBand` in the deployment environment after dependencies are installed.

## Team data collection

- `TEAM_DATA_GAP_MASTER_2026-08-31.csv` — exact missing/unverified fields found by the audit.
- `TEAM_DATA_COLLECTION_MASTER_2026-08-31.csv` — broader structured collection template.
- `TEAM_DATA_GAP_MASTER_2026-08-31.md` — human-readable gap summary.

Do not populate missing fields from guesses. Each collected fact should include an authoritative source URL, document/GO reference where relevant, page/section, last-verified date, and verifier.
