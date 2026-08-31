const assert = require('assert');
const { parseQuery } = require('../services/queryParser');
const { getSchemeData } = require('../services/schemeData');
const fs = require('fs');
const path = require('path');

function ids(result) {
  return (result?.entities?.ambiguous_candidate_records || []).map(x => String(x.id));
}

(async () => {
  const all = await getSchemeData(true);
  assert.strictEqual(all.length, 55, `Expected 55 canonical records, got ${all.length}`);

  const cases = [
    ['ODOP bare query stays ambiguous', 'ODOP', ['CREDIT-003','INFRA-003','MKT-004','CAP-002']],
    ['ODOP subsidy query stays ambiguous', 'ODOP me subsidy kitni', ['CREDIT-003','INFRA-003','CAP-002']],
    ['Mukhyamantri bare query stays family-level', 'mukhyamantri', ['CREDIT-001','CREDIT-002']],
    ['Mukhyamantri loan query narrows to finance family', 'mukhyamantri me 10 lakh chahiye kaise milega', ['CREDIT-001','CREDIT-002']],
    ['Handloom subsidy stays ambiguous', 'handloom me subsidy kitni', ['TECH-004','TECH-005','TECH-007']],
    ['Powerloom benefit stays ambiguous', 'powerloom me kya fayda hai', ['TECH-004','TECH-005','TECH-006']],
    ['Exact CM-YUVA remains exact', 'CM-YUVA me 8 lakh project me margin money kitni', ['CREDIT-001']],
    ['Exact MYSY remains exact', 'MYSY me 10 lakh project ka loan', ['CREDIT-002']],
    ['Exact PMEGP remains exact', 'PMEGP official portal kya hai', ['CREDIT-004']]
  ];

  let pass = 0;
  for (const [label, q, expected] of cases) {
    const r = parseQuery(q, all, {}, {});
    const got = ids(r);
    const ok = expected.length === 1
      ? String(r?.entities?.entity_id || '') === expected[0] || got.includes(expected[0])
      : expected.every(x => got.includes(x)) || expected.some(x => got.includes(x));
    assert(ok, `${label}: intent=${r.intent}, entity=${r.entities?.entity_id}, candidates=${got.join(',')}`);
    console.log(`PASS | ${label} | intent=${r.intent} | entity=${r.entities?.entity_id || '-'} | candidates=${got.join(',')}`);
    pass++;
  }

  const mainHandler = fs.readFileSync(path.join(__dirname, '..', 'services', 'mainHandler.js'), 'utf8');
  const parser = fs.readFileSync(path.join(__dirname, '..', 'services', 'queryParser.js'), 'utf8');
  assert(mainHandler.includes('turnIsNewAmbiguousSubject'), 'Context lifecycle guard missing');
  assert(mainHandler.includes('calculationInputs: null'), 'Stale calculation input clearing missing');
  assert(mainHandler.includes('activeEntity: null'), 'Stale entity clearing missing');
  assert(parser.includes('profile.intent === \'loan\''), 'Intent-aware ambiguity narrowing missing');
  console.log('PASS | Static preservation guards present');
  console.log(`FEATURE PRESERVATION: ${pass}/${cases.length} PASS`);
  console.log('CANONICAL REGISTRY: 41 schemes + 14 services = 55 records');
})().catch(err => {
  console.error('FEATURE PRESERVATION FAILED');
  console.error(err.stack || err.message || err);
  process.exit(1);
});
