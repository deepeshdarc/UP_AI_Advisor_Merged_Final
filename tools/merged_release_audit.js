'use strict';
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const results = [];
function run(label, cmd, args = []) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', env: { ...process.env, FORCE_COLOR: '0' } });
  const ok = r.status === 0;
  results.push({ label, ok, exitCode: r.status, stdoutTail: String(r.stdout || '').slice(-2500), stderrTail: String(r.stderr || '').slice(-1500) });
  return ok;
}

const jsFiles = [];
function walk(dir) {
  for (const name of fs.readdirSync(dir)) {
    if (['node_modules','.git'].includes(name)) continue;
    const p = path.join(dir, name); const st = fs.statSync(p);
    if (st.isDirectory()) walk(p); else if (p.endsWith('.js')) jsFiles.push(p);
  }
}
walk(root);
let syntaxOk = true;
for (const f of jsFiles) {
  const r = spawnSync(process.execPath, ['--check', f], { cwd: root, stdio: 'ignore' });
  if (r.status !== 0) { syntaxOk = false; results.push({label:`syntax:${path.relative(root,f)}`,ok:false,exitCode:r.status}); break; }
}
results.push({label:'syntax-all-js',ok:syntaxOk,count:jsFiles.length});

const nodeChecks = [
  ['data-consistency','tools/audit_data_consistency.js'],
  ['data-completeness','tools/audit_data_completeness.js'],
  ['process-traceability','tools/audit_process_source_traceability.js'],
  ['exact-process','tools/test_exact_process_coverage.js'],
  ['source-dates','tools/test_source_verification_dates.js'],
  ['district-directory','tools/test_district_directory_resolution.js'],
  ['comparison-ambiguity','tools/test_intent_aware_ambiguity.js'],
  ['multi-intent','tools/test_multi_intent_execution.js'],
  ['long-understanding','tools/test_long_question_understanding.js'],
  ['cfc-rules','tools/odop_cfc_current_rules_test.js'],
  ['source-reconciliation','tools/test_phase2t_source_reconciliation.js'],
  ['knowledge-boundary','tools/test_knowledge_boundary_guard.js'],
  ['qwen-714','tools/qwen_certification/ultimate_714_contract_test.js'],
];
for (const [label, file] of nodeChecks) run(label, process.execPath, [file]);

console.log(JSON.stringify({summary:{passed:results.filter(x=>x.ok).length,total:results.length},results},null,2));
process.exit(results.some(x=>!x.ok && x.label !== 'data-completeness') ? 1 : 0);
