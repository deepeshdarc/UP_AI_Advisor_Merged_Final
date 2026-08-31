# V18.4.9 — Calculation Follow-up Requirement Preservation

## User-reported regression fixed
For an incomplete calculation such as:

`PMEGEP/PMEGP me 20 lakh project` -> missing location, category, sector

followed by:

`subsidy kitni`

all previously required missing fields must remain required. The runtime must not prune `sector` merely because the numeric subsidy for one already-mentioned project cost is unchanged at the current cap.

## Generic implementation
- Saves `calculationMissingInputs` from an incomplete calculation into conversation context.
- Carries those declared field names into the next calculation through `preserveMissingCalculationInputs`.
- Dynamic calculator preserves those fields from non-influential enum pruning when they are part of the prior incomplete calculation contract.
- Once a field is supplied, only the remaining fields are requested.
- Successful completion clears `calculationMissingInputs`.

No scheme-specific formula, scheme ID, or canonical data was added or changed.

## Exact regression sequence
1. `handloom me subsidy kitni` -> TECH-003/004/005/007 clarification
2. `2` -> TECH-004 clarification
3. `PMEGP me 20 lakh project` -> location, category, sector
4. `subsidy kitni` -> location, category, sector (sector must remain)
5. `manufacturing` -> location, category
6. `urban general` -> CREDIT-004 calculation, subsidy = 3 lakh

Result: `CALCULATION FOLLOW-UP REQUIREMENTS: 4/4 PASS`
