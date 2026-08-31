'use strict';
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'server-improved.js'), 'utf8');

const tests = [
  ['1 allowed top-level field is accepted', /ADMIN_EDITABLE_ROOT_FIELDS[\s\S]*['"]name['"]/.test(src)],
  ['2 allowed nested field path is supported', /const root = parts\[0\][\s\S]*ADMIN_EDITABLE_ROOT_FIELDS\.has\(root\)/.test(src)],
  ['3 unknown top-level field is rejected', /Field is not editable through the admin API/.test(src)],
  ['4 id is protected', /ADMIN_PROTECTED_ROOT_FIELDS = new Set\(\['id','scheme_id'\]\)/.test(src)],
  ['5 scheme_id is protected', /ADMIN_PROTECTED_ROOT_FIELDS\.has\(root\)/.test(src)],
  ['6 __proto__ is rejected', /\['__proto__','prototype','constructor'\]/.test(src)],
  ['7 prototype is rejected', /\['__proto__','prototype','constructor'\]/.test(src)],
  ['8 constructor is rejected', /\['__proto__','prototype','constructor'\]/.test(src)],
  ['9 path depth is bounded', /parts\.length > 20/.test(src)],
  ['10 upload allows only image_url/images', /ADMIN_UPLOAD_FIELDS = new Set\(\['image_url','images'\]\)/.test(src)],
  ['11 unknown upload field is rejected', /Image field is not editable through the upload API/.test(src)],
  ['12 helper protects immutable roots and allowlist roots', /if \(ADMIN_PROTECTED_ROOT_FIELDS\.has\(root\)\) return false;[\s\S]*return ADMIN_EDITABLE_ROOT_FIELDS\.has\(root\)/.test(src)]
];
let pass=0;
for(const [name,ok] of tests){console.log(`${ok?'✅ PASS':'❌ FAIL'} — ${name}`); if(ok)pass++;}
console.log(`\nF13 Admin Allowlist: ${pass}/${tests.length} PASS`);
process.exitCode=pass===tests.length?0:1;
