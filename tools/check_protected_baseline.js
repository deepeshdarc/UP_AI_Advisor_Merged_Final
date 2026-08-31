'use strict';
const fs=require('fs'); const path=require('path'); const crypto=require('crypto');
const root=path.resolve(__dirname,'..');
const m=JSON.parse(fs.readFileSync(path.join(__dirname,'forensic','protected-baseline.json'),'utf8'));
const bad=[];
for(const e of m.entries||[]){const p=path.join(root,e.file); if(!fs.existsSync(p)){bad.push(`${e.file}: missing`);continue;} const h=crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'); if(h!==e.sha256) bad.push(`${e.file}: expected ${e.sha256}, got ${h}`);}
if(bad.length){console.error('❌ Protected baseline FAILED\n'+bad.join('\n'));process.exit(1)}
console.log(`✅ Protected baseline PASS (${(m.entries||[]).length} files)`);
