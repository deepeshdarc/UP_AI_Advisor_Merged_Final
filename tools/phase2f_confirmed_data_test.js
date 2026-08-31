const assert = require('assert');
const schemesDoc = require('../public/schemes.json');
const schemes = schemesDoc.schemes || schemesDoc;
const byId = Object.fromEntries(schemes.map(s => [s.id, s]));

// Confirmed source-backed descriptive/calculation alignment checks.
const msme = schemes.find(s => s.name === 'UP MSME Promotion Policy 2022');
assert.ok(msme.benefits.join(' ').includes('25%'));
assert.ok(msme.benefits.join(' ').includes('additional 2%'));

const textile = schemes.find(s => /Textile & Garmenting Policy 2022/.test(s.name));
assert.ok(textile.benefits.join(' ').includes('35%'));

const pmegp = byId['CREDIT-004'];
assert.ok(pmegp.benefits.join(' ').includes('Own contribution: General 10%; Special 5%'));

const cdp = byId['INFRA-004'];
assert.ok(cdp.benefits.join(' ').includes('GoI 70%, State 20%, SPV 10%'));
assert.ok(cdp.benefits.join(' ').includes('GoI 60%, State 20%, SPV 20%'));
assert.ok(cdp.benefits.join(' ').includes('GoI 80%, State 15%, SPV 5%'));
assert.ok(cdp.benefits.join(' ').includes('GoI 70%, State 15%, SPV 15%'));

const tech = byId['TECH-002'];
const erpBrand = tech.calculation.rules.find(r => r.condition === "component == 'erp' || component == 'branding'");
const ip = tech.calculation.rules.find(r => r.condition === "component == 'ip_certification'");
assert.strictEqual(erpBrand.variables.subsidy_rate, 50);
assert.strictEqual(ip.variables.subsidy_rate, 50);
assert.ok(tech.benefits.join(' ').includes('Generator support: rate depends'));

console.log('✅ Phase 2F confirmed source-backed data alignment: 5/5 scheme groups PASS');
