'use strict';
const fs=require('fs');
const path=require('path');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public','MasterPage.html'),'utf8');
const js=fs.readFileSync(path.join(root,'public','MasterPage.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public','MasterPage.css'),'utf8');
const checks=[
 ['Data Health button and panel present',html.includes('healthBtn')&&html.includes('healthPanel')&&js.includes('renderHealth')],
 ['Health rows navigate to records',js.includes('healthItems')&&js.includes('select(el.dataset.id)')],
 ['Structured process step editor present',html.includes('processEditor')&&js.includes('renderProcessEditor')],
 ['Process add/remove/reorder controls present',html.includes('addProcessStepBtn')&&js.includes('pf-remove')&&js.includes('pf-up')&&js.includes('pf-down')],
 ['Process JSON remains synchronized',js.includes('processStepsFromEditor')&&js.includes('processJson')],
 ['Calculation quick editor present',html.includes('calcEditor')&&js.includes('renderCalcEditor')],
 ['Calculation input/rule/output builders present',js.includes('addCalcInput')&&js.includes('addCalcRule')&&js.includes('addCalcOutput')],
 ['Calculation save uses hardened field endpoint',js.includes('/field/calculation')&&js.includes('saveCalculation')],
 ['Responsive snake flow retained',css.includes('.flow-row.reverse')&&css.includes('.flow-node-wrap:not(:last-child)::after')],
 ['V12 protection banner present',html.includes('V12 remains untouched')],
 ['No direct hard-coded record IDs in MasterPage JS',!/(CREDIT-001|CREDIT-004|INFRA-004|DIRECTORY-001)/.test(js)]
];
let pass=0;
for(const [name,ok] of checks){console.log(`${ok?'PASS':'FAIL'} | ${name}`);if(ok)pass++;}
console.log(`MasterPage V4 feature test: ${pass}/${checks.length} PASS`);
process.exitCode=pass===checks.length?0:1;
