const fs=require('fs');
const {mainHandler}=require('./services/mainHandler');
const {getSchemeData,clearCache}=require('./services/schemeData');

let pass=0, fail=0; const results=[];
function check(name, ok, detail=''){results.push({name,pass:!!ok,detail}); if(ok) pass++; else fail++;}
async function ask(q,state={context:{userProfile:{}},history:[]},lang){return mainHandler(q,lang||(/[\u0900-\u097f]/.test(q)?'hi':'en'),{...state});}
(async()=>{
 const all=await getSchemeData(true); const schemes=all.filter(x=>x.record_type!=='Service'); const services=all.filter(x=>x.record_type==='Service');
 const base=()=>({context:{userProfile:{}},history:[],allSchemes:all,schemes,services});
 let r;
 // Ambiguity gate and structured candidates
 r=await ask('ODOP',base()); check('ODOP ambiguous',r.mode==='clarification_needed' && r.candidates?.length>=3 && !r.updatedContext?.activeEntity?.id);
 r=await ask('ODOP subsidy',base()); check('ODOP subsidy does not bypass ambiguity',r.mode==='clarification_needed' && r.candidates?.length>=3);
 r=await ask('ODOP Margin Money',base()); check('ODOP Margin Money specific',r.mode==='scheme_detail_full'&&r.scheme?.id==='CREDIT-003');
 r=await ask('Margin Money',base()); check('Margin Money broad ambiguous',r.mode==='clarification_needed'&&r.candidates?.length>=2);
 r=await ask('CM YUVA 5 lakh margin money',base()); check('CM YUVA explicit acronym',r.mode==='calculation'&&r.scheme?.id==='CREDIT-001');
 // Candidate selection memory
 let state=base(); r=await ask('ODOP',state); state.context={...state.context,...r.updatedContext}; r=await ask('2',state); state.context={...state.context,...r.updatedContext}; check('Candidate number selection',r.scheme?.id==='INFRA-003'&&r.mode==='scheme_detail_full');
 // Follow-up chain
 state=base(); for(const q of ['PMEGP kya hai?','iske liye kaun eligible hai?','isme 20 lakh par subsidy kitni milegi?','iska process kya hai?']){r=await ask(q,state);state.context={...state.context,...(r.updatedContext||{})};}
 check('PMEGP follow-up chain',r.mode==='process'&&r.scheme?.id==='CREDIT-004');
 // Context switch
 state=base(); r=await ask('MSFEC kya hai?',state); state.context={...state.context,...r.updatedContext}; r=await ask('iska process?',state); state.context={...state.context,...r.updatedContext}; r=await ask('ODOP',state); check('Fresh explicit entity replaces service context',r.mode==='clarification_needed'&&r.candidates?.length>=3);
 // Calculations
 r=await ask('PMEGP me 20 lakh project par subsidy kitni milegi?',base()); check('PMEGP 20L',r.mode==='clarification_needed'&&r.scheme?.id==='CREDIT-004'&&Array.isArray(r.missingInputs)&&r.missingInputs.includes('location_category'));
 r=await ask('ODOP Margin Money me 40 lakh project par kitni subsidy?',base()); check('ODOP Margin 40L',r.mode==='calculation'&&r.scheme?.id==='CREDIT-003'&&r.result?.subsidy===8&&r.result?.own_contribution===4&&r.result?.bank_loan===28);
 r=await ask('ODOP CFC me 15 crore special project ka share batao',base()); check('ODOP CFC 15Cr',r.mode==='calculation'&&r.scheme?.id==='INFRA-003'&&r.result?.state_share_cr===9&&r.result?.spv_share_cr===6);
 r=await ask('MSE-CDP CFC me 10 crore project me SC ST category ka kitna share?',base()); check('MSE-CDP 10Cr',r.mode==='calculation'&&r.scheme?.id==='INFRA-004');
 r=await ask('PLEDGE me 20 acre ke liye kitna loan milega?',base()); check('PLEDGE acre input',r.mode==='calculation');
 r=await ask('how to calculate PMEGP subsidy',base()); check('Missing calculation input asks clarification',/project cost|परियोजना लागत/i.test(r.reply||'')&&['calculation','clarification_needed'].includes(r.mode));
 // Eligibility
 for(const q of ['PMEGP mein kitni umr chahiye','Who is eligible for PMEGP?','PMEGP ke liye kaun eligible hai?']){r=await ask(q,base()); check('Eligibility '+q,r.mode==='eligibility_info'||r.mode==='eligibility_check');}
 // Recommendation
 r=await ask('सबसे अच्छी योजना कौन सी है?',base()); check('Generic best scheme clarifies',r.mode==='clarification_needed');
 r=await ask('25 saal ka hoon manufacturing business start karna hai, 20 lakh budget hai',base()); check('Contextual recommendation',r.mode==='recommendation');
 r=await ask('10 lakh ke liye mere liye best business loan scheme kaunsi hai?',base()); check('Budget recommendation',r.mode==='recommendation');
 // Comparison
 r=await ask('PMEGP vs MYSY',base()); check('Comparison PMEGP/MYSY',r.mode==='comparison'&&r.updatedContext?.activeEntities?.length>=2);
 r=await ask('UP MSME Promotion Policy subsidy for 500 lakh investment in Madhyanchal for special category',base()); check('UP MSME regional alias + special calculation',r.mode==='calculation'&&r.scheme?.id==='TECH-001'&&r.result?.subsidy===110);
 r=await ask('सभी योजनाएँ दिखाइए',base(),'hi'); check('Hindi list alternate nasal spelling',r.mode==='list_all'&&Array.isArray(r.schemes)&&r.schemes.length===schemes.length);
 r=await ask('PMEGP और MYSY में तुलना बताइए',base(),'hi'); check('Hindi comparison multi-entity',r.mode==='comparison'&&r.schemeA?.id==='CREDIT-004'&&r.schemeB?.id==='CREDIT-002');
 r=await ask('PMEGP aur MUDRA mein difference kya hai?',base()); check('Hindi comparison',r.mode==='comparison');
 // Service/concept
 r=await ask('delayed payment kya hai',base()); check('Service identity',r.mode==='service_detail_full'&&r.scheme?.id==='GRIEV-001');
 r=await ask('ZED certification scheme kya hai?',base()); check('Concept ZED',r.mode==='concept');
 r=await ask('ODOP Margin Money me 40 lakh calculation',base()); check('Concept does not steal calculation',r.mode==='calculation'&&r.scheme?.id==='CREDIT-003');
 // Noise
 r=await ask('pmeegp kya he',base()); check('PMEGP typo',r.scheme?.id==='CREDIT-004');
 r=await ask('mudrra loan',base()); check('MUDRA noisy',r.scheme?.id==='CREDIT-005'||r.mode==='scheme_detail_full');
 // Multi-intent
 r=await ask('PMEGP kya hai aur 20 lakh par subsidy kitni milegi aur documents bhi batao',base()); check('Multi intent',r.mode==='multi_intent'||(r.reply&&/subsid/i.test(r.reply)));
 // Profile + district persistence at main-handler level
 state=base(); r=await ask('mera naam Deepesh hai',state); state.context={...state.context,...r.updatedContext}; r=await ask('main Varanasi se hoon',state); state.context={...state.context,...r.updatedContext}; r=await ask('PMEGP kya hai?',state); state.context={...state.context,...r.updatedContext}; check('Profile survives normal answer',state.context.userProfile?.name&&state.context.userProfile?.district);
 // Dynamic mutation
 const p='public/schemes.json', before=fs.readFileSync(p,'utf8'); try{const j=JSON.parse(before); const rec=(j.schemes||j).find(x=>x.id==='CREDIT-004'); rec.description='__DYNAMIC_PROOF__'; fs.writeFileSync(p,JSON.stringify(j,null,2)); clearCache(); const fresh=await getSchemeData(true); r=await ask('PMEGP',{context:{userProfile:{}},history:[],allSchemes:fresh,schemes:fresh.filter(x=>x.record_type!=='Service'),services:fresh.filter(x=>x.record_type==='Service')}); check('Dynamic detail mutation',String(r.reply||'').includes('__DYNAMIC_PROOF__'));} finally {fs.writeFileSync(p,before); clearCache();}
 try{const j=JSON.parse(before);const rec=(j.schemes||j).find(x=>x.id==='CREDIT-004');rec.calculation.rules[0].variables.subsidy_rate=16;fs.writeFileSync(p,JSON.stringify(j,null,2));clearCache();const fresh2=await getSchemeData(true);r=await ask('PMEGP subsidy for 20 lakh urban general manufacturing project',{context:{userProfile:{}},history:[],allSchemes:fresh2,schemes:fresh2.filter(x=>x.record_type!=='Service'),services:fresh2.filter(x=>x.record_type==='Service')});check('Dynamic calculation mutation',r.result?.subsidy===3.2);}finally{fs.writeFileSync(p,before);clearCache();}
 console.log(JSON.stringify({total:pass+fail,pass,fail,passRate:+(100*pass/(pass+fail)).toFixed(2),results},null,2));
 if(fail) process.exitCode=1;
})().catch(e=>{console.error(e);process.exit(2)});
