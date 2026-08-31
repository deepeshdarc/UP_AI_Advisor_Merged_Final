const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes, getServices } = require('../services/schemeData');

async function run() {
  const schemes = await getSchemes();
  const services = await getServices();
  const all = [...schemes, ...services];
  assert.strictEqual(all.length, 55, `expected 55 registry records, got ${all.length}`);

  const results = [];
  const check = async (name, fn) => {
    try { await fn(); results.push(`PASS | ${name}`); }
    catch (e) { results.push(`FAIL | ${name} | ${e.message}`); }
  };

  await check('generic Mukhyamantri financial query clarifies', async () => {
    const r = await mainHandler('mukhyamantri me 10 lakh chahiye', 'hi', {});
    assert.strictEqual(r.mode, 'clarification_needed');
    assert.ok(Array.isArray(r.candidates) && r.candidates.length >= 2);
    assert.ok(r.candidates.some(c => c.id === 'CREDIT-001'));
    assert.ok(r.candidates.some(c => c.id === 'CREDIT-002'));
  });

  await check('selection immediately resumes financial task', async () => {
    const ctx = {};
    const first = await mainHandler('mukhyamantri me 10 lakh chahiye', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(first.updatedContext || {}) };
    const picked = await mainHandler('3', 'hi', ctx);
    assert.strictEqual(picked.mode, 'calculation');
    assert.strictEqual(picked.scheme?.id, 'TECH-008');
    assert.match(String(picked.reply), /10/);
    assert.ok(picked.updatedContext?.clarificationResumeLock?.schemeId === 'TECH-008');
  });

  await check('same-session repeat retains selected TECH-008', async () => {
    const ctx = {};
    const first = await mainHandler('mukhyamantri me 10 lakh chahiye', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(first.updatedContext || {}) };
    const picked = await mainHandler('3', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(picked.updatedContext || {}) };
    const repeated = await mainHandler('mukhyamantri me 10 lakh chahiye', 'hi', ctx);
    assert.strictEqual(repeated.scheme?.id, 'TECH-008');
    assert.strictEqual(repeated.mode, 'calculation');
  });

  await check('new selection can intentionally choose MYSY', async () => {
    const ctx = {};
    const first = await mainHandler('mukhyamantri me 10 lakh chahiye', 'hi', ctx);
    ctx.context = { ...(ctx.context || {}), ...(first.updatedContext || {}) };
    const picked = await mainHandler('2', 'hi', ctx);
    assert.strictEqual(picked.scheme?.id, 'CREDIT-002');
    assert.strictEqual(picked.mode, 'calculation');
  });

  await check('generic ODOP subsidy clarifies before inputs', async () => {
    const r = await mainHandler('ODOP me subsidy kitni hai', 'hi', {});
    assert.strictEqual(r.mode, 'clarification_needed');
    assert.ok(Array.isArray(r.candidates) && r.candidates.length >= 2);
    assert.ok(r.candidates.some(c => c.id === 'CREDIT-003'));
  });

  await check('exact CM-YUVA portal is not ambiguous', async () => {
    const r = await mainHandler('CM-YUVA portal kya', 'hi', {});
    assert.notStrictEqual(r.mode, 'clarification_needed');
    assert.strictEqual(r.scheme?.id, 'CREDIT-001');
  });

  await check('comparison cue survives exact entities', async () => {
    const r = await mainHandler('MYSY aur CM-YUVA ki tulna karo', 'hi', {});
    assert.match(String(r.reply), /MYSY|CM-YUVA/);
    assert.ok(r.component === 'ComparisonTable' || /तुलना|vs|comparison/i.test(String(r.reply)));
  });

  await check('exact PMEGP calculation remains calculation', async () => {
    const r = await mainHandler('PMEGP me 20 lakh project, urban, general, manufacturing', 'hi', {});
    assert.strictEqual(r.mode, 'calculation');
    assert.strictEqual(r.scheme?.id, 'CREDIT-004');
  });

  await check('registry identity is unique across all 55 records', async () => {
    const ids = all.map(r => String(r.id || r.scheme_id));
    assert.strictEqual(new Set(ids).size, ids.length);
  });

  await check('no client/server ambiguity contract is hardcoded to named schemes', async () => {
    const fs = require('fs');
    const path = require('path');
    const files = [
      path.join(__dirname, '..', 'services', 'mainHandler.js'),
      path.join(__dirname, '..', 'routes', 'api.js'),
      path.join(__dirname, '..', 'public', 'script-improved.js')
    ];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(!/CREDIT-001.*CREDIT-002.*CREDIT-003/i.test(text), `suspicious hardcoded scheme sequence in ${file}`);
    }
  });

  console.log(results.join('\n'));
  const failed = results.filter(x => x.startsWith('FAIL'));
  console.log(JSON.stringify({ total: results.length, pass: results.length - failed.length, fail: failed.length }, null, 2));
  if (failed.length) process.exitCode = 1;
}
run().catch(err => { console.error(err); process.exitCode = 1; });
