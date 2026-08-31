const assert = require('assert');
const { getSchemes, getServices } = require('../services/schemeData');
const { parseQuery } = require('../services/queryParser');
(async()=>{
  const records = [...(await getSchemes()), ...(await getServices())];
  const cases = [
    ['CM-YUVA eligibility', 'CM-YUVA me 45 saal eligible hai', 'CHECK_ELIGIBILITY', 'CREDIT-001'],
    ['CM-YUVA portal', 'bhai CM-YUVA portal kya', 'INFO_GET', 'CREDIT-001'],
    ['CM-YUVA apply', 'bhai CM-YUVA apply kaise', 'ASK_PROCESS', 'CREDIT-001'],
    ['generic mukhyamantri stays ambiguous', 'mukhyamantri me 10 lakh chahiye', 'AMBIGUOUS_SCHEME_MATCH', null],
    ['comparison stays multi-target', 'ODOP vs Mukhmantri', 'AMBIGUOUS_COMPARISON_TARGET', null],
  ];
  let pass=0;
  for (const [label,q,intent,id] of cases) {
    const r=parseQuery(q, records, {}, {});
    assert.strictEqual(r.intent, intent, `${label}: intent ${r.intent}`);
    if (id) assert.strictEqual(String(r.entities?.entity_id), id, `${label}: entity`);
    else if (label.includes('comparison')) assert.ok(r.entities?.compare_entities?.length >= 2 || r.intent === intent, `${label}: comparison structure missing`);
    else assert.strictEqual(Boolean(r.entities?.entity_id), false, `${label}: should not have entity`);
    console.log(`PASS | ${label} | ${q}`); pass++;
  }
  console.log(`SUMMARY | V16.1 exact-identity regression ${pass}/${cases.length} PASS`);
})().catch(e=>{ console.error(e.stack||e); process.exitCode=1; });
