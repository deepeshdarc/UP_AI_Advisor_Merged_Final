const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes, getServices } = require('../services/schemeData');

function makeSession(records) {
  return {
    userProfile: {},
    allSchemes: records,
    schemes: records.filter(r => !(r._isService || r.record_type === 'Service')),
    services: records.filter(r => r._isService || r.record_type === 'Service'),
    context: {}
  };
}

async function call(ctx, q) {
  const r = await mainHandler(q, 'hi', ctx);
  ctx.context = { ...(ctx.context || {}), ...(r.updatedContext || {}) };
  if (r.scheme) ctx.activeScheme = r.scheme;
  return r;
}

test('ODOP training purpose outranks generic ODOP identity', async () => {
  const records = [...(await getSchemes()), ...(await getServices())];
  const ctx = makeSession(records);
  const r = await call(ctx, 'ODOP training scheme kya hai');
  assert.strictEqual(r.mode, 'clarification_needed');
  assert.strictEqual(String(r.candidates?.[0]?.id), 'CAP-002');
  assert.strictEqual(String(r.candidates?.[0]?.recommended), 'true');
});

test('completed PMEGP calculation remains authoritative for generic subsidy follow-up', async () => {
  const records = [...(await getSchemes()), ...(await getServices())];
  const ctx = makeSession(records);
  await call(ctx, 'PMEGP me 20 lakh project');
  const calc = await call(ctx, 'Project location - Urban, Beneficiary category - General, Sector Manufacturing');
  assert.strictEqual(String(calc.scheme?.id), 'CREDIT-004');
  assert.strictEqual(calc.mode, 'calculation');
  const follow = await call(ctx, 'subsidy kitni');
  assert.strictEqual(String(follow.scheme?.id), 'CREDIT-004');
  assert.strictEqual(follow.mode, 'calculation');
  assert.match(String(follow.reply), /3/);
});
