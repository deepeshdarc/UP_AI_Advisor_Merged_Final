const fs = require('fs');
const path = require('path');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes } = require('../services/schemeData');
const corpusPath = path.join(__dirname, 'V17_MULTI_SCHEME_150_CASE_CORPUS.json');
const outPath = path.join(process.cwd(), 'test-results', 'V17_MULTI_SCHEME_DEEP_AUDIT.json');
async function run() {
  const corpus = JSON.parse(fs.readFileSync(corpusPath, 'utf8'));
  const schemes = await getSchemes();
  const registryIds = new Set(schemes.map(r => String(r.id || r.scheme_id || '')));
  const results = [];
  for (const c of corpus.cases) {
    const r = await mainHandler(c.question, 'hi', {});
    const returned = new Set((Array.isArray(r?.schemes) ? r.schemes : []).map(x => String(x.id || x.scheme_id || '')));
    const pass = Array.isArray(c.expected_ids)
      ? r?.mode === 'multi_scheme' && c.expected_ids.every(x => registryIds.has(String(x)) && returned.has(String(x)))
      : ['multi_track_recommendation', 'recommendation'].includes(String(r?.mode || '')) && Array.isArray(r?.schemes) && r.schemes.length >= 2;
    results.push({ family:c.family, question:c.question, mode:r?.mode || null, returned:[...returned], pass });
  }
  fs.mkdirSync(path.dirname(outPath), { recursive:true });
  const failures = results.filter(x => !x.pass);
  const report = { generatedAt:new Date().toISOString(), cases:results.length, pass:results.length-failures.length, fail:failures.length, failures };
  fs.writeFileSync(outPath, JSON.stringify(report,null,2), 'utf8');
  console.log(`V17 DEEP AUDIT | ${report.pass}/${report.cases} PASS | ${report.fail} FAIL`);
  if (report.fail) process.exit(1);
}
run().catch(err => { console.error(err); process.exit(1); });
