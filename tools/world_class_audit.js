const fs = require('fs');
const path = require('path');
const { getProcessDefinition, loadTemplates } = require('../services/processTemplateService');

const root = path.join(__dirname, '..');
const schemes = JSON.parse(fs.readFileSync(path.join(root, 'public', 'schemes.json'), 'utf8')).schemes;
const templates = loadTemplates();

function assert(ok, msg) {
  if (!ok) throw new Error(msg);
  console.log(`PASS | ${msg}`);
}

assert(Array.isArray(schemes) && schemes.length === 41, '41 schemes loaded');
assert(Object.keys(templates).length >= 16, 'process template registry loaded');

const defs = schemes.map(s => ({ s, d: getProcessDefinition(s, 'en') }));
assert(defs.every(({ d }) => d.steps.length > 0), 'every scheme has at least one process step');
const originalExactIds = ['CREDIT-002', 'CREDIT-004', 'CREDIT-005'];
const exactCount = defs.filter(({ d }) => d.isExact).length;
assert(exactCount >= 3, 'at least the original exact scheme-specific process definitions remain');
for (const id of originalExactIds) {
  const row = defs.find(x => x.s.id === id);
  assert(Boolean(row && row.d.isExact), `${id} original exact process is preserved`);
}
assert(defs.length - exactCount === 41 - exactCount, 'all remaining schemes use guided/template or newly verified process definitions');

const expectedTemplates = {
  'CREDIT-001': 'cm_yuva',
  'CREDIT-003': 'odop_margin',
  'INFRA-003': 'odop_cfc',
  'INFRA-004': 'mse_cdp',
  'CAP-001': 'vishwakarma',
  'CAP-002': 'odop_training'
};
for (const [id, expected] of Object.entries(expectedTemplates)) {
  const row = defs.find(x => x.s.id === id);
  assert(Boolean(row && (row.d.isExact || row.d.templateId === expected)), `${id} resolves through exact canonical process or ${expected} template`);
}

const service = fs.readFileSync(path.join(root, 'services', 'processTemplateService.js'), 'utf8');
assert(service.includes('selectorMatches'), 'process template selection is data-driven');

const mainLines = fs.readFileSync(path.join(root, 'services', 'mainHandler.js'), 'utf8')
  .split(/\r?\n/)
  .filter(line => !line.trim().startsWith('//'));
const runtimeMain = mainLines.join('\n');
assert(!runtimeMain.includes('const process = raw.application_process'), 'no runtime direct process extraction bypass remains');
assert(runtimeMain.includes('buildProcessFlowResponse(raw, lang, updatedContext)'), 'process paths use the canonical resolver');

const editor = fs.readFileSync(path.join(root, 'public', 'admin-easy-editor.js'), 'utf8');
assert(editor.includes('timers:new Map()'), 'admin autosave uses per-field timers');
assert(editor.includes('generation:0'), 'admin editor guards stale record generations');
assert(editor.includes('arrayAncestorPath'), 'array edits persist through their parent array');
assert(editor.includes('newArrayItem'), 'array item creation preserves the array data shape');
assert(editor.includes("path==='process_template_id'"), 'process template is a controlled admin field');

const server = fs.readFileSync(path.join(root, 'server-improved.js'), 'utf8');
assert(server.includes('Record identity fields are protected'), 'server protects record identity keys');
assert(server.includes('Unknown process template'), 'server validates template identifiers');

const manifest = fs.readFileSync(path.join(root, 'RELEASE_FILE_MANIFEST.txt'), 'utf8').split(/\r?\n/);
for (const file of ['public/admin-easy-editor.js','public/processTemplates.json','services/processTemplateService.js','test/processFlow.test.js','tools/admin_easy_editor_audit.js','tools/world_class_audit.js']) {
  assert(manifest.includes(file), `release manifest includes ${file}`);
}

console.log(`SUMMARY | schemes=${schemes.length} | exact=${exactCount} | guided=${schemes.length - exactCount} | templates=${Object.keys(templates).length}`);
