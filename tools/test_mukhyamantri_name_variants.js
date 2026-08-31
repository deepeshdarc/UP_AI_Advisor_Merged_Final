const assert = require('assert');
const { parseQuery } = require('../services/queryParser');
const { getSchemes, getServices } = require('../services/schemeData');
const fs = require('fs');
const path = require('path');

(async () => {
  const records = [...await getSchemes(), ...await getServices()];
  const ids = r => (r?.entities?.ambiguous_candidate_records || []).map(x => String(x.id));
  const names = r => (r?.entities?.ambiguous_candidate_records || []).map(x => String(x.name || ''));

  // Shared family spelling variants must be treated as the same family at the
  // matching layer, while retaining every canonical record that actually uses
  // that family wording (including registry typos). No scheme ID is hardcoded
  // into production routing; IDs below are only certification assertions.
  const familyVariants = ['mukhyamantri', 'mukhya mantri', 'mukhyamantry', 'mukhmantri', 'mulkha mantri', 'mukhyamantrii'];
  const requiredFamilyIds = ['TECH-004', 'TECH-008', 'CREDIT-001', 'CREDIT-002', 'SOCIAL-002', 'SOCIAL-003'];

  for (const q of familyVariants) {
    const r = parseQuery(q, records, {}, {});
    assert.strictEqual(String(r.intent), 'AMBIGUOUS_SCHEME_MATCH', `${q}: expected family ambiguity, got ${r.intent}`);
    const got = ids(r);
    for (const id of requiredFamilyIds) assert.ok(got.includes(id), `${q}: missing family record ${id}; got ${got.join(',')}`);
  }

  // Intent-aware family wording should narrow to the relevant canonical record
  // when the query carries a strong, non-generic discriminator.
  for (const q of ['mukhyamantri me 10 lakh chahiye', 'mukhya mantri me 10 lakh chahiye', 'mukhyamantry me 10 lakh chahiye']) {
    const r = parseQuery(q, records, {}, {});
    assert.strictEqual(String(r.intent), 'AMBIGUOUS_SCHEME_MATCH', `${q}: expected loan-family ambiguity`);
    assert.strictEqual(String(ids(r)[0]), 'CREDIT-001', `${q}: CM-YUVA should rank first`);
  }

  for (const q of ['mukhyamantri solar subsidy chahiye', 'mukhya mantri solar subsidy chahiye', 'mukhyamantry solar subsidy chahiye']) {
    const r = parseQuery(q, records, {}, {});
    assert.strictEqual(String(r.entities?.entity_id), 'TECH-008', `${q}: expected solar scheme TECH-008`);
  }

  // Full canonical typo/name forms remain exact identities, not family-only matches.
  for (const [q, id] of [
    ['Mukhya Mantri Handloom & Powerloom Udyog Vikas Yojana', 'TECH-004'],
    ['Mulkha Mantri Bunkar Saur Urja Yojana', 'TECH-008'],
    ['Mukhyamantry Yuva Udyami Vikas Abhiyan (CM-YUVA)', 'CREDIT-001'],
    ['Mukhyamantri Yuva Swarozgar Yojana (MYSY)', 'CREDIT-002']
  ]) {
    const r = parseQuery(q, records, {}, {});
    assert.strictEqual(String(r.entities?.entity_id), id, `${q}: exact identity mismatch`);
  }


  // The runtime handler must normalize the same spelling variants before its
  // knowledge-boundary/direct-identity layers, otherwise parser-level parity
  // can pass while the live /api/ask route returns data_unavailable or a weak
  // `mantri` keyword match.
  const mainHandlerSource = fs.readFileSync(path.join(__dirname, '..', 'services', 'mainHandler.js'), 'utf8');
  for (const marker of ['mukhya[- ]?mantri','mukhmantri','mukhyamantrii','mukhyamantry','mulkha[- ]?mantri']) {
    assert.ok(mainHandlerSource.includes(marker), `mainHandler missing normalization for ${marker}`);
  }


  // Runtime-path parity: the actual mainHandler must normalize the family variants
  // before registry-family safety, not just parseQuery. This prevents `mukhya mantri`
  // from degrading to the shared word `mantri` and pulling unrelated Pradhan Mantri MUDRA.
  const { mainHandler } = require('../services/mainHandler');
  for (const q of familyVariants) {
    const rr = await mainHandler(q, 'hi', {});
    const got = (rr?.candidates || []).map(x => String(x.id || x.scheme_id || ''));
    assert.strictEqual(String(rr?.intent), 'AMBIGUOUS_SCHEME_MATCH', `${q}: runtime expected family ambiguity, got ${rr?.intent}`);
    for (const id of requiredFamilyIds) assert.ok(got.includes(id), `${q}: runtime missing ${id}; got ${got.join(',')}`);
    assert.ok(!got.includes('CREDIT-005'), `${q}: runtime incorrectly included MUDRA CREDIT-005`);
  }
  console.log('RUNTIME MUKHYAMANTRI FAMILY PARITY: PASS');

  console.log('MUKHYAMANTRI NAME/FAMILY VARIANTS: PASS');
})().catch(err => { console.error(err.stack || err); process.exitCode = 1; });
