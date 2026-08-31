(() => {
  'use strict';
  const KEY = 'odop_masterpage_admin_key';
  const REQUIRED = [
    ['description','Description'],
    ['eligibility','Eligibility'],
    ['benefits','Benefits'],
    ['application_portal','Official Portal'],
    ['source_url','Source URL'],
    ['source_verification_note','Source Verification'],
    ['application_process','Application Process']
  ];
  const state = { key:'', items:[], selected:null };
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));
  const api = async (url, options={}) => {
    const headers = new Headers(options.headers || {}); headers.set('x-admin-key', state.key);
    const r = await fetch(url, {...options, headers});
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  };
  const toast = msg => { const el=$('toast'); el.textContent=msg; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'),2600); };
  function normalizeValue(raw){
    const text = String(raw ?? '').trim();
    if (text === '') return null;
    try { return JSON.parse(text); } catch (_) { return text; }
  }
  function listFromTextarea(id){ const text=String($(id)?.value||'').trim(); if(!text) return []; try { const parsed=JSON.parse(text); return Array.isArray(parsed)?parsed:text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); } catch(_) { return text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean); } }
  function completeness(record){
    const missing=[]; const verify=[]; let good=0;
    for(const [key,label] of REQUIRED){
      const v=record[key]; const empty=v==null || (typeof v==='string'&&!v.trim()) || (Array.isArray(v)&&v.length===0);
      if(empty){ missing.push({key,label}); } else good++;
    }
    if(record.last_updated == null || record.last_updated === '') verify.push('Last updated');
    if(record.source_verification_note == null || String(record.source_verification_note).trim()==='') verify.push('Source verification note');
    const total=REQUIRED.length; const readiness=Math.round(good*100/total);
    return {missing,verify,readiness,complete:missing.length===0};
  }
  function statusBadges(record){
    const c=completeness(record); const b=[];
    b.push(c.complete ? '<span class="badge ok">Complete core</span>' : `<span class="badge warn">${c.missing.length} missing</span>`);
    if(c.verify.length) b.push('<span class="badge info">Needs verification</span>');
    if(record.calculation) b.push('<span class="badge info">Calculation</span>');
    return b.join('');
  }
  function filteredItems(){
    const q=$('searchBox').value.trim().toLowerCase(); const tf=$('typeFilter').value; const sf=$('statusFilter').value;
    return state.items.filter(x=>{
      const matchQ=!q || `${x.id} ${x.name}`.toLowerCase().includes(q); const matchT=tf==='all'||x.record_type===tf;
      const c=completeness(x); const matchS=sf==='all'||(sf==='missing'&&!c.complete)||(sf==='verify'&&c.verify.length)||(sf==='complete'&&c.complete&&!c.verify.length); return matchQ&&matchT&&matchS;
    });
  }
  function renderList(){
    const arr=filteredItems(); $('recordCount').textContent=arr.length; const root=$('recordList');
    root.innerHTML=arr.map(x=>`<div class="record ${state.selected?.id===x.id?'active':''}" data-id="${esc(x.id)}"><div class="record-title">${esc(x.name||'Unnamed')}</div><div class="record-meta">${esc(x.id)} • ${esc(x.record_type||'Scheme')}</div><div class="record-badges">${statusBadges(x)}</div></div>`).join('') || '<div class="empty-state">No matching records.</div>';
    root.querySelectorAll('.record').forEach(el=>el.onclick=()=>select(el.dataset.id));
  }
  function renderStats(){
    const all=state.items; let complete=0,missing=0,verify=0; for(const r of all){const c=completeness(r); if(c.complete&&!c.verify.length)complete++; if(!c.complete)missing++; if(c.verify.length)verify++;}
    $('statRecords').textContent=all.length;$('statComplete').textContent=complete;$('statMissing').textContent=missing;$('statVerify').textContent=verify;
  }
  function renderMissing(record){
    const c=completeness(record); const root=$('missingGrid');
    root.innerHTML = c.missing.map(x=>`<div class="missing-item warn"><h4>⚠️ ${esc(x.label)}</h4><p>${esc(x.key)} is empty or not populated.</p></div>`).concat(REQUIRED.filter(([k])=>!c.missing.some(m=>m.key===k)).map(([k,label])=>`<div class="missing-item ok"><h4>✅ ${esc(label)}</h4><p>${esc(k)} is populated.</p></div>`), c.verify.map(x=>`<div class="missing-item warn"><h4>🔎 ${esc(x)}</h4><p>This field should be verified before publishing a release.</p></div>`)).join('');
    $('quickStatus').innerHTML = [
      `<span class="badge info">Readiness ${c.readiness}%</span>`,
      c.complete?'<span class="badge ok">Core data complete</span>':'<span class="badge warn">Data action required</span>',
      c.verify.length?'<span class="badge info">Verification action required</span>':'<span class="badge ok">Verification metadata present</span>'
    ].join('');
    $('readinessBadge').textContent=`Readiness ${c.readiness}%`;
  }

  function openDataTabAndFocus(field){
    document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));
    document.querySelectorAll('.tab-pane').forEach(x=>x.classList.remove('active'));
    const tab=document.querySelector('.tab[data-tab="data"]');
    const pane=$('tab-data');
    if(tab) tab.classList.add('active');
    if(pane) pane.classList.add('active');
    requestAnimationFrame(()=>{
      const target=$('fieldEditor').querySelector(`textarea[data-field="${CSS.escape(field)}"]`);
      if(!target){ toast(`Field ${field} is not editable here`); return; }
      target.closest('.field-card')?.classList.add('focus-target');
      target.scrollIntoView({behavior:'smooth',block:'center'});
      target.focus();
      setTimeout(()=>target.closest('.field-card')?.classList.remove('focus-target'),2200);
    });
  }
  function fieldValue(v){ return v==null?'':(typeof v==='object'?JSON.stringify(v,null,2):String(v)); }
  const EDITABLE_FIELDS = [
    ['name','Name',false],['name_hi','Hindi Name',false],['short_name','Short Name',false],
    ['description','Description',true],['description_hi','Description (Hindi)',true],
    ['eligibility','Eligibility',true],['eligibility_hi','Eligibility (Hindi)',true],
    ['benefits','Benefits',true],['benefits_hi','Benefits (Hindi)',true],
    ['application_portal','Official Portal',false],['official_portal','Official Portal (alt)',false],
    ['source_url','Source URL',false],['source_verification_note','Source Verification Note',true],
    ['verification_note','Verification Note',true],['last_updated','Last Updated',false],
    ['required_documents','Required Documents',true],['application_process','Application Process',true],
    ['application_process_hi','Application Process (Hindi)',true],['application_process_en','Application Process (English)',true],
    ['process_source','Process Source',false],['process_verification','Process Verification',false],
    ['process_verified_date','Process Verified Date',false],['helpline_number','Helpline',false],
    ['contact_info','Contact Information',true],['department','Department',false],['implementing_agency','Implementing Agency',false],
    ['category','Category',false],['category_hi','Category (Hindi)',false],['sector','Sector',false],['status','Status',false],
    ['keywords','Keywords',true],['related_questions','Related Questions',true],['calculation','Calculation',true]
  ];
  function renderFields(record){
    const existingExtras=Object.keys(record).filter(k=>!EDITABLE_FIELDS.some(x=>x[0]===k) && !['_raw','_isService'].includes(k));
    const catalog=[...EDITABLE_FIELDS.map(x=>x),...existingExtras.map(k=>[k,k.replace(/_/g,' '),true])];
    $('fieldEditor').innerHTML=catalog.map(([k,label,full])=>{
      const val=fieldValue(record[k]);
      const present=!isEmptyValue(record[k]);
      return `<div class="field-card ${full?'full':''}"><div class="field-head"><h4>${esc(label)}</h4><span class="field-state ${present?'present':'missing'}">${present?'Present':'Missing — can add'}</span></div><textarea data-field="${esc(k)}" spellcheck="false" placeholder="Enter ${esc(label)}…">${esc(val)}</textarea><div class="field-actions"><button class="btn primary save-field" data-field="${esc(k)}">Save field</button><button class="btn secondary reset-field" data-field="${esc(k)}">Reset</button></div></div>`;
    }).join('');
    $('fieldEditor').querySelectorAll('.save-field').forEach(b=>b.onclick=()=>saveField(b.dataset.field));
    $('fieldEditor').querySelectorAll('.reset-field').forEach(b=>b.onclick=()=>{ const ta=$('fieldEditor').querySelector(`textarea[data-field="${CSS.escape(b.dataset.field)}"]`); ta.value=fieldValue(state.selected[b.dataset.field]); });
  }
  async function saveField(field){
    const ta=$('fieldEditor').querySelector(`textarea[data-field="${CSS.escape(field)}"]`); if(!ta) return;
    const value=normalizeValue(ta.value);
    if(field==='last_updated' && value!=null && !/^\d{4}-\d{2}-\d{2}$/.test(String(value).trim())) { toast('Last Updated must be YYYY-MM-DD'); return; }
    try{
      const impact=await api('/api/admin/masterpage/change-impact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',id:state.selected.id,field,oldValue:state.selected[field],newValue:value})});
      showImpactReview(impact.impact, async()=>{
        const r=await api(`/api/admin/scheme/${encodeURIComponent(state.selected.id)}/field/${encodeURIComponent(field)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
        state.selected[field]=value; const i=state.items.findIndex(x=>x.id===state.selected.id); if(i>=0)state.items[i][field]=value;
        renderStats();renderList();renderMissing(state.selected);renderFields(state.selected);
        toast(`Saved ${field}${r.backup?' • backup created':''}`);
      });
    }catch(e){toast(`Change analysis failed: ${e.message}`)}
  }
  function showImpactReview(impact,onProceed){
    const p=$('impactPanel'); if(!p) return;
    const sev=String(impact.severity||'LOW').toLowerCase();
    p.innerHTML=`<div class="impact-head"><div><div class="eyebrow">CHANGE IMPACT REVIEW</div><h3>${esc(impact.title||'Review before saving')}</h3></div><span class="impact-severity ${sev}">${esc(String(impact.severity||'LOW'))}</span></div>
      <p class="impact-summary">${esc(impact.summary||'Review the likely effect before saving.')}</p>
      <div class="impact-grid"><div><strong>Likely impact</strong><ul>${(impact.impacts||[]).map(x=>`<li>${esc(x)}</li>`).join('')||'<li>Low direct impact detected.</li>'}</ul></div>
      <div><strong>Recommended tests</strong><ul>${(impact.recommendedTests||[]).map(x=>`<li><code>${esc(x)}</code></li>`).join('')||'<li>Targeted smoke test recommended.</li>'}</ul></div></div>
      ${(impact.dependents||[]).length?`<div class="impact-dependents"><strong>Related references found</strong><div>${impact.dependents.map(x=>`<span class="badge info">${esc(x)}</span>`).join(' ')}</div></div>`:''}
      <div class="impact-actions"><button id="impactCancelBtn" class="btn secondary" type="button">Cancel</button><button id="impactProceedBtn" class="btn primary" type="button">Proceed & Save</button><button id="impactUndoBtn" class="btn secondary" type="button">Undo Latest Change</button></div>`;
    p.classList.remove('hidden'); p.scrollIntoView({behavior:'smooth',block:'center'});
    $('impactCancelBtn').onclick=()=>p.classList.add('hidden'); $('impactProceedBtn').onclick=async()=>{p.classList.add('hidden'); await onProceed();}; $('impactUndoBtn').onclick=undoLatestChange;
  }
  async function reviewDelete(){
    if(!state.selected) return;
    try{
      const r=await api('/api/admin/masterpage/change-impact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'delete',id:state.selected.id})});
      showImpactReview(r.impact, async()=>{
        if(!confirm(`Delete ${state.selected.name||state.selected.id}? A backup will be created first.`)) return;
        const d=await api(`/api/admin/masterpage/delete-record/${encodeURIComponent(state.selected.id)}`,{method:'DELETE'});
        toast(`Deleted ${d.id}. Backup created.`); state.selected=null; $('detailState').classList.add('hidden');$('emptyState').classList.remove('hidden'); await refresh();
      });
      $('impactPanel').querySelector('#impactProceedBtn').textContent='Continue to Delete';
    }catch(e){toast(`Delete review failed: ${e.message}`)}
  }
  async function undoLatestChange(){ try{ const r=await api('/api/admin/masterpage/undo-latest',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({})}); toast(r.message||'Latest change undone'); await refresh(); if(r.id) await select(r.id); }catch(e){toast(`Undo failed: ${e.message}`)} }
  function recordImpactOverview(){ if(!state.selected) return; api('/api/admin/masterpage/change-impact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',id:state.selected.id,field:'__record__',oldValue:state.selected,newValue:state.selected})}).then(r=>showImpactReview(r.impact,()=>toast('Use a field Save button to apply a reviewed change.'))).catch(e=>toast(`Impact review failed: ${e.message}`)); }
  function processArray(record){ let p=record.application_process; if(!Array.isArray(p)){ if(typeof p==='string'&&p.trim()) p=p.split(/\n+/).filter(Boolean); else p=[]; } return p; }
  function processIcon(title=''){
    const t=String(title).toLowerCase();
    if(/portal|website|visit|जाएं|पोर्टल/.test(t)) return '🌐';
    if(/register|registration|पंजी|रजिस्टर/.test(t)) return '📝';
    if(/login|log in|लॉग/.test(t)) return '🔐';
    if(/document|dpr|project report|दस्तावेज|रिपोर्ट/.test(t)) return '📄';
    if(/apply|application|submit|आवेदन|जमा/.test(t)) return '📤';
    if(/verify|verification|review|सत्यापन|समीक्षा/.test(t)) return '🔎';
    if(/bank|sanction|loan|बैंक|ऋण|स्वीकृति/.test(t)) return '🏦';
    if(/training|skill|प्रशिक्षण|कौशल/.test(t)) return '🎓';
    if(/disburse|payment|भुगतान|वितरण/.test(t)) return '💰';
    if(/setup|establish|unit|स्थापना|इकाई/.test(t)) return '🏭';
    return '⚙️';
  }
  function processStepData(s,i){
    const title=typeof s==='string'?s:(s?.title_hi||s?.title||`Step ${i+1}`);
    const desc=typeof s==='string'?'':(s?.description_hi||s?.description||'');
    return {title,desc,icon:typeof s==='object'&&s?.icon?s.icon:processIcon(title)};
  }
  const CORE_REQUIRED = [
    ['name','Name'],
    ['description','Description'],
    ['eligibility','Eligibility'],
    ['benefits','Benefits'],
    ['application_portal','Official Portal'],
    ['source_url','Source URL'],
    ['application_process','Application Process']
  ];
  const VERIFICATION_FIELDS = [
    ['last_updated','Last updated'],
    ['source_verification_note','Source verification note']
  ];
  const OPTIONAL_FIELDS = [
    ['helpline_number','Helpline'],
    ['contact_info','Contact information'],
    ['department','Department']
  ];
  function isEmptyValue(v){
    return v == null || (typeof v === 'string' && !v.trim()) || (Array.isArray(v) && v.length === 0);
  }
  function healthClassify(record){
    const required = CORE_REQUIRED.filter(([key]) => isEmptyValue(record[key]));
    const verification = VERIFICATION_FIELDS.filter(([key]) => isEmptyValue(record[key]));
    const optional = OPTIONAL_FIELDS.filter(([key]) => isEmptyValue(record[key]));
    const calculation = record.calculation ? (typeof record.calculation === 'object' ? 'present' : 'review') : 'na';
    return { required, verification, optional, calculation };
  }
  function renderHealth(){
    const all=state.items; const rows=[]; let complete=0, critical=0, verification=0, applicableMissing=0;
    all.forEach(r=>{
      const h=healthClassify(r);
      if(h.required.length===0 && h.verification.length===0) complete++;
      critical += h.required.length ? 1 : 0;
      verification += h.verification.length ? 1 : 0;
      h.required.forEach(([key,label])=>rows.push({id:r.id,name:r.name||r.id,type:r.record_type||'Record',kind:'Required missing',field:label,key,cls:'critical'}));
      h.verification.forEach(([key,label])=>rows.push({id:r.id,name:r.name||r.id,type:r.record_type||'Record',kind:'Verification pending',field:label,key,cls:'verify'}));
      h.optional.forEach(([key,label])=>{ if(recordHasMeaningfulOptional(r,key)) applicableMissing++; });
      if(h.calculation==='review') rows.push({id:r.id,name:r.name||r.id,type:r.record_type||'Record',kind:'Review',field:'Calculation metadata',key:'calculation',cls:'review'});
    });
    const needsData = all.filter(r=>healthClassify(r).required.length>0).length;
    $('healthSummary').innerHTML=[
      `<div class="health-stat"><span>Total</span><strong>${all.length}</strong></div>`,
      `<div class="health-stat ok"><span>Core complete</span><strong>${complete}</strong></div>`,
      `<div class="health-stat warn"><span>Required missing</span><strong>${needsData}</strong></div>`,
      `<div class="health-stat info"><span>Verification pending</span><strong>${verification}</strong></div>`
    ].join('');
    $('healthItems').innerHTML=rows.length?rows.map(x=>`<button class="health-row" data-id="${esc(x.id)}" data-field="${esc(x.key)}"><span class="health-row-kind ${esc(x.cls)}">${x.cls==='critical'?'🔴':x.cls==='verify'?'🔵':'🟠'} ${esc(x.kind)}</span><span class="health-row-main"><strong>${esc(x.name)}</strong><small>${esc(x.id)} • ${esc(x.type)}</small></span><span class="health-row-field">${esc(x.field)}</span></button>`).join(''):`<div class="empty-state compact">✅ No required or verification items are pending.</div>`;
    $('healthItems').querySelectorAll('.health-row').forEach(el=>el.onclick=async()=>{ const field=el.dataset.field; $('healthPanel').classList.add('hidden'); await select(el.dataset.id); openDataTabAndFocus(field); });
  }
  function recordHasMeaningfulOptional(record,key){
    return Object.prototype.hasOwnProperty.call(record,key) && isEmptyValue(record[key]) && key==='contact_info' && Boolean(record.contact_info_required);
  }
  function toggleHealth(){ const panel=$('healthPanel'); panel.classList.toggle('hidden'); if(!panel.classList.contains('hidden')) renderHealth(); }
  function processStepObject(step,index){ if(typeof step==='string') return {title:step,description:'',icon:processIcon(step)}; return {title:String(step?.title||step?.title_hi||`Step ${index+1}`),description:String(step?.description||step?.description_hi||''),icon:String(step?.icon||processIcon(step?.title||step?.title_hi||''))}; }
  function processStepsFromEditor(){ return [...document.querySelectorAll('#processEditor .process-editor-row')].map(row=>({title:row.querySelector('[data-pf="title"]').value.trim(),description:row.querySelector('[data-pf="description"]').value.trim(),icon:row.querySelector('[data-pf="icon"]').value.trim()||'⚙️'})).filter(x=>x.title); }
  function renderProcessEditor(steps){
    const root=$('processEditor');
    root.innerHTML=steps.map((raw,index)=>{const step=processStepObject(raw,index); return `<div class="process-editor-row" data-index="${index}"><div class="process-editor-grip">STEP ${String(index+1).padStart(2,'0')}</div><div class="process-editor-fields"><label>Title<input data-pf="title" value="${esc(step.title)}"></label><label>Icon<input data-pf="icon" value="${esc(step.icon)}" maxlength="8"></label><label class="full">Description<textarea data-pf="description">${esc(step.description)}</textarea></label></div><div class="process-editor-actions"><button class="btn secondary pf-up" ${index===0?'disabled':''}>↑</button><button class="btn secondary pf-down" ${index===steps.length-1?'disabled':''}>↓</button><button class="btn danger pf-remove">Remove</button></div></div>`;}).join('')||'<div class="empty-state compact">No steps yet. Click “+ Add Step”.</div>';
    root.querySelectorAll('.pf-remove').forEach(btn=>btn.onclick=()=>{const rows=processStepsFromEditor(); const i=[...root.querySelectorAll('.process-editor-row')].indexOf(btn.closest('.process-editor-row')); rows.splice(i,1); renderProcessEditor(rows); renderProcessFromEditor();});
    root.querySelectorAll('.pf-up').forEach(btn=>btn.onclick=()=>{const rows=processStepsFromEditor(); const i=[...root.querySelectorAll('.process-editor-row')].indexOf(btn.closest('.process-editor-row')); if(i>0)[rows[i-1],rows[i]]=[rows[i],rows[i-1]]; renderProcessEditor(rows); renderProcessFromEditor();});
    root.querySelectorAll('.pf-down').forEach(btn=>btn.onclick=()=>{const rows=processStepsFromEditor(); const i=[...root.querySelectorAll('.process-editor-row')].indexOf(btn.closest('.process-editor-row')); if(i>=0&&i<rows.length-1)[rows[i+1],rows[i]]=[rows[i],rows[i+1]]; renderProcessEditor(rows); renderProcessFromEditor();});
    root.querySelectorAll('input,textarea').forEach(el=>el.addEventListener('input',renderProcessFromEditor)); $('processStepCount').textContent=`${steps.length} step${steps.length===1?'':'s'}`;
  }
  function renderProcessFromEditor(){ const steps=processStepsFromEditor(); $('processJson').value=JSON.stringify(steps,null,2); renderProcess({...state.selected,application_process:steps}, false); $('processStepCount').textContent=`${steps.length} step${steps.length===1?'':'s'}`; }
  function addProcessStep(){ const steps=processStepsFromEditor(); steps.push({title:'New process step',description:'',icon:'⚙️'}); renderProcessEditor(steps); renderProcessFromEditor(); const last=$('processEditor').querySelector('.process-editor-row:last-child [data-pf="title"]'); if(last){last.focus();last.select();} }
  function calcObject(record){ return record&&record.calculation&&typeof record.calculation==='object'&&!Array.isArray(record.calculation)?clone(record.calculation):{type:'conditional',inputs:[],rules:[],outputs:[],templates:{}}; }
  function renderCalcEditor(record){
    const c=calcObject(record); const root=$('calcEditor'); $('calcAssistStatus').textContent=record.calculation?'Loaded':'No calculation';
    const inputRows=(c.inputs||[]).map((x,i)=>`<div class="calc-row" data-kind="input" data-i="${i}"><input data-cf="name" placeholder="name" value="${esc(x.name||'')}"><input data-cf="type" placeholder="type" value="${esc(x.type||'string')}"><input data-cf="unit" placeholder="unit" value="${esc(x.unit||'')}"><input data-cf="label_hi" placeholder="Hindi label" value="${esc(x.label_hi||'')}"><input data-cf="label_en" placeholder="English label" value="${esc(x.label_en||'')}"><button class="btn danger calc-remove">Remove</button></div>`).join('');
    const ruleRows=(c.rules||[]).map((x,i)=>`<div class="calc-rule-row" data-kind="rule" data-i="${i}"><input data-cf="condition" placeholder="condition" value="${esc(x.condition||'')}"><textarea data-cf="variables" placeholder='{"rate":10}'>${esc(JSON.stringify(x.variables||{},null,2))}</textarea><button class="btn danger calc-remove">Remove</button></div>`).join('');
    const outRows=(c.outputs||[]).map((x,i)=>`<div class="calc-row output" data-kind="output" data-i="${i}"><input data-cf="name" placeholder="name" value="${esc(x.name||'')}"><input class="wide-input" data-cf="formula" placeholder="formula" value="${esc(x.formula||'')}"><input data-cf="label_hi" placeholder="Hindi label" value="${esc(x.label_hi||'')}"><button class="btn danger calc-remove">Remove</button></div>`).join('');
    root.innerHTML=`<div class="calc-meta"><label>Calculation type<input id="calcType" value="${esc(c.type||'')}"></label><label>Calculation name (Hindi)<input id="calcNameHi" value="${esc(c.calculation_name_hi||'')}"></label></div><div class="calc-section"><div class="calc-section-head"><strong>Inputs</strong><button id="addCalcInput" class="btn secondary">+ Input</button></div><div class="calc-table">${inputRows||'<div class="muted">No inputs</div>'}</div></div><div class="calc-section"><div class="calc-section-head"><strong>Rules</strong><button id="addCalcRule" class="btn secondary">+ Rule</button></div><div class="calc-table">${ruleRows||'<div class="muted">No rules</div>'}</div></div><div class="calc-section"><div class="calc-section-head"><strong>Outputs</strong><button id="addCalcOutput" class="btn secondary">+ Output</button></div><div class="calc-table">${outRows||'<div class="muted">No outputs</div>'}</div></div>`;
    $('addCalcInput').onclick=()=>{c.inputs.push({name:'new_input',type:'string',label_hi:'',label_en:''}); renderCalcEditor({calculation:c});}; $('addCalcRule').onclick=()=>{c.rules.push({condition:'',variables:{}}); renderCalcEditor({calculation:c});}; $('addCalcOutput').onclick=()=>{c.outputs.push({name:'new_output',formula:'',label_hi:''}); renderCalcEditor({calculation:c});};
    root.querySelectorAll('.calc-remove').forEach(btn=>btn.onclick=()=>{const row=btn.closest('[data-kind]'); const kind=row.dataset.kind; const i=Number(row.dataset.i); c[kind==='rule'?'rules':kind==='input'?'inputs':'outputs'].splice(i,1); renderCalcEditor({calculation:c});});
  }
  function collectCalcEditor(){ const c=calcObject(state.selected); c.type=$('calcType')?.value.trim()||c.type||'conditional'; if($('calcNameHi'))c.calculation_name_hi=$('calcNameHi').value.trim(); const inputs=[...document.querySelectorAll('#calcEditor .calc-row[data-kind="input"]')].map(r=>({name:r.querySelector('[data-cf="name"]').value.trim(),type:r.querySelector('[data-cf="type"]').value.trim()||'string',...(r.querySelector('[data-cf="unit"]').value.trim()?{unit:r.querySelector('[data-cf="unit"]').value.trim()}:{}),label_hi:r.querySelector('[data-cf="label_hi"]').value.trim(),...(r.querySelector('[data-cf="label_en"]').value.trim()?{label_en:r.querySelector('[data-cf="label_en"]').value.trim()}: {})})).filter(x=>x.name); const rules=[...document.querySelectorAll('#calcEditor .calc-rule-row')].map(r=>{let variables={}; try{variables=JSON.parse(r.querySelector('[data-cf="variables"]').value||'{}')}catch(e){throw new Error(`Invalid rule variables JSON in row ${[...document.querySelectorAll('#calcEditor .calc-rule-row')].indexOf(r)+1}`)} return {condition:r.querySelector('[data-cf="condition"]').value.trim(),variables};}).filter(x=>x.condition); const outputs=[...document.querySelectorAll('#calcEditor .calc-row[data-kind="output"]')].map(r=>({name:r.querySelector('[data-cf="name"]').value.trim(),formula:r.querySelector('[data-cf="formula"]').value.trim(),label_hi:r.querySelector('[data-cf="label_hi"]').value.trim()})).filter(x=>x.name); return {...c,inputs,rules,outputs}; }
  async function saveCalculation(){
    try{
      const value=collectCalcEditor();
      const impact=await api('/api/admin/masterpage/change-impact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',id:state.selected.id,field:'calculation',oldValue:state.selected.calculation,newValue:value})});
      showImpactReview(impact.impact, async()=>{
        await api(`/api/admin/scheme/${encodeURIComponent(state.selected.id)}/field/calculation`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
        state.selected.calculation=value; const i=state.items.findIndex(x=>x.id===state.selected.id); if(i>=0)state.items[i].calculation=value;
        renderStats();renderList();renderMissing(state.selected);renderFields(state.selected);renderCalcEditor(state.selected);toast('Calculation saved');
      });
    }catch(e){toast(`Calculation change review failed: ${e.message}`);}
  }
  function renderProcess(record, syncEditor=true){
    const steps=processArray(record); $('processJson').value=JSON.stringify(steps,null,2); $('processSource').textContent=record.process_template_id?`Template: ${record.process_template_id}`:'Direct application_process';
    if(syncEditor) renderProcessEditor(steps);
    const root=$('processFlow');
    if(!steps.length){root.innerHTML='<div class="empty-state">No process steps found. Add steps below.</div>';return;}
    const visible=steps.slice(0,9).map(processStepData); const rows=[]; for(let i=0;i<visible.length;i+=3) rows.push(visible.slice(i,i+3));
    const htmlRows=rows.map((row,ridx)=>{ const reverse=ridx%2===1; const positioned=reverse?[...row].reverse():row; const startIndex=ridx*3; return `<div class="flow-row ${reverse?'reverse':''}">${positioned.map((item,pos)=>{const originalIndex=reverse?startIndex+row.length-1-pos:startIndex+pos; return `<div class="flow-node-wrap" data-index="${originalIndex}"><div class="step-card" aria-label="Step ${String(originalIndex+1).padStart(2,'0')}"><div class="step-icon">${esc(item.icon)}</div><div class="step-num">STEP ${String(originalIndex+1).padStart(2,'0')}</div><div class="step-title">${esc(item.title)}</div>${item.desc?`<div class="step-desc">${esc(item.desc)}</div>`:''}</div></div>`;}).join('')}</div>`; }).join('');
    root.innerHTML=`<div class="flow-diagram" data-rows="${rows.length}"><div class="flow-row-wrap">${htmlRows}</div><div class="flow-note">${visible.length<steps.length?`Showing first 9 of ${steps.length} steps in the visual preview.`:'Full process preview'}</div></div>`; root.setAttribute('aria-label',`Process flow preview with ${visible.length} steps`);
  }
  async function saveProcess(){
    let value; try{value=JSON.parse($('processJson').value)}catch(e){toast('Process JSON is invalid');return} if(!Array.isArray(value)){toast('Process steps must be an array');return}
    try{
      const impact=await api('/api/admin/masterpage/change-impact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'update',id:state.selected.id,field:'application_process',oldValue:state.selected.application_process,newValue:value})});
      showImpactReview(impact.impact, async()=>{
        await api(`/api/admin/scheme/${encodeURIComponent(state.selected.id)}/field/application_process`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
        state.selected.application_process=value; const i=state.items.findIndex(x=>x.id===state.selected.id); if(i>=0)state.items[i].application_process=value;
        renderStats();renderList();renderMissing(state.selected);renderProcess(state.selected);toast('Process steps saved');
      });
    }catch(e){toast(`Process change review failed: ${e.message}`)}
  }
  async function select(id){
    try{const r=await api(`/api/admin/schemes/${encodeURIComponent(id)}`); state.selected=r.scheme; $('emptyState').classList.add('hidden');$('detailState').classList.remove('hidden');$('detailType').textContent=state.selected.record_type||'Record';$('detailName').textContent=state.selected.name||id;$('detailId').textContent=id;renderMissing(state.selected);renderFields(state.selected);renderCalcEditor(state.selected);renderProcess(state.selected);renderList();}catch(e){toast(`Load failed: ${e.message}`)}
  }
  async function refresh(){try{const r=await api('/api/admin/schemes/list'); state.items=(r.schemes||[]).map(x=>x._raw||x); renderStats();renderList();$('lastRefresh').textContent=`Updated ${new Date().toLocaleTimeString()}`; if(state.selected) await select(state.selected.id);}catch(e){toast(`Refresh failed: ${e.message}`)}}
  function openApp(){ $('loginCard').classList.add('hidden');$('mainApp').classList.remove('hidden');refresh(); }

  function parseDraftValue(text, fallback){ const s=String(text??'').trim(); if(!s) return fallback; try{return JSON.parse(s)}catch(_){return s;} }
  function newRecordDraft(){
    return { record_type:$('newType').value, id:$('newId').value.trim(), name:$('newName').value.trim(), name_hi:$('newNameHi').value.trim(), description:$('newDescription').value.trim(), description_hi:$('newDescriptionHi').value.trim(), eligibility:parseDraftValue($('newEligibility').value,[]), benefits:parseDraftValue($('newBenefits').value,[]), application_portal:$('newPortal').value.trim(), source_url:$('newSource').value.trim(), source_verification_note:$('newSourceNote').value.trim(), last_updated:$('newUpdated').value.trim(), application_process:parseDraftValue($('newProcess').value,[]), required_documents:parseDraftValue($('newDocuments').value,[]), ...(String($('newCalculation').value||'').trim()?{calculation:parseDraftValue($('newCalculation').value,{})}: {}) };
  }
  function populateNewRecord(record){
    $('newType').value=record.record_type||'Scheme'; $('newId').value=record.id||''; $('newName').value=record.name||''; $('newNameHi').value=record.name_hi||''; $('newDescription').value=record.description||''; $('newDescriptionHi').value=record.description_hi||''; $('newEligibility').value=fieldValue(record.eligibility||[]); $('newBenefits').value=fieldValue(record.benefits||[]); $('newPortal').value=record.application_portal||record.official_portal||''; $('newSource').value=record.source_url||''; $('newSourceNote').value=record.source_verification_note||''; $('newUpdated').value=record.last_updated||''; $('newProcess').value=fieldValue(record.application_process||[]); $('newDocuments').value=fieldValue(record.required_documents||[]); $('newCalculation').value=record.calculation?fieldValue(record.calculation):'';
  }
  function openNewRecord(){ $('newRecordModal').classList.remove('hidden'); $('newValidation').innerHTML=''; const saved=sessionStorage.getItem('odop_masterpage_new_record_draft'); if(saved){try{populateNewRecord(JSON.parse(saved))}catch(_){}} }
  function closeNewRecord(){ $('newRecordModal').classList.add('hidden'); }
  function showValidation(v){ $('newValidation').innerHTML=`${(v.errors||[]).map(x=>`<div class="validation-error">❌ ${esc(x)}</div>`).join('')}${(v.warnings||[]).map(x=>`<div class="validation-warn">⚠️ ${esc(x)}</div>`).join('')}<div class="validation-ready">Readiness: ${esc(v.readiness)}%</div>` || '<div class="validation-ready">✅ Validation passed</div>'; }
  async function validateNewRecord(publish=false){
    const record=newRecordDraft(); sessionStorage.setItem('odop_masterpage_new_record_draft',JSON.stringify(record));
    try{ const r=await api('/api/admin/masterpage/validate-record',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({record})}); const v=r.validation; showValidation(v); if(!v.valid||!publish) { if(!v.valid) toast('Validation failed — fix the highlighted fields'); return false; }
      const p=await api('/api/admin/masterpage/publish-record',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({record})}); state.items.push(p.record); sessionStorage.removeItem('odop_masterpage_new_record_draft'); closeNewRecord(); renderStats(); renderList(); toast(`Published ${p.record.id}`); return true;
    }catch(e){toast(`Admin action failed: ${e.message}`); return false;}
  }

  function openTestCenter(){ const panel=$('testCenterPanel'); if(!panel){toast('Test Center panel not found');return;} panel.classList.remove('hidden'); $('testCenterBtn').setAttribute('aria-expanded','true'); requestAnimationFrame(()=>panel.scrollIntoView({behavior:'smooth',block:'center'})); }
  function closeTestCenter(){ $('testCenterPanel').classList.add('hidden'); $('testCenterBtn').setAttribute('aria-expanded','false'); }
  async function copyTestCommand(cmd){ $('testCommandBox').value=cmd; try{await navigator.clipboard.writeText(cmd); $('testCenterNote').textContent='Copied to clipboard.'; }catch(_){ $('testCenterNote').textContent='Command shown below — copy it manually.'; } }
  $('testCenterBtn').onclick=openTestCenter; $('closeTestCenter').onclick=closeTestCenter;
  document.querySelectorAll('[data-test-cmd]').forEach(b=>b.onclick=()=>copyTestCommand(b.dataset.testCmd));

  $('recordImpactBtn').onclick=recordImpactOverview;
  $('deleteRecordBtn').onclick=reviewDelete;
  $('loginBtn').onclick=()=>{ const key=$('adminKey').value.trim(); if(!key){$('loginMsg').textContent='Admin key required.';return;} state.key=key;sessionStorage.setItem(KEY,key);openApp(); };
  $('newRecordBtn').onclick=openNewRecord;$('closeNewRecord').onclick=closeNewRecord;$('saveDraftBtn').onclick=()=>{sessionStorage.setItem('odop_masterpage_new_record_draft',JSON.stringify(newRecordDraft()));toast('Draft saved in this browser');};$('validateNewBtn').onclick=()=>validateNewRecord(false);$('publishNewBtn').onclick=()=>validateNewRecord(true);
  $('refreshBtn').onclick=refresh;$('healthBtn').onclick=toggleHealth;$('closeHealthBtn').onclick=()=>$('healthPanel').classList.add('hidden');$('logoutBtn').onclick=()=>{state.key='';sessionStorage.removeItem(KEY);$('mainApp').classList.add('hidden');$('loginCard').classList.remove('hidden');$('adminKey').value='';};
  $('searchBox').oninput=renderList;$('typeFilter').onchange=renderList;$('statusFilter').onchange=renderList;$('saveProcessBtn').onclick=saveProcess;$('processSourceBtn').onclick=()=>state.selected&&renderProcess(state.selected);$('addProcessStepBtn').onclick=addProcessStep;$('syncProcessJsonBtn').onclick=()=>state.selected&&renderProcessFromEditor();$('buildCalculationBtn').onclick=()=>{try{$('fieldEditor').querySelector('textarea[data-field=calculation]').value=JSON.stringify(collectCalcEditor(),null,2);toast('Calculation JSON updated in advanced field editor')}catch(e){toast(e.message)}};$('saveCalculationBtn').onclick=saveCalculation;
  document.querySelectorAll('.tab').forEach(t=>t.onclick=()=>{document.querySelectorAll('.tab').forEach(x=>x.classList.remove('active'));document.querySelectorAll('.tab-pane').forEach(x=>x.classList.remove('active'));t.classList.add('active');$('tab-'+t.dataset.tab).classList.add('active');});
  const existing=sessionStorage.getItem(KEY); if(existing){state.key=existing;$('adminKey').value=existing;openApp();}
})();
