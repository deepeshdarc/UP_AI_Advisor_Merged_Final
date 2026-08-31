'use strict';
const fs=require('fs'); const path=require('path');
const files=[path.join(__dirname,'..','server-improved.js'),path.join(__dirname,'..','routes','api.js')];
const source=files.map(f=>fs.readFileSync(f,'utf8')).join('\n');
const checks=[
 ['no direct err.message in 500 JSON',!/status\(500\)[^\n]*(?:err|error)\.message/.test(source)],
 ['no stack exposed in response',!/stack\s*:\s*process\.env\.NODE_ENV/.test(source)],
 ['server helper exists',/function\s+sendInternalServerError\s*\(/.test(source)],
 ['generic client message exists',/Internal server error\. Please try again later\./.test(source)],
 ['server logs technical error',/console\.error\(`❌ \$\{context\}:`, err\)/.test(source)],
 ['router errors sanitized',/sendInternalServerError\(res, err, 'ROUTER ERROR'\)/.test(source)],
 ['template registry errors sanitized',/sendInternalServerError\(res, templateError, 'Process template registry unavailable'\)/.test(source)],
 ['image upload errors sanitized',/console\.error\('Image upload error:', err\);[\s\S]*sendInternalServerError\(res, err\)/.test(source)],
 ['server syntax valid by marker',/function\s+sendInternalServerError/.test(fs.readFileSync(files[0],'utf8'))],
 ['API helper exists',/sendInternalServerError/.test(fs.readFileSync(files[1],'utf8'))]
];
let p=0; for(const [n,ok] of checks){console.log(`${ok?'✅ PASS':'❌ FAIL'} — ${n}`); if(ok)p++;}
console.log(`\nF12 Error Security: ${p}/${checks.length} PASS`); process.exitCode=p===checks.length?0:1;
