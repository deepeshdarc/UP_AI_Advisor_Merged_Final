'use strict';
const fs=require('fs');
const s=fs.readFileSync(require('path').resolve(__dirname, '..', 'services', 'mainHandler.js'),'utf8');
const checks=[
 ['numeric/calculation gate exists before concrete identity lock', /hasNumericProjectInputV8[\s\S]*hasExplicitCalcCueV8[\s\S]*concreteCalcCandidatesV8/],
 ['generic recommendation terms are classified separately from promotion', /genericIdentityTokensV8[\s\S]*'loan'[\s\S]*'support'/i],
 ['longest concrete identity wins', /topLen[\s\S]*uniqueTop[\s\S]*concrete_calculation_identity/],
 ['CALCULATE is bound to concrete identity', /entityResolutionSource:\s*'concrete_calculation_identity'[\s\S]*nluResult\.intent = 'CALCULATE'/],
 ['resolved concept modifier rescue exists', /resolvedConceptRecordV8[\s\S]*conceptModifierV8[\s\S]*handleConceptDefinition/],
 ['concept rescue excludes concrete scheme wording', /excludesConcreteSchemeV8[\s\S]*!excludesConcreteSchemeV8/],
 ['multi-intent remains protected', /isDefinitionTurn && !nluResult\.plan\?\.multiIntent/],
 ['final calculation preservation remains', /String\(nluResult\.intent \|\| ''\)\.toUpperCase\(\) !== 'CALCULATE'/]
];
let p=0;
for(const [n,r] of checks){const ok=r.test(s); console.log(`${ok?'✅ PASS':'❌ FAIL'} | ${n}`); if(ok)p++;}
console.log(`SUMMARY | V8 surgical contract ${p}/${checks.length}`);
process.exitCode=p===checks.length?0:1;
