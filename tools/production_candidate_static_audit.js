'use strict';
const assert=require('assert');
const fs=require('fs');
const path=require('path');
const root=path.join(__dirname,'..');
const read=(p)=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const services=read('public/services.json').services;
const districts=read('public/districts.json').districts;
const schemes=read('public/schemes.json').schemes;
const resources=read('public/officialResources.json');
const rules=read('public/schemes.json').business_rules;
const {handleOfficialDepartmentQuery}=require('../services/officialDirectoryHandler');
const {handleOfficialResourceQuery}=require('../services/officialResourceHandler');
const {handleMsmeClassification}=require('../services/msmeClassificationHandler');

function pass(name){console.log(`✅ ${name}`)}
assert.strictEqual(districts.length,75);
assert(districts.every(d=>Array.isArray(d.odop_products)&&d.odop_products.length));
assert.strictEqual(services.find(s=>s.id==='DIRECTORY-001').districts.length,75);
assert.strictEqual(services.find(s=>s.id==='DEPT-001').departments.length,24);
assert.strictEqual(services.find(s=>s.id==='OFFICIAL-RESOURCES-001').policy_catalog.length,23);
assert(resources.policy_catalog.length===23);
pass('75 districts + ODOP coverage + synchronized directory');
pass('24 official department/support entries loaded');
pass('23 verified official policy-document links loaded');

(async()=>{
 const dirCases=['MSME department directory','Nivesh Mitra official portal','Udyam Registration official website','Labour Department MSME support'];
 for(const q of dirCases){const r=handleOfficialDepartmentQuery(q,services,'en');assert(r&&r.mode==='department_directory',q);}
 pass(`Department directory routing ${dirCases.length}/${dirCases.length}`);
 const resCases=['UP Textile and Garmenting Policy 2022 GO','UP MSME Promotion Policy 2022 document','UP Export Promotion Policy 2025-30 PDF'];
 for(const q of resCases){const r=handleOfficialResourceQuery(q,services,'en');assert(r&&(r.mode==='official_resource'||r.mode==='official_resource_candidates'),q);}
 pass(`Official resource routing ${resCases.length}/${resCases.length}`);
 const tests=[
  ['100 cr turnover only', {entities:{turnover_crore:100},originalQuestion:'100 crore turnover kis category me?'}, /अंतिम MSME श्रेणी|final MSME category/],
  ['100+20', {entities:{turnover_crore:100,investment_crore:20},originalQuestion:'100 crore turnover aur 20 crore investment'}, /Small Enterprise/],
  ['100+30', {entities:{turnover_crore:100,investment_crore:30},originalQuestion:'100 crore turnover aur 30 crore investment'}, /Medium Enterprise/],
  ['500+125', {entities:{turnover_crore:500,investment_crore:125},originalQuestion:'500 crore turnover aur 125 crore investment'}, /Medium Enterprise/],
  ['501+125', {entities:{turnover_crore:501,investment_crore:125},originalQuestion:'501 crore turnover aur 125 crore investment'}, /Outside MSME limit/]
 ];
 for(const [n,nlu,re] of tests){const r=await handleMsmeClassification(nlu,'en');assert(r.mode==='msme_classification',n);assert(re.test(r.reply),`${n}: ${r.reply}`)}
 pass(`MSME classification boundary cases ${tests.length}/${tests.length}`);
 console.log('✅ Production candidate static + feature audit PASS');
})().catch(e=>{console.error('❌',e.message);process.exit(1)});
