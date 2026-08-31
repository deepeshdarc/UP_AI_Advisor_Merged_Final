'use strict';

const fs = require('fs');
const { getProcessDefinition } = require('../services/processTemplateService');

const data = JSON.parse(fs.readFileSync('public/schemes.json', 'utf8'));
const schemes = Array.isArray(data) ? data : (data.schemes || []);

const rows = schemes.map(raw => {
  const def = getProcessDefinition(raw, 'en');
  const steps = Array.isArray(def?.steps) ? def.steps.filter(Boolean) : [];
  const effectiveExact = Boolean(def?.isExact) && steps.length > 0;
  const rawExact = Array.isArray(raw.application_process) && raw.application_process.filter(Boolean).length > 0;
  return {
    id: raw.id,
    name: raw.name,
    raw_application_process: rawExact,
    effective_type: def?.type || null,
    is_exact_contract: Boolean(def?.isExact),
    effective_exact: effectiveExact,
    steps: steps.length,
    canonical_source: raw.source_url || null,
    process_source: def?.source || null
  };
});

const report = {
  date: '2026-08-25',
  total_schemes: schemes.length,
  raw_application_process_exact: rows.filter(r => r.raw_application_process).length,
  effective_scheme_specific_exact: rows.filter(r => r.effective_exact).length,
  effective_guided_or_template: rows.filter(r => !r.effective_exact).length,
  exact_definition_contract: rows.filter(r => r.effective_exact && (!r.canonical_source || !r.process_source || r.steps < 1)),
  rows
};

fs.writeFileSync('EFFECTIVE_PROCESS_COVERAGE_2026-08-25.json', JSON.stringify(report, null, 2) + '\n');
console.log(`Effective exact process coverage: ${report.effective_scheme_specific_exact}/${report.total_schemes}`);
console.log(`Raw application_process coverage: ${report.raw_application_process_exact}/${report.total_schemes}`);
console.log(`Guided/template coverage: ${report.effective_guided_or_template}/${report.total_schemes}`);
if (report.exact_definition_contract.length) process.exitCode = 1;
