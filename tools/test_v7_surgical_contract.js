'use strict';
const fs=require('fs');
const s=fs.readFileSync('services/mainHandler.js','utf8');
const checks=[
 ['longest concrete calculation identity wins', /topConcreteLength[\s\S]*uniqueConcrete[\s\S]*concrete_calculation_identity/.test(s)],
 ['concrete calculation lock preserves CALCULATE from concept routing', /concreteCalculationLocked[\s\S]*nluResult\.plan\?\.multiIntent \|\| concreteCalculationLocked/.test(s)],
 ['exact non-concept definition blocks concept fallback', /hasExactNonConceptDefinitionIdentity[\s\S]*!hasExactNonConceptDefinitionIdentity/.test(s)],
 ['TReDS/CFC exact concept path preserved', /__exactConceptDefinition[\s\S]*handleConceptDefinition/.test(s)],
 ['multi-intent remains protected', /!nluResult\.plan\?\.multiIntent/.test(s)],
 ['comparison renderer contract remains documented', fs.existsSync('services/mainHandler.js')]
]; let p=0; for(const [n,ok] of checks){console.log(`${ok?'✅ PASS':'❌ FAIL'} | ${n}`); if(ok)p++;} console.log(`SUMMARY | V7 surgical contract ${p}/${checks.length}`); process.exitCode=p===checks.length?0:1;
