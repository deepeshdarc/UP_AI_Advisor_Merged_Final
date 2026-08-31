const fs = require('fs');
const path = require('path');
const { calculateDynamically } = require('../services/dynamicCalculator');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'schemes.json'), 'utf8'));
const schemes = data.schemes || [];
const byId = id => schemes.find(s => s.id === id);

const cases = [
    ['INFRA-003', 'ODOP CFC me 4 crore project me SPV ka kitna dena hoga?', 'spv_share_cr', 0.4],
    ['INFRA-003', 'ODOP CFC me 5 crore project me SPV ka kitna share?', 'spv_share_cr', 1],
    ['INFRA-003', 'ODOP CFC me 8 crore project me SPV ka kitna share?', 'spv_share_cr', 1.6],
    ['INFRA-003', 'ODOP CFC me 9 crore project me SPV ka kitna dena hoga?', 'spv_share_cr', 2.7],
    ['INFRA-003', 'ODOP CFC me 10 crore project me SPV ka kitna dena hoga?', 'spv_share_cr', 3],
    ['INFRA-003', 'ODOP CFC me 10 crore project me state share kitna hoga?', 'state_share_cr', 7],
    ['INFRA-003', 'ODOP CFC me 15 crore special project ka share batao', 'state_share_cr', 9],
    ['TECH-001', 'MSME Policy Bundelkhand me 3 crore par subsidy?', 'subsidy', 75],
    ['CREDIT-004', 'PMEGP me 20 lakh project me kitni subsidy, urban general manufacturing?', 'subsidy', 3],
    ['MKT-002', 'Air Freight me 100kg cargo freight 50,000 par subsidy?', 'final_incentive', 0.15],
];

let failed = 0;
for (const [id, question, resultKey, expected] of cases) {
    const result = calculateDynamically(byId(id), question, 'hi', {});
    const actual = result?.result?.[resultKey];
    const ok = Math.abs(Number(actual) - expected) < 0.0001;
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${question} | ${actual} == ${expected}`);
    if (!ok) failed++;
}

const staleContext = calculateDynamically(
    byId('INFRA-003'),
    'ODOP CFC me 5 crore project ka SPV share batao',
    'hi',
    { project_type: 'special' }
);
const staleOk = staleContext?.inputs?.project_type === 'standard' && staleContext?.result?.spv_share_cr === 1;
console.log(`${staleOk ? 'PASS' : 'FAIL'} | stale-context protection | ${staleContext?.inputs?.project_type} | expected standard`);
if (!staleOk) failed++;

process.exitCode = failed ? 1 : 0;
