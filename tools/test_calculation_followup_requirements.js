const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

function apply(ctx, result) {
  ctx.context = { ...(ctx.context || {}), ...(result?.updatedContext || {}) };
}

(async () => {
  // Exact user-reported progression: handloom clarification -> select a scheme
  // -> explicit PMEGP switch -> output-only follow-up. The last turn must retain
  // every requirement from the incomplete PMEGP calculation, including sector.
  const ctx = { context: { userProfile: {}, activeEntity: null } };

  const handloom = await mainHandler('handloom me subsidy kitni', 'hi', ctx);
  assert.strictEqual(handloom.mode, 'clarification_needed');
  assert.deepStrictEqual(
    handloom.candidates.map(x => x.id),
    ['TECH-003', 'TECH-004', 'TECH-005', 'TECH-007']
  );
  apply(ctx, handloom);

  const selected = await mainHandler('2', 'hi', ctx);
  assert.strictEqual(selected.mode, 'clarification_needed');
  assert.strictEqual(selected.scheme.id, 'TECH-004');
  apply(ctx, selected);

  const pmegp = await mainHandler('PMEGP me 20 lakh project', 'hi', ctx);
  assert.strictEqual(pmegp.mode, 'clarification_needed');
  assert.deepStrictEqual(
    pmegp.missingInputs,
    ['location_category', 'user_category', 'sector']
  );
  apply(ctx, pmegp);

  const subsidy = await mainHandler('subsidy kitni', 'hi', ctx);
  assert.strictEqual(subsidy.mode, 'clarification_needed');
  assert.deepStrictEqual(
    subsidy.missingInputs,
    ['location_category', 'user_category', 'sector']
  );
  apply(ctx, subsidy);

  const sector = await mainHandler('manufacturing', 'hi', ctx);
  assert.strictEqual(sector.mode, 'clarification_needed');
  assert.deepStrictEqual(sector.missingInputs, ['location_category', 'user_category']);
  apply(ctx, sector);

  const complete = await mainHandler('urban general', 'hi', ctx);
  assert.strictEqual(complete.mode, 'calculation');
  assert.strictEqual(complete.scheme.id, 'CREDIT-004');
  assert.strictEqual(Number(complete.result.subsidy), 3);
  assert.strictEqual(complete.updatedContext.calculationMissingInputs, null);

  console.log('CALCULATION FOLLOW-UP REQUIREMENTS: 4/4 PASS');
})().catch(err => {
  console.error('FAIL | calculation follow-up requirements');
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});
