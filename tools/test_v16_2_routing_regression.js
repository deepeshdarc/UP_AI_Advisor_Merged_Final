const assert = require('assert');
const fs = require('fs');
const { parseQuery } = require('../services/queryParser');

function load(path, key) {
  const v = JSON.parse(fs.readFileSync(path, 'utf8'));
  return Array.isArray(v) ? v : (v[key] || []);
}
const root = __dirname + '/..';
const records = [
  ...load(root + '/public/schemes.json', 'schemes'),
  ...load(root + '/public/services.json', 'services')
];

const tests = [
  ['Latin tulna comparison', 'MYSY aur CM-YUVA ki tulna karo'],
  ['Latin tulna with question', 'MYSY aur CM-YUVA me tulna batao'],
  ['Hindi comparison remains', 'ODOP aur PMEGP mein kya antar hai?'],
  ['Exact portal unchanged', 'CM-YUVA portal kya'],
  ['Exact process unchanged', 'CM-YUVA apply kaise'],
  ['Exact eligibility unchanged', 'CM-YUVA me 45 saal eligible hai']
];

let pass = 0;
for (const [name, q] of tests) {
  const r = parseQuery(q, records, {}, {});
  try {
    if (name.startsWith('Latin') || name === 'Hindi comparison remains') {
      assert.ok(['COMPARE_SCHEMES','AMBIGUOUS_COMPARISON_TARGET'].includes(String(r.intent)), JSON.stringify(r));
      if (r.intent === 'COMPARE_SCHEMES') assert.ok((r.entities?.compare_entities || []).length >= 2, JSON.stringify(r));
      if (r.intent === 'AMBIGUOUS_COMPARISON_TARGET') assert.ok((r.entities?.comparison_fixed_entities || []).length >= 1 || (r.entities?.ambiguous_candidates || []).length >= 1, JSON.stringify(r));
    } else if (name === 'Exact portal unchanged') {
      assert.equal(r.intent, 'ASK_PORTAL', JSON.stringify(r));
      assert.equal(r.entities?.entity_id, 'CREDIT-001');
    } else if (name === 'Exact process unchanged') {
      assert.equal(r.intent, 'ASK_PROCESS', JSON.stringify(r));
      assert.equal(r.entities?.entity_id, 'CREDIT-001');
    } else if (name === 'Exact eligibility unchanged') {
      assert.equal(r.intent, 'CHECK_ELIGIBILITY', JSON.stringify(r));
      assert.equal(r.entities?.entity_id, 'CREDIT-001');
    }
    console.log(`PASS | ${name} | ${q}`); pass++;
  } catch (e) { console.log(`FAIL | ${name} | ${q} | ${e.message}`); }
}
console.log(`SUMMARY | V16.2 routing regression ${pass}/${tests.length} PASS`);
process.exitCode = pass === tests.length ? 0 : 1;
