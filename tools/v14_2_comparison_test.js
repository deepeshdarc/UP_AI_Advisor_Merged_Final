const assert=require('assert');
const {parseQuery}=require('../services/queryParser');
const {getSchemes,getServices}=require('../services/schemeData');
(async()=>{
 const schemes=await getSchemes(); const services=await getServices(); const records=[...schemes,...services];
 let r=parseQuery('ODOP vs Mukhmantri',records,{},{});
 assert.strictEqual(r.intent,'AMBIGUOUS_COMPARISON_TARGET');
 assert.ok(Array.isArray(r.entities?.ambiguous_comparison_groups));
 assert.ok(r.entities.ambiguous_comparison_groups.length>=2);
 const keys=r.entities.ambiguous_comparison_groups.map(g=>g.key);
 assert.ok(keys.some(k=>/odop/i.test(k)));
 assert.ok(keys.some(k=>/mukh/i.test(k)));
 console.log('✅ V14.2 comparison multi-ambiguity: 4/4 PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
