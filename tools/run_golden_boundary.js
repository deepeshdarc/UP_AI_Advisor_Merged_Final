const { mainHandler } = require('../services/mainHandler');
const { handleCalculation } = require('../services/calculator');
const { calculateDynamically } = require('../services/dynamicCalculator');
const { getSchemeData } = require('../services/schemeData');
const golden = require('../tests/golden_test_cases.json');
const boundary = require('../tests/boundary_calculation_cases.json');
function norm(s){return String(s||'').toLowerCase();}
function modeMatches(actual, expected){return String(expected).split('|').includes(String(actual));}
function tokenMatches(reply, token){return String(token).split('|').some(x=>norm(reply).includes(norm(x)));}
function nums(text){return (String(text||'').match(/\b\d+(?:,\d{2,3})*(?:\.\d+)?\b/g)||[]).map(x=>Number(x.replace(/,/g,'')));}
function hasNumber(text,n){return nums(text).some(x=>Math.abs(x-n)<0.011);}
(async()=>{
 let gf=0,bf=0;
 for(const tc of golden){const r=await mainHandler(tc.q,'hi',{});const f=[];if(!modeMatches(r.mode,tc.mode))f.push(`mode=${r.mode} expected=${tc.mode}`);if(tc.scheme&&r.scheme?.id!==tc.scheme)f.push(`scheme=${r.scheme?.id} expected=${tc.scheme}`);for(const t of tc.contains||[])if(!tokenMatches(r.reply,t))f.push(`missing=${t}`);if(f.length){gf++;console.log(`GOLDEN FAIL | ${tc.id} | ${f.join(' | ')}`);}else console.log(`GOLDEN PASS | ${tc.id}`);}
 const all=await getSchemeData(); for(const tc of boundary){const scheme=all.find(x=>String(x.id)===tc.scheme);const raw=scheme?._raw||scheme;const result=calculateDynamically(raw,tc.q,'hi',{entities:tc.contextEntities||{}});const f=[];if(!result?.reply)f.push('no reply');for(const n of tc.expected)if(!hasNumber(result.reply,n))f.push(`missing=${n}`);if(f.length){bf++;console.log(`BOUNDARY FAIL | ${tc.id} | ${f.join(' | ')}`);}else console.log(`BOUNDARY PASS | ${tc.id}`);}
 console.log(`\nSUMMARY: Golden ${golden.length-gf}/${golden.length} | Boundary ${boundary.length-bf}/${boundary.length}`);process.exitCode=(gf||bf)?1:0;
})();
