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

const cases = [
  ['ODOP generic subsidy is ambiguous before inputs', 'ODOP me subsidy kitni hai'],
  ['Mukhyamantri financial request remains ambiguous', 'mukhyamantri me 10 lakh chahiye'],
  ['Handloom family stays safe for future additions', 'handloom me subsidy kitni'],
  ['Exact CM-YUVA calculation remains exact', 'CM-YUVA me 8 lakh project me margin money kitni?'],
  ['Exact ODOP Margin Money remains exact', 'ODOP Margin Money me 30 lakh project me subsidy?'],
  ['Exact portal remains exact', 'CM-YUVA portal kya'],
  ['Comparison remains multi-entity', 'MYSY aur CM-YUVA ki tulna karo']
];

let pass = 0;
for (const [name, question] of cases) {
  const r = parseQuery(question, records, {}, {});
  try {
    assert.ok(r && r.intent, JSON.stringify(r));
    if (name.includes('before inputs')) {
      assert.ok(['AMBIGUOUS_SCHEME_MATCH'].includes(String(r.intent)) || (r.entities?.ambiguous_candidate_records || []).length > 1, JSON.stringify(r));
    } else if (name.includes('remains ambiguous')) {
      assert.equal(r.intent, 'AMBIGUOUS_SCHEME_MATCH', JSON.stringify(r));
      assert.ok((r.entities?.ambiguous_candidate_records || []).length > 1 || (r.entities?.ambiguous_candidates || []).length > 1, JSON.stringify(r));
    } else if (name.includes('family stays safe')) {
      assert.ok(['AMBIGUOUS_SCHEME_MATCH','CALCULATE','INFO_GET'].includes(String(r.intent)), JSON.stringify(r));
      assert.ok((r.entities?.ambiguous_candidate_records || []).length >= 2 || (r.entities?.ambiguous_candidates || []).length >= 2, JSON.stringify(r));
    } else if (name.includes('exact CM-YUVA')) {
      assert.equal(r.entities?.entity_id, 'CREDIT-001', JSON.stringify(r));
      assert.notEqual(r.intent, 'AMBIGUOUS_SCHEME_MATCH', JSON.stringify(r));
    } else if (name.includes('exact ODOP Margin')) {
      assert.equal(r.entities?.entity_id, 'CREDIT-003', JSON.stringify(r));
      assert.notEqual(r.intent, 'AMBIGUOUS_SCHEME_MATCH', JSON.stringify(r));
    } else if (name.includes('Exact portal')) {
      assert.equal(r.entities?.entity_id, 'CREDIT-001', JSON.stringify(r));
      assert.ok(['ASK_PORTAL','INFO_GET'].includes(String(r.intent)), JSON.stringify(r));
    } else if (name.includes('Comparison')) {
      assert.equal(r.intent, 'COMPARE_SCHEMES', JSON.stringify(r));
      assert.ok((r.entities?.compare_entities || []).length >= 2, JSON.stringify(r));
    }
    console.log(`PASS | ${name} | ${question}`);
    pass++;
  } catch (e) {
    console.log(`FAIL | ${name} | ${question} | ${e.message}`);
  }
}
console.log(`SUMMARY | V16.3 universal clarification ${pass}/${cases.length} PASS`);
process.exitCode = pass === cases.length ? 0 : 1;
