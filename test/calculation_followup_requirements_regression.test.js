const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

function apply(ctx, result) {
  ctx.context = { ...(ctx.context || {}), ...(result?.updatedContext || {}) };
}

test('preserves incomplete calculation requirements across output follow-up', async () => {
  const ctx = { context: { userProfile: {}, activeEntity: null } };
  const first = await mainHandler('PMEGP me 20 lakh project', 'hi', ctx);
  assert.strictEqual(first.mode, 'clarification_needed');
  assert.deepStrictEqual(first.missingInputs, ['location_category', 'user_category', 'sector']);
  apply(ctx, first);

  const second = await mainHandler('subsidy kitni', 'hi', ctx);
  assert.strictEqual(second.mode, 'clarification_needed');
  assert.deepStrictEqual(second.missingInputs, ['location_category', 'user_category', 'sector']);
});

test('progressively resolves preserved missing fields', async () => {
  const ctx = { context: { userProfile: {}, activeEntity: null } };
  const first = await mainHandler('PMEGP me 20 lakh project', 'hi', ctx);
  apply(ctx, first);

  const sector = await mainHandler('manufacturing', 'hi', ctx);
  assert.strictEqual(sector.mode, 'clarification_needed');
  assert.deepStrictEqual(sector.missingInputs, ['location_category', 'user_category']);
  apply(ctx, sector);

  const complete = await mainHandler('urban general', 'hi', ctx);
  assert.strictEqual(complete.mode, 'calculation');
  assert.strictEqual(complete.scheme.id, 'CREDIT-004');
  assert.strictEqual(Number(complete.result.subsidy), 3);
  assert.strictEqual(complete.updatedContext.calculationMissingInputs, null);
});
