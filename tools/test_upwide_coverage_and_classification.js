'use strict';
const assert = require('assert');
const servicesData = require('../public/services.json');
const schemesData = require('../public/schemes.json');
const { findDistrictFromQuestion, handleDicQuery } = require('../services/districtHandler');
const { handleUserQuery } = require('../services/mainHandler');

(async () => {
  const directory = servicesData.services.find(s => s?.service_subtype === 'district_directory');
  assert(directory, 'district directory missing');
  assert.strictEqual(directory.districts.length, 75, 'expected 75 districts');
  const missingProducts = directory.districts.filter(d => !Array.isArray(d.odop_products) || d.odop_products.length === 0);
  assert.strictEqual(missingProducts.length, 0, 'every district should have current ODOP product data');

  let directResolved = 0;
  for (const d of directory.districts) {
    const q = `${d.name} ka district details aur ODOP product batao`;
    const found = findDistrictFromQuestion(q, servicesData.services);
    assert(found, `district not resolved: ${d.name}`);
    directResolved++;
  }
  console.log(`✅ District semantic directory resolution: ${directResolved}/75 PASS`);
  console.log(`✅ ODOP product coverage: ${directory.districts.length}/75 PASS`);

  const dicDetailed = directory.districts.filter(d => d.dic?.address);
  const partial = directory.districts.filter(d => !d.dic && d.official_district_portal);
  assert.strictEqual(dicDetailed.length, 4, 'expected 4 current detailed DIC records');
  assert.strictEqual(partial.length, 71, 'expected 71 partial DIC records');
  console.log(`✅ DIC detail coverage: ${dicDetailed.length}/75 verified-detail; ${partial.length}/75 portal-only (no guessed contacts)`);

  const cases = [
    ['100 turnover only', 'Mera 100 crore turnover hai, main kis MSME category me aata hu?', 'msme_classification', /निवेश|investment/i],
    ['100+20', 'Mera turnover 100 crore aur investment 20 crore hai, category kya hogi?', 'msme_classification', /Small Enterprise|छोटा उद्यम/i],
    ['100+30', 'Mera turnover 100 crore aur investment 30 crore hai, category kya hogi?', 'msme_classification', /Medium Enterprise|मध्यम उद्यम/i],
    ['10+2.5', 'Turnover 10 crore aur investment 2.5 crore hai, MSME category?', 'msme_classification', /Micro Enterprise|सूक्ष्म उद्यम/i],
    ['2.6+10', 'Investment 2.6 crore aur turnover 10 crore hai, category?', 'msme_classification', /Small Enterprise|छोटा उद्यम/i],
    ['500+125', 'Turnover 500 crore aur investment 125 crore hai, category?', 'msme_classification', /Medium Enterprise|मध्यम उद्यम/i],
    ['501+125', 'Turnover 501 crore aur investment 125 crore hai, category?', 'msme_classification', /Outside MSME|सीमा से बाहर/i],
    ['Hindi turnover', 'मेरी कंपनी का टर्नओवर 100 करोड़ है, मैं किस श्रेणी में आता हूं?', 'msme_classification', /निवेश|investment/i]
  ];
  for (const [name,q,mode,expect] of cases) {
    const r = await handleUserQuery(q, { userProfile:{} }, 'hi');
    assert.strictEqual(r.mode, mode, `${name}: wrong mode ${r.mode}`);
    assert(expect.test(r.reply), `${name}: unexpected reply: ${r.reply}`);
    console.log(`✅ ${name}`);
  }

  // Ensure unrelated crore questions do not route into MSME classification.
  const unrelated = await handleUserQuery('Mere project ka budget 100 crore hai, ODOP CFC ka funding pattern batao.', { userProfile:{} }, 'hi');
  assert.notStrictEqual(unrelated.mode, 'msme_classification', 'unrelated CFC should not be hijacked by MSME classification');
  console.log('✅ Non-MSME 100-crore query does not hijack classification route');

  console.log('✅ UP-wide coverage + turnover/category regression suite PASS');
})().catch(err => { console.error(err); process.exit(1); });
