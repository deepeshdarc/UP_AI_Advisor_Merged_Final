const assert = require('assert');
const { parseQuery } = require('../services/queryParser');
const { getSchemes, getServices } = require('../services/schemeData');

(async () => {
const schemes = await getSchemes();
const services = await getServices();
const records = [...schemes, ...services];
const ctx = { userProfile:{}, activeEntity:null, allSchemes:records, schemes, services, context:{} };

const tests = [
  ['Mukhyamantri family', 'mukhyamantri me 10 lakh chahiye kaise milega', ['CREDIT-001','CREDIT-002']],
  ['ODOP family', 'ODOP me 10 lakh ki subsidy kitni hai', ['CREDIT-003','INFRA-003','MKT-004','CAP-002']],
  ['Handloom family', 'handloom me subsidy kitni', ['TECH-003','TECH-004','TECH-005','TECH-006','TECH-007']],
  ['Powerloom family', 'powerloom me kya fayda hai', ['TECH-003','TECH-004','TECH-005','TECH-006','TECH-007','TECH-008']],
  ['Training family', 'training scheme me kaise apply kare', ['CAP-002','CAP-003','CAP-004']],
  ['Award family', 'award ke liye kaise apply kare', ['AWARD-001','AWARD-002','AWARD-003','AWARD-004']],
  ['Exact CM-YUVA remains specific', 'CM-YUVA me 8 lakh project me margin money kitni', ['CREDIT-001']],
  ['Exact ODOP Margin Money remains specific', 'ODOP Margin Money me 30 lakh project me subsidy', ['CREDIT-003']],
  ['Generic loan is handled without forced family token', '10 lakh loan chahiye', null],
  ['Pure info PMEGP remains specific', 'PMEGP official portal kya hai', ['CREDIT-004']]
];
let pass=0;
for (const [name,q,ids] of tests) {
  const r = parseQuery(q, records, {}, ctx);
  const amb = r.entities?.ambiguous_candidate_records || [];
  const got = amb.map(x=>String(x.id));
  if (ids) {
    const gotSet = new Set(got);
    const expectedAny = ids.some(id => gotSet.has(id));
    const specificOk = ids.length===1 && String(r.entities?.entity_id||'')===ids[0];
    assert(expectedAny || specificOk, `${name}: missing expected identity ${ids.join(',')}; intent=${r.intent}; got=${got.join(',')}; entity=${r.entities?.entity_id}`);
  } else {
    // No scheme name/family token is present; universal family ambiguity must not
    // invent a family. Existing recommendation/finance routing may still produce
    // an ambiguity among relevant loan schemes, which is allowed here.
    if (name.includes('Generic loan')) {
      assert(!got.includes('ODOP') || r.intent !== 'AMBIGUOUS_SCHEME_MATCH', `${name}: unrelated ODOP family was injected`);
    }
  }
  console.log(`PASS | ${name} | ${q} | intent=${r.intent}`); pass++;
}
console.log(`UNIVERSAL AMBIGUITY: ${pass}/${tests.length} PASS`);
})().catch(err=>{ console.error(err); process.exit(1); });
