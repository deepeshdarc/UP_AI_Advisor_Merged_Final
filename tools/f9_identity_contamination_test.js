'use strict';

const { parseQuery } = require('../services/queryParser');
const schemesData = require('../public/schemes.json');
const schemes = schemesData.schemes || schemesData;
const servicesData = require('../public/services.json');
const services = servicesData.services || servicesData;
const records = [...schemes, ...services];

const cases = [
  {
    q: 'PMEGP kya hai?',
    expectId: 'CREDIT-004',
    label: 'explicit PMEGP'
  },
  {
    q: 'PMEGP official portal',
    expectId: 'CREDIT-004',
    label: 'explicit PMEGP portal'
  },
  {
    q: 'Visit the official portal: https://www.kviconline.gov.in.',
    expectId: null,
    label: 'URL inside procedural sentence must not select PMEGP'
  },
  {
    q: 'https://www.kviconline.gov.in',
    expectId: null,
    label: 'bare PMEGP URL must not select PMEGP'
  }
];

let fail = 0;
for (const t of cases) {
  const out = parseQuery(t.q, records);
  const got = out?.entities?.entity_id || null;
  const ok = got === t.expectId;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${t.label} | got=${got || 'NONE'} | expected=${t.expectId || 'NONE'}`);
  if (!ok) fail++;
}

console.log(`F9-IDENTITY CONTAMINATION RESULT: ${fail ? 'FAIL' : 'PASS'} (${cases.length - fail}/${cases.length})`);
process.exitCode = fail ? 1 : 0;
