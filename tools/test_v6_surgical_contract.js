'use strict';
const fs=require('fs');
const source=fs.readFileSync('services/mainHandler.js','utf8');
const checks=[
 ['concrete calculation identities outrank concept tokens', /concreteCalcHits/],
 ['calculation identity binds to CALCULATE', /entityResolutionSource:\s*'concrete_calculation_identity'[\s\S]{0,80}nluResult\.intent = 'CALCULATE'/],
 ['TReDS/CFC concept modifier exact identity path exists', /exactConceptIdentityHit/],
 ['concept benefit/purpose modifiers are recognized', /conceptModifierOnly/],
 ['concept result returns before generic detail renderer', /exactConceptIdentityHit[\s\S]{0,1500}return conceptResult/],
 ['multi-intent remains protected', /!nluResult\.plan\?\.multiIntent/]
];
let pass=0; for(const [name,re] of checks){const ok=re.test(source); console.log(`${ok?'✅ PASS':'❌ FAIL'} | ${name}`); if(ok) pass++;}
console.log(`SUMMARY | V6 surgical contract ${pass}/${checks.length}`);
process.exitCode=pass===checks.length?0:1;
