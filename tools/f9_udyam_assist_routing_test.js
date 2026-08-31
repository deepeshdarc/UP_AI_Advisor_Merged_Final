const fs = require('fs');
const path = require('path');
const { parseQuery } = require('../services/queryParser');

function load(file, key) {
  const d = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', file), 'utf8'));
  return d[key] || d;
}

const schemes = load('schemes.json', 'schemes');
const services = load('services.json', 'services').map(s => ({ ...s, _isService: true }));
const records = [...schemes, ...services];

const cases = [
  ['Udyam Assist Platform kya hai?', 'FORM-003', 'service'],
  ['Udyam Assist Platform official portal', 'FORM-003', 'service'],
  ['Udyam Assist Platform ke official website ka URL kya hai?', 'FORM-003', 'service'],
  ['FORM-003 official portal kya hai?', 'FORM-003', 'service']
];

let fail = 0;
for (const [question, expectedId, expectedType] of cases) {
  const out = parseQuery(question, records, {}, {});
  const id = out?.entities?.entity_id || null;
  const type = out?.entities?.record_type || null;
  const ok = id === expectedId && type === expectedType;
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${question} | id=${id} | type=${type}`);
  if (!ok) fail++;
}

console.log(`F9-ROUTING RESULT: ${fail ? 'FAIL' : 'PASS'} (${cases.length - fail}/${cases.length})`);
process.exitCode = fail ? 1 : 0;
