const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes, getServices } = require('../services/schemeData');

function session(records) {
  return {
    userProfile: {}, allSchemes: records,
    schemes: records.filter(r => !(r._isService || r.record_type === 'Service')),
    services: records.filter(r => r._isService || r.record_type === 'Service'),
    context: {}
  };
}
async function ask(ctx, q) {
  const r = await mainHandler(q, 'hi', ctx);
  ctx.context = { ...(ctx.context || {}), ...(r.updatedContext || {}) };
  if (r.scheme) ctx.activeScheme = r.scheme;
  return r;
}
(async () => {
  const records = [...(await getSchemes()), ...(await getServices())];
  {
    const ctx = session(records);
    const r = await ask(ctx, 'ODOP training scheme kya hai');
    assert.strictEqual(r.mode, 'clarification_needed');
    assert.strictEqual(String(r.candidates?.[0]?.id), 'CAP-002');
    assert.strictEqual(r.candidates?.[0]?.recommended, true);
    console.log('PASS | ODOP training purpose outranks generic ODOP identity');
  }
  {
    const ctx = session(records);
    await ask(ctx, 'PMEGP me 20 lakh project');
    const calc = await ask(ctx, 'Project location - Urban, Beneficiary category - General, Sector Manufacturing');
    assert.strictEqual(String(calc.scheme?.id), 'CREDIT-004');
    assert.strictEqual(calc.mode, 'calculation');
    const follow = await ask(ctx, 'subsidy kitni');
    assert.strictEqual(String(follow.scheme?.id), 'CREDIT-004');
    assert.strictEqual(follow.mode, 'calculation');
    assert.match(String(follow.reply), /3/);
    console.log('PASS | completed PMEGP calculation remains authoritative for generic subsidy follow-up');
  }
  console.log('V18.4.12 RUNTIME REGRESSION: 2/2 PASS');
})().catch(err => { console.error('FAIL', err.stack || err); process.exitCode = 1; });
