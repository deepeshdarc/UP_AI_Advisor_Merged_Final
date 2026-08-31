# UP AI Advisor — UP-Wide Production Candidate

## Start on Windows
1. `npm install`
2. Copy `.env.example` to `.env` and set only the provider settings you actually use.
3. `npm run start`
4. Open `http://localhost:3000`

## Core verification commands
- `npm run test:upwide`
- `npm run test:production-candidate`
- `npm run benchmark:714`
- `npm run audit:data-consistency`
- `npm run test:advisor-toolkit`
- `npm run audit:team-gaps`
- `npm test -- --runInBand`

## Important
The answer engine is deterministic/source-grounded first. AI presentation must not invent government facts. Missing authoritative data is surfaced as unverified/collect-from-team rather than guessed.
