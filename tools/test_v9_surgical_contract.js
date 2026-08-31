const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'mainHandler.js'), 'utf8');
function pass(name, ok){ console.log(`${ok?'✅ PASS':'❌ FAIL'} | ${name}`); return ok; }
let ok=true;
const def = src.indexOf('const isDefinitionTurn');
const rescue = src.indexOf('const resolvedConceptRecordV8');
ok &= pass('concept rescue is declared only after isDefinitionTurn', def >= 0 && rescue > def);
ok &= pass('concept rescue remains single-intent guarded', /if \(isDefinitionTurn && !nluResult\.plan\?\.multiIntent\)/.test(src));
ok &= pass('calculation preservation remains', /nluResult\.intent = 'CALCULATE';/.test(src));
ok &= pass('concrete calculation identity remains', /entityResolutionSource: 'concrete_calculation_identity'/.test(src));
ok &= pass('V6 concept dispatch remains', /const conceptResult = await handleConceptDefinition\(question, null, lang\)/.test(src));
ok &= pass('V6 final calculation preservation remains', /activeRecord\.calculation/.test(src));
console.log(`SUMMARY | V9 surgical contract ${ok?6:0}/6`);
process.exit(ok?0:1);
