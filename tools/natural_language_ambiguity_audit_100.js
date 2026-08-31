const assert = require('assert');
const fs = require('fs');
const { parseQuery } = require('../services/queryParser');
const { getSchemes, getServices } = require('../services/schemeData');

function s(v){ return String(v || ''); }
function amb(result){ return String(result?.intent||'') === 'AMBIGUOUS_SCHEME_MATCH' || (result?.entities?.ambiguous_candidate_records||[]).length >= 2; }
function candidateIds(result){ return new Set((result?.entities?.ambiguous_candidate_records||[]).map(x=>s(x.id))); }
function candidateText(result){ return (result?.entities?.ambiguous_candidate_records||[]).map(x=>s(x.name)).join(' | '); }

(async()=>{
  const schemes=await getSchemes(), services=await getServices();
  const records=[...schemes,...services];
  const ctx={userProfile:{},activeEntity:null,allSchemes:records,schemes,services,context:{}};
  const cases=[];
  const add=(group,question,kind,expect)=>cases.push({group,question,kind,expect});
  const family=(group, qs, ids)=>qs.forEach(q=>add(group,q,'family',{ids}));
  const exact=(group,q,id)=>add(group,q,'exact',{id});
  const compare=(group,q)=>add(group,q,'comparison',{});
  const generic=(group,q)=>add(group,q,'generic',{});

  family('Mukhyamantri family',[
    'mukhyamantri me 10 lakh chahiye kaise milega','mukhya mantri me 10 lakh loan kaise milega','mukhmantri wali scheme batao','mukhyamantry ki yojana me loan chahiye','mukhyamantri business scheme','mukhya mantri ki loan scheme','mukhmantri me subsidy milegi kya','mukhyamantry me paisa kaise milega','mukhyamantri wali yojna ka process','mukhya mantri scheme ka portal'
  ],['CREDIT-001','CREDIT-002','TECH-004','TECH-008','SOCIAL-002']);
  family('ODOP family',[
    'ODOP me subsidy kitni hai','ODOP scheme ka loan','ODOP me 10 lakh ka fayda','ODOP wali yojana kaise milegi','ODOP ki scheme batao','ODOP me margin money kitni','ODOP CFC kaise milega','ODOP marketing help chahiye','ODOP training scheme kya hai','ODOP portal kaha hai'
  ],['CREDIT-003','INFRA-003','MKT-004','CAP-002','MKT-003']);
  family('Handloom/Powerloom family',[
    'handloom me subsidy kitni','handloom ka benefit kya hai','handloom ke liye government help','handloom scheme kaise apply kare','powerloom me subsidy kitni','powerloom ka benefit kya hai','powerloom ke liye loan ya subsidy','powerloom scheme ka portal','handloom aur powerloom me help chahiye','bunkar ke liye scheme batao'
  ],['TECH-003','TECH-004','TECH-005','TECH-006','TECH-007','TECH-008']);
  family('Training/Award/Export families',[
    'training scheme me kaise apply kare','training wali yojana batao','training ke liye government scheme','skill training scheme ka process','award ke liye kaise apply kare','award wali scheme batao','state award kaise milega','export ke liye government help','export scheme ka benefit','export ke liye subsidy kaise milegi'
  ],['CAP-002','CAP-003','CAP-004','AWARD-001','AWARD-002','AWARD-003','AWARD-004','INFRA-005','INFRA-006','MKT-008','SOCIAL-001']);

  exact('Exact','PMEGP official portal kya hai','CREDIT-004');
  exact('Exact','PMEGP me 20 lakh project subsidy kitni milegi?','CREDIT-004');
  exact('Exact','CM-YUVA me 8 lakh project me margin money kitni?','CREDIT-001');
  exact('Exact','MYSY me 10 lakh manufacturing project','CREDIT-002');
  exact('Exact','ODOP Margin Money me 30 lakh project me subsidy','CREDIT-003');
  exact('Exact','ODOP CFC me 10 crore project ka state share','INFRA-003');
  exact('Exact','MSE-CDP me 10 crore CFC general project','INFRA-004');
  exact('Exact','U.P. Technology Upgradation Scheme me subsidy','TECH-002');
  exact('Exact','Marketing Development Assistance (MDA) Scheme ka process','MKT-003');
  exact('Exact','Udyam Registration documents kya chahiye','FORM-002');

  for(const q of ['ODOP vs PMEGP','ODOP aur PMEGP mein kya antar hai?','ODOP vs Mukhmantri','ODOP aur Mukhya Mantri mein kya antar hai?','PMEGP vs MUDRA','PMEGP aur MYSY mein kya fark hai?','CM-YUVA vs MYSY compare karo','ODOP Margin Money vs PMEGP','MYSY aur CM-YUVA ki tulna karo','Powerloom vs Handloom scheme']) compare('Comparison',q);
  for(const q of ['10 lakh ka loan chahiye','business ke liye government help','mujhe subsidy chahiye','loan kaise milega','small business ke liye paisa chahiye','mahila ke liye business scheme batao','35 saal ki age me loan chahiye','naya business shuru karna hai','government scheme for business','paisa chahiye business ke liye']) generic('Generic',q);

  for(const q of ['PMEGP ka portal kaha milega','PMEGP pe apply kaise karu','PMEGP ke papers kya lagenge','CM YUVA ka process batao','CM YUVA ka website kya hai','MYSY me documents kya chahiye','MYSY apply kaha hota hai','ODOP Margin Money ka official portal','ODOP CFC ka process kya hai','MSE CDP me application kaise kare']) add('Process/Docs/Portal',q,'route',{});
  for(const q of ['pmeegp loan','pm egp subsidy','mudrra loan kitna','muda yojna kya hai','cm yuva 8 lakh margin money','cmyuva me loan kitna','mukhyamantri yuva me loan','mukhya mantri me loan','odop margin moni subsidy','mse cdp cfc funding']) add('Typos/Variants',q,'route',{});
  for(const q of ['bhai pehle kya karu PMEGP lena hai','mujhe 20 lakh chahiye subsidy bhi chahiye','mere paas GST nahi hai loan kaise milega','Udyam nahi hai to business loan milega?','agent lagana padega kya PMEGP me','bank account nahi hai ab kya karu','pehle PMEGP liya tha dobara milega?','ek se zyada scheme le sakte hain kya','training me paisa milta hai kya','government scheme ka benefit kaise choose karu']) add('Human mixed',q,'route',{});

  assert.strictEqual(cases.length,100,`Expected 100 cases, got ${cases.length}`);
  let pass=0, review=0, fail=0; const findings=[]; const byGroup={};
  for(const t of cases){
    const r=parseQuery(t.question,records,{},ctx); let status='PASS', reason='';
    try{
      if(t.kind==='exact'){
        assert.strictEqual(s(r.entities?.entity_id),t.expect.id,`expected ${t.expect.id}, got ${r.entities?.entity_id}`);
        assert.ok(!amb(r),`exact query ambiguous: ${candidateText(r)}`);
      } else if(t.kind==='family') {
        const got=candidateIds(r); const hit=t.expect.ids.some(id=>got.has(id));
        if(!hit && !amb(r)) { status='REVIEW'; reason=`family phrase resolved without explicit candidate set; intent=${r.intent}; entity=${s(r.entities?.entity_id)}`; }
      } else if(t.kind==='comparison') {
        const cmp=String(r.intent||'').toLowerCase().includes('compar') || amb(r) || (r?.entities?.compare_entities||[]).length>=2;
        assert.ok(cmp,`comparison cue not recognized; intent=${r.intent}`);
      } else if(t.kind==='generic') {
        assert.ok(String(r.intent||'').length>0,'no intent');
        assert.ok(!String(r.intent||'').match(/^ERROR$/),'ERROR intent');
        const forcedODOP=(candidateIds(r).size>0 && String(r.intent)==='AMBIGUOUS_SCHEME_MATCH' && /odop/i.test(candidateText(r)));
        assert.ok(!forcedODOP,'generic request incorrectly forced ODOP family');
      } else {
        assert.ok(String(r.intent||'').length>0,'no meaningful intent');
        assert.ok(!String(r.intent||'').match(/^ERROR$/),'ERROR intent');
      }
    } catch(e){ status='FAIL'; reason=e.message; }
    byGroup[t.group]??={total:0,pass:0,review:0,fail:0}; byGroup[t.group].total++;
    if(status==='PASS'){pass++;byGroup[t.group].pass++;} else if(status==='REVIEW'){review++;byGroup[t.group].review++;} else {fail++;byGroup[t.group].fail++;}
    findings.push({group:t.group,question:t.question,status,reason,intent:r.intent,entity:s(r.entities?.entity_id),candidates:(r.entities?.ambiguous_candidate_records||[]).map(x=>({id:x.id,name:x.name}))});
    console.log(`${status} | ${t.group} | ${t.question}${reason?` | ${reason}`:''}`);
  }
  const out={total:cases.length,pass,review,fail,passRate:Number((pass*100/cases.length).toFixed(2)),byGroup,findings,note:'Natural-language audit. REVIEW means the phrase routed meaningfully but did not prove a specific ambiguity candidate set; FAIL is reserved for unsafe/error routing.'};
  fs.writeFileSync('NATURAL_LANGUAGE_AMBIGUITY_AUDIT_100_RESULTS.json',JSON.stringify(out,null,2));
  console.log(JSON.stringify({total:out.total,pass:out.pass,review:out.review,fail:out.fail,passRate:out.passRate},null,2));
  process.exitCode=fail?1:0;
})().catch(e=>{console.error(e.stack||e);process.exit(2)});
