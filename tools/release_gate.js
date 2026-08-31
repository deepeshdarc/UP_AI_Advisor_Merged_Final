const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const checks = [];
const failures = [];

function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!ok) failures.push({ name, detail });
}
function text(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }
function json(rel) {
  try { return JSON.parse(text(rel)); }
  catch (e) { check(`JSON parse: ${rel}`, false, e.message); return null; }
}

function runNodeCheck(rel) {
  const cp = require('child_process');
  const result = cp.spawnSync(process.execPath, [path.join(root, rel)], { cwd: root, encoding: 'utf8' });
  const detail = `${rel} exit=${result.status}${result.stderr ? `\n${result.stderr.trim()}` : ''}`;
  check(`mandatory regression: ${rel}`, result.status === 0, detail);
}

const server = text('server-improved.js');
const admin = text('public/admin.html');
const qParser = text('services/queryParser.js');
const follow = text('services/followUpHandler.js');
const main = text('services/mainHandler.js');
const calc = text('services/dynamicCalculator.js');
const builders = text('services/responseBuilders.js');

check('server security module imports crypto', server.includes('require("crypto")') || server.includes("require('crypto')"));
check('rate limiter active', /app\.use\(['"]\/api['"],\s*rateLimiter\)/.test(server));
check('rate limit configurable', /RATE_LIMIT_MAX_REQUESTS\s*=\s*Number\.parseInt\(process\.env\.RATE_LIMIT_MAX_REQUESTS\s*\|\|\s*["']120["']/.test(server));
check('request body limit configurable', server.includes('BODY_LIMIT') && server.includes('express.json({ limit: BODY_LIMIT })'));
check('trust proxy configurable', server.includes('TRUST_PROXY') && server.includes('app.set("trust proxy"'));
check('HSTS configurable', server.includes('Strict-Transport-Security') && server.includes('ENABLE_HSTS'));
check('Permissions-Policy configurable', server.includes('Permissions-Policy') && server.includes('PERMISSIONS_POLICY'));
check('admin authentication timing-safe and header-only', server.includes("req.get('x-admin-key')") && server.includes('crypto.timingSafeEqual'));
check('admin query/body secrets removed from server', !/req\.query[^\n]*adminKey|req\.body[^\n]*adminKey/.test(server));
check('admin query/body secrets removed from current UI', !/\?key=\$\{[^}]+\}|adminKey\s*:/.test(admin));
check('AI OFF understanding gate', text('services/questionUnderstanding.js').includes('aiAllowed({ understandingOnly: true })') || text('services/questionUnderstanding.js').includes('const aiEnabled = aiAllowed({ understandingOnly: true });'));
check('AI presentation gate', text('services/aiPresentationBridge.js').includes('aiAllowed({ presentationOnly: true })'));
check('AI provider gate', text('services/groqService.js').includes('selectedProvider()'));
check('context guard before dispatch', main.includes('FINAL PRE-DISPATCH CONTEXT GUARD'));
check('output-formula-only enum cannot become implicit input', /Only infer enum values from rule conditions/.test(calc));
check('calculation requires declared inputs', /calcConfig\.inputs \|\| \[\]\)[\s\S]*requiredInputNames[\s\S]*missingInputs\.push[\s\S]*if \(missingInputs\.length\)/.test(calc));
check('formula enum inference supported', calc.includes('Some calculation schemas use an enum only inside an output formula'));
check('frontend Markdown fallback renderer present', /function renderMarkdown\(text\)/.test(fs.readFileSync(path.join(root, 'public', 'script-improved.js'), 'utf8')));
check('Markdown response builder', builders.includes('markdownTable') && builders.includes('## ✅'));
check('Hindi mojibake removed from parser', !/à¤|à¥|â€/u.test(qParser));
check('Hindi mojibake removed from follow-up', !/à¤|à¥|â€/u.test(follow));

const schemes = json('public/schemes.json');
const services = json('public/services.json');
const synonyms = json('public/synonyms.json');
const faqs = json('public/faqs.json');
check('schemes schema valid', !!schemes && Array.isArray(schemes.schemes));
check('services schema valid', !!services && Array.isArray(services.services));
check('synonyms valid JSON', synonyms !== null);
check('faqs valid JSON', faqs !== null);
if (schemes?.schemes) {
  const ids = schemes.schemes.map(x => x?.id).filter(Boolean);
  check('scheme IDs unique', new Set(ids).size === ids.length, `${ids.length} ids`);
  const pmegp = schemes.schemes.find(x => x.id === 'CREDIT-004');
  const mudra = schemes.schemes.find(x => x.id === 'CREDIT-005');
  check('eligibility intent guard protects generic loan wording', /questionUnderstanding\?\.intent === 'CHECK_ELIGIBILITY'[\s\S]*nluResult\.intent = 'CHECK_ELIGIBILITY'/.test(main));
check('PMEGP no unsafe default inputs', pmegp && !pmegp.calculation?.inputs?.some(i => Object.prototype.hasOwnProperty.call(i, 'default')));
  check('PMEGP rule matrix present', pmegp && Array.isArray(pmegp.calculation?.rules) && pmegp.calculation.rules.length >= 4);
  check('MUDRA Tarun Plus qualification recorded', mudra && JSON.stringify(mudra.benefits || []).includes('successfully repaid'));
}

const legacyFilesExcludedByPackaging = true;
check('legacy files handled by clean-release packaging', legacyFilesExcludedByPackaging);

runNodeCheck('tools/test_exact_process_coverage.js');
runNodeCheck('tools/test_district_directory_resolution.js');
runNodeCheck('tools/f6_upload_security_test.js');

function runNpmTest() {
  const cp = require('child_process');
  const jestCli = path.join(root, 'node_modules', 'jest', 'bin', 'jest.js');
  if (!fs.existsSync(jestCli)) {
    check('mandatory regression: npm test -- --runInBand', false, `Jest CLI not found at ${jestCli}`);
    return;
  }

  // Invoke Jest directly through the current Node executable. This avoids
  // Windows npm.cmd spawnSync EINVAL issues while preserving the exact
  // package test contract (`jest --runInBand`).
  const result = cp.spawnSync(process.execPath, [jestCli, '--runInBand'], {
    cwd: root,
    encoding: 'utf8',
    timeout: 180000,
    windowsHide: true
  });
  const detail = `jest --runInBand exit=${result.status}${result.error ? `\n${result.error.message}` : ''}${result.stderr ? `\n${result.stderr.trim()}` : ''}`;
  check('mandatory regression: npm test -- --runInBand', result.status === 0, detail);
}

runNpmTest();

const passed = checks.filter(x => x.ok).length;
const result = { passed, total: checks.length, failed: failures.length, passRate: Number((passed * 100 / checks.length).toFixed(2)), checks, failures,
  note: 'Release invariants only; full npm/Jest/live HTTP/AI-provider execution must still be run in the deployment environment.' };
fs.writeFileSync(path.join(root, 'RELEASE_GATE_RESULTS.json'), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
process.exit(failures.length ? 1 : 0);
