const fs = require('fs');
const path = require('path');
const toolkit = require('../services/advisorToolkit');

function load(){
  const schemes = JSON.parse(fs.readFileSync(path.join(__dirname,'../public/schemes.json'),'utf8')).schemes;
  const services = JSON.parse(fs.readFileSync(path.join(__dirname,'../public/services.json'),'utf8')).services;
  return {schemes,services};
}

describe('Advisor Toolkit',()=>{
  test('parses a practical Hindi/Hinglish applicant profile',()=>{
    const p=toolkit.parseApplicantProfile('Meri age 29 hai, main Varanasi me textile business start karna chahta hoon, 8 lakh chahiye aur Udyam hai');
    expect(p.age).toBe(29);
    expect(p.district).toBe('Varanasi');
    expect(p.sector).toBe('textile');
    expect(p.business_type).toBe('new');
    expect(p.requested_amount_rupees).toBe(800000);
    expect(p.udyam).toBe(true);
  });

  test('never ranks an explicitly age-ineligible record',()=>{
    const r={id:'X',name:'Age Scheme',record_type:'Scheme',eligibility_profile:{applicant_scope:'individual',age_rule:{type:'explicit',min:21,max:40}},max_limit_value:1000000};
    const out=toolkit.recommendSchemes('meri age 55 hai aur loan chahiye',[r]);
    expect(out.recommendations).toHaveLength(0);
  });

  test('builds evidence without inventing a GO URL',()=>{
    const e=toolkit.evidenceForRecord({id:'X',name:'Test',source_url:'https://example.gov.in/scheme',go_link:null,last_updated:'2026-08-31'});
    expect(e.evidence).toEqual([{type:'official_source',url:'https://example.gov.in/scheme',verified_on:'2026-08-31'}]);
  });

  test('builds readiness for a structured record',()=>{
    const r={id:'X',name:'Test',source_url:'https://example.gov.in',last_updated:'2026-08-31',eligibility_profile:{age_rule:{type:'explicit',min:21,max:40}},required_documents:['Aadhaar','Project report'],application_process:['Apply online']};
    const out=toolkit.buildReadiness(r,{age:29,district:'Varanasi'});
    expect(out.readiness_score).toBeGreaterThan(0);
    expect(out.documents).toHaveLength(2);
    expect(out.process).toHaveLength(1);
  });

  test('action plan exposes DIC and next actions without an AI dependency',()=>{
    const {schemes,services}=load();
    const out=toolkit.buildActionPlan('Varanasi me 8 lakh ka textile business start karna hai',schemes,services,{});
    expect(out.generated_by).toBe('deterministic-advisor-toolkit');
    expect(out.profile.district).toBe('Varanasi');
    expect(Array.isArray(out.next_actions)).toBe(true);
    expect(out.dic?.address).toBeTruthy();
  });
});
