'use strict';
const assert = require('assert');
const { getSchemeData } = require('../services/schemeData');
const { mainHandler } = require('../services/mainHandler');

(async () => {
  const all = await getSchemeData();
  const base = {
    allSchemes: all,
    schemes: all.filter(r => !(r.record_type === 'Service' || r._isService)),
    services: all.filter(r => r.record_type === 'Service' || r._isService),
    context: {}
  };
  const cases = [
    { q: 'handloom me subsidy kitni', term: /handloom/i, min: 2 },
    { q: 'powerloom me loan ya subsidy', term: /powerloom/i, min: 2 },
    { q: 'handloom scheme', term: /handloom/i, min: 2 },
    { q: 'powerloom scheme', term: /powerloom/i, min: 2 },
  ];
  let pass = 0;
  for (const tc of cases) {
    const r = await mainHandler(tc.q, 'hi', JSON.parse(JSON.stringify(base)));
    const candidates = Array.isArray(r?.candidates) ? r.candidates : [];
    const badGenericCredit = candidates.some(x => /CREDIT-00[1-5]/i.test(String(x?.id || '')) && !tc.q.toLowerCase().includes('credit'));
    try {
      assert.equal(r.mode, 'clarification_needed');
      assert.ok(tc.term.test(String(r.reply || '')));
      assert.ok(candidates.length >= tc.min);
      assert.equal(badGenericCredit, false);
      pass++;
      console.log('PASS |', tc.q, '| candidates=', candidates.map(x => x.id).join(','));
    } catch (e) {
      console.log('FAIL |', tc.q, '| mode=', r?.mode, '| candidates=', candidates.map(x => x.id).join(','), '|', e.message);
    }
  }
  console.log(`SUMMARY | V18.3 family routing ${pass}/${cases.length} PASS`);
  assert.equal(pass, cases.length);
})().catch(err => { console.error(err); process.exitCode = 1; });
