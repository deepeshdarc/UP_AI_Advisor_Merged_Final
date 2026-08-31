'use strict';
const fs = require('fs');

const main = fs.readFileSync('services/mainHandler.js', 'utf8');
const services = fs.readFileSync('public/services.json', 'utf8');
const schemes = fs.readFileSync('public/schemes.json', 'utf8');
const frontend = fs.readFileSync('public/script-improved.js', 'utf8');

const checks = [
  ['single-intent concept exact-match guard exists', /single-intent definition of a dedicated concept[\s\S]{0,900}service_subtype === 'concept_definition'/.test(main)],
  ['concept guard uses exact stripped definition subject', /const definitionSubject = isDefinitionLike[\s\S]{0,2000}v === definitionSubject/.test(main)],
  ['concept guard excludes multi-intent', /if \(isDefinitionLike && !nluResult\.plan\?\.multiIntent && definitionSubject\)/.test(main)],
  ['CALCULATE intent is preserved by final subject lock', main.includes('Preserve an already-established single-intent CALCULATE') && main.includes("String(nluResult.intent || '').toUpperCase() !== 'CALCULATE'")],
  ['TReDS concept record exists', /"service_subtype"\s*:\s*"concept_definition"[\s\S]{0,1600}"treds"/i.test(services)],
  ['MYSY calculation schema exists', /"id"\s*:\s*"CREDIT-002"[\s\S]{0,9000}"calculation"\s*:\s*\{/.test(schemes)],
  ['ODOP CFC calculation schema exists', /"id"\s*:\s*"INFRA-003"[\s\S]{0,9000}"calculation"\s*:\s*\{/.test(schemes)],
  ['comparison renderer reads rows.values', /Array\.isArray\(row\.values\)/.test(frontend)]
];

let pass = 0;
for (const [name, ok] of checks) {
  console.log(`${ok ? '✅ PASS' : '❌ FAIL'} | ${name}`);
  if (ok) pass++;
}
console.log(`SUMMARY | V3 surgical contract ${pass}/${checks.length}`);
process.exitCode = pass === checks.length ? 0 : 1;
