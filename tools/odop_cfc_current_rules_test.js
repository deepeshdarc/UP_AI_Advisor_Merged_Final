const assert = require('assert');
const { calculateDynamically } = require('../services/dynamicCalculator');

const cases = [
  [4, 10, 90, 0.4, 3.6],
  [5, 20, 80, 1.0, 4.0],
  [8, 20, 80, 1.6, 6.4],
  [9, 30, 70, 2.7, 6.3],
  [10, 30, 70, 3.0, 7.0],
  [15, 40, 60, 6.0, 9.0]
];

function calc(projectCost, projectType='standard') {
  const scheme = require('../public/schemes.json').schemes.find(x => x.id === 'INFRA-003');
  const question = `ODOP CFC me ${projectCost} crore project ${projectType === 'special' ? 'special' : ''}`.trim();
  return calculateDynamically(scheme, question, 'hi', { entities: { project_cost_cr: projectCost, project_type: projectType } });
}

for (const [cost, spvRate, stateRate, expectedSpv, expectedState] of cases) {
  const projectType = cost > 10 ? 'special' : 'standard';
  const result = calc(cost, projectType);
  assert.ok(result, `No result for ${cost} Cr`);
  const outputs = result.result || result.outputs || result.calculation || {};
  const all = { ...(result.variables || {}), ...(result.rule?.variables || {}), ...outputs };
  assert.strictEqual(Number(all.spv_rate), spvRate, `${cost} Cr SPV rate mismatch`);
  assert.strictEqual(Number(all.state_rate), stateRate, `${cost} Cr state rate mismatch`);
  assert.strictEqual(Number(all.spv_share_cr), expectedSpv, `${cost} Cr SPV share mismatch`);
  assert.strictEqual(Number(all.state_share_cr), expectedState, `${cost} Cr state share mismatch`);
}

console.log('✅ ODOP CFC current-rule test: 6/6 PASS');
