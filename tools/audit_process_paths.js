'use strict';

const fs = require('fs');
const path = require('path');
const { getProcessDefinition } = require('../services/processTemplateService');

const root = path.join(__dirname, '..');
const mainPath = path.join(root, 'services', 'mainHandler.js');
const text = fs.readFileSync(mainPath, 'utf8');

// Audit only executable mainHandler lines; commented historical snippets are not runtime paths.
const runtimeMain = text.split(/\r?\n/).filter(line => !line.trim().startsWith('//')).join('\n');
const patterns = [
  'raw.application_process',
  'raw.process',
  'raw.process_steps',
  'raw.application_steps',
  'process_tier_1',
  'process_tier_2',
  'process_tier_3',
  'getProcessDefinition',
  'buildProcessFlowResponse'
];

for (const p of patterns) {
  const matches = [];
  let index = runtimeMain.indexOf(p);
  while (index !== -1) {
    matches.push(index);
    index = runtimeMain.indexOf(p, index + p.length);
  }
  console.log(`${p} => ${matches.length}`);
}

const data = JSON.parse(fs.readFileSync(path.join(root, 'public', 'schemes.json'), 'utf8'));
const schemes = Array.isArray(data) ? data : (data.schemes || []);
const defs = schemes.map(s => ({ s, d: getProcessDefinition(s, 'en') }));
const exact = defs.filter(({ d }) => d?.isExact && Array.isArray(d.steps) && d.steps.length > 0);
const guided = defs.length - exact.length;
console.log('\n--- EFFECTIVE PROCESS COVERAGE ---');
console.log(`SUMMARY | schemes=${defs.length} | exact=${exact.length} | guided=${guided}`);
if (!runtimeMain.includes('buildProcessFlowResponse(raw, lang, updatedContext)')) process.exitCode = 1;
