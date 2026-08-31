(function(){
  'use strict';
  if(window.__ODOP_EASY_EDITOR__) return;
  window.__ODOP_EASY_EDITOR__=true;
  const state={items:[],filtered:[],current:null,model:null,dirty:new Map(),timers:new Map(),generation:0,processTemplates:{}};
  const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
  const labelize=p=>String(p||'').split('.').pop().replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
  const api=(u,o={})=>window.ODOPAdmin?.fetch?window.ODOPAdmin.fetch(u,o):fetch(u,o);
  const clone=v=>v===undefined?undefined:JSON.parse(JSON.stringify(v));
  const sameValue=(a,b)=>{try{return JSON.stringify(a)===JSON.stringify(b)}catch(_){return a===b}};
  function scalar(v){return v===null||typeof v!=='object'}
  function typeLabel(v){if(Array.isArray(v))return 'list'; if(v===null)return 'empty'; if(typeof v==='boolean')return 'yes / no'; if(typeof v==='number')return 'number'; return 'text'}
  function humanValue(v){if(v===null||v===undefined)return ''; if(typeof v==='boolean')return v?'Yes':'No'; if(typeof v==='number')return String(v); return String(v)}
  function setAt(root,path,value){const seg=path.split('.');let cur=root;for(let i=0;i<seg.length-1;i++){const k=seg[i]; if(cur[k]===undefined||cur[k]===null)cur[k]=/^\d+$/.test(seg[i+1])?[]:{}; cur=cur[k]}cur[seg[seg.length-1]]=value}
  function getAt(root,path){return path.split('.').reduce((a,k)=>a==null?undefined:a[k],root)}
  function safePath(p){return p.split('.').every(x=>x && !['__proto__','prototype','constructor'].includes(x))}
  function arrayAncestorPath(path){
    const parts=String(path||'').split('.');
    let cur=state.model;
    for(let i=0;i<parts.length;i++){
      if(Array.isArray(cur)) return parts.slice(0,i).join('.');
      if(cur==null||typeof cur!=='object') return '';
      cur=cur[parts[i]];
    }
    return Array.isArray(cur)?String(path):'';
  }
  function persistedTarget(path){
    const arrayPath=arrayAncestorPath(path);
    return arrayPath?{path:arrayPath,value:clone(getAt(state.model,arrayPath))}:{path,value:clone(getAt(state.model,path))};
  }
  function clearPendingSaves(){
    state.timers.forEach(timer=>clearTimeout(timer));
    state.timers.clear();
    state.dirty.clear();
  }
  async function savePath(path,value,recordId=state.current?.id,generation=state.generation){
    if(!recordId||!safePath(path)||['id','scheme_id'].includes(path))return;
    const key=`${recordId}:${path}`;
    const pendingTimer=state.timers.get(key); if(pendingTimer) { clearTimeout(pendingTimer); state.timers.delete(key); }
    setStatus('Saving…','saving');
    try{
      const r=await api(`/api/admin/scheme/${encodeURIComponent(recordId)}/field/${encodeURIComponent(path)}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({value})});
      const d=await r.json(); if(!r.ok||!d.success)throw new Error(d.error||'Save failed');
      if(generation===state.generation && state.current?.id===recordId){
        const pending=state.dirty.get(key);
        if(pending && sameValue(pending.value,value)) state.dirty.delete(key);
        else state.dirty.delete(key);
        setStatus('Saved ✓','saved');
        window.dispatchEvent(new CustomEvent('odop-data-updated',{detail:{id:recordId,path,value}}));
      }
    }catch(e){
      if(generation===state.generation && state.current?.id===recordId){
        state.dirty.set(key,{path,value,recordId});
        setStatus(`Save failed: ${e.message}`,'error');
      }
    }
  }
  function debounce(path,value,delay=650){
    const recordId=state.current?.id; const generation=state.generation;
    if(!recordId||!safePath(path)||['id','scheme_id'].includes(path))return;
    const key=`${recordId}:${path}`;
    const old=state.timers.get(key); if(old)clearTimeout(old);
    const nextValue=clone(value);
    state.dirty.set(key,{path,value:nextValue,recordId,generation});
    const timer=setTimeout(()=>{
      state.timers.delete(key);
      savePath(path,nextValue,recordId,generation);
    },delay);
    state.timers.set(key,timer);
  }
  async function loadProcessTemplates(){
    try{
      const r=await fetch('/processTemplates.json',{cache:'no-store'}); if(!r.ok)throw new Error('Unable to load process templates');
      const d=await r.json(); state.processTemplates=d?.templates||{}; if(state.model)renderEditor();
    }catch(e){console.warn('Easy Editor template registry unavailable:',e.message)}
  }
  function blankLike(v){
    if(Array.isArray(v))return [];
    if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,blankLike(x)]));
    if(typeof v==='boolean')return false;
    if(typeof v==='number')return 0;
    return '';
  }
  function newArrayItem(arr){return arr.length?blankLike(arr[0]):''}

  function editorFor(path,value,full=true){
    const wrap=document.createElement('div'); wrap.className='odop-ee-field'+(full?' full':'');
    const lab=document.createElement('div');lab.className='odop-ee-label';lab.innerHTML=`<b>${esc(labelize(path))}</b><span>${esc(typeLabel(value))}</span>`;wrap.appendChild(lab);
    if(path==='process_template_id'){
      const input=document.createElement('select'); input.className='odop-ee-input';
      const entries=Object.keys(state.processTemplates).sort();
      input.innerHTML='<option value="">Auto / exact process data</option>'+entries.map(id=>`<option value="${esc(id)}">${esc(labelize(id))}</option>`).join('');
      input.value=String(value??'');
      input.addEventListener('change',()=>{const v=input.value||null;setAt(state.model,path,v);debounce(path,v,0)});
      wrap.appendChild(input);return wrap;
    }
    if(scalar(value)){
      let input;
      if(path==='id'||path==='scheme_id'){
        input=document.createElement('input'); input.className='odop-ee-input'; input.value=humanValue(value); input.readOnly=true; input.title='Record IDs are protected because they are identity keys.';
      } else if(typeof value==='boolean'){input=document.createElement('select');input.className='odop-ee-input';input.innerHTML='<option value="true">Yes</option><option value="false">No</option>';input.value=String(value)}
      else if(String(value??'').length>90||String(path).includes('description')||String(path).includes('process')||String(path).includes('benefit')||String(path).includes('eligib')){input=document.createElement('textarea');input.className='odop-ee-textarea';input.value=humanValue(value)}
      else {input=document.createElement('input');input.className='odop-ee-input';input.value=humanValue(value); if(typeof value==='number')input.type='number'}
      const handler=()=>{if(path==='id'||path==='scheme_id')return;let v=input.value;if(typeof value==='number')v=v===''?null:Number(v);if(typeof value==='boolean')v=input.value==='true';setAt(state.model,path,v);const target=persistedTarget(path);debounce(target.path,target.value)};
      input.addEventListener('input',handler); input.addEventListener('change',handler); input.addEventListener('blur',()=>{if(path==='id'||path==='scheme_id')return;const target=persistedTarget(path);savePath(target.path,target.value)});
      wrap.appendChild(input);return wrap;
    }
    if(Array.isArray(value)){
      const box=document.createElement('div');box.className='odop-ee-array';
      value.forEach((item,i)=>{
        if(scalar(item)){
          const row=document.createElement('div');row.className='odop-ee-array-row';
          const input=document.createElement('input');input.className='odop-ee-input';input.value=humanValue(item);
          const del=document.createElement('button');del.textContent='Remove';del.onclick=()=>{value.splice(i,1);setAt(state.model,path,value);debounce(path,clone(value),0);renderEditor()};
          input.oninput=()=>{setAt(state.model,`${path}.${i}`,input.value);const target=persistedTarget(`${path}.${i}`);debounce(target.path,target.value)};
          row.append(input,del);box.appendChild(row);
        }else{
          const details=document.createElement('details');details.open=i===0;details.className='odop-ee-section';
          const sum=document.createElement('summary');sum.textContent=`Item ${i+1}`;details.appendChild(sum);
          const grid=document.createElement('div');grid.className='odop-ee-grid';
          Object.entries(item).forEach(([k,v])=>grid.appendChild(editorFor(`${path}.${i}.${k}`,v,false)));
          const del=document.createElement('button');del.className='odop-ee-refresh';del.textContent='Remove item';del.onclick=()=>{value.splice(i,1);setAt(state.model,path,value);debounce(path,clone(value),0);renderEditor()};grid.appendChild(del);details.appendChild(grid);box.appendChild(details);
        }
      });
      const add=document.createElement('button');add.className='odop-ee-add';add.textContent='+ Add item';add.onclick=()=>{value.push(newArrayItem(value));setAt(state.model,path,value);debounce(path,clone(value),0);renderEditor()};box.appendChild(add);wrap.appendChild(box);return wrap;
    }
    const details=document.createElement('details');details.open=full;details.className='odop-ee-section';
    const sum=document.createElement('summary');sum.textContent=labelize(path);details.appendChild(sum);
    const grid=document.createElement('div');grid.className='odop-ee-grid';Object.entries(value).forEach(([k,v])=>grid.appendChild(editorFor(`${path}.${k}`,v,!scalar(v))));details.appendChild(grid);wrap.appendChild(details);return wrap;
  }
  function setStatus(t,kind=''){const e=document.getElementById('odopEeStatus');if(e){e.textContent=t;e.className='odop-ee-status '+kind}}
  function renderEditor(){
    const root=document.getElementById('odopEeEditor');if(!root)return;root.innerHTML='';
    if(!state.model){root.innerHTML='<div class="odop-ee-empty"><div><h3>Select a scheme or service</h3><p>Fields appear in plain language. Edit a value and it is saved automatically.</p></div></div>';return}
    const skip=new Set(['_raw','_originalService','_isService']);
    const groups={Basic:['name','name_hi','short_name','department','category','sector','record_type'],Eligibility:['eligibility','eligibility_hi','age_limit','age_min','age_max','gender','beneficiary_type'],Funding:['financial_assistance','subsidy','margin_money','loan','grant','maximum_assistance','minimum_assistance','calculation'],Process:['application_process','application_process_hi','process_template_id','process_source','process_verification','official_portal','application_portal','go_link'],Other:[]};
    const identity=document.createElement('div');identity.className='odop-ee-readonly odop-ee-section';identity.innerHTML=`<strong>Record ID</strong><code>${esc(state.model.id||state.model.scheme_id||'—')}</code><small>Protected identity key — edit the record's data, not its ID.</small>`;root.appendChild(identity);
    const used=new Set(Object.values(groups).flat());
    for(const g of Object.keys(groups)){
      const keys=Object.keys(state.model).filter(k=>!skip.has(k)&&((g==='Other'&&!used.has(k))||groups[g].includes(k)));
      if(!keys.length)continue;
      const d=document.createElement('details');d.className='odop-ee-section';d.open=g==='Basic'||g==='Process';const s=document.createElement('summary');s.textContent=g;d.appendChild(s);const grid=document.createElement('div');grid.className='odop-ee-grid';keys.forEach(k=>grid.appendChild(editorFor(k,state.model[k],true)));d.appendChild(grid);root.appendChild(d)
    }
  }
  function renderList(){const box=document.getElementById('odopEeList');box.innerHTML='';state.filtered.forEach(item=>{const d=document.createElement('div');d.className='odop-ee-item'+(state.current&&state.current.id===item.id?' active':'');d.innerHTML=`<strong>${esc(item.name)}</strong><small>${esc(item.id)} · ${esc(item.record_type||'Scheme')}</small>`;d.onclick=()=>loadItem(item.id);box.appendChild(d)})}
  async function loadItems(){setStatus('Loading…');try{const r=await api('/api/admin/schemes/list',{cache:'no-store'});const d=await r.json();if(!r.ok||!d.success)throw new Error(d.error||'Unable to load');state.items=d.schemes||[];applyFilters();setStatus(`${state.items.length} records ready`,'saved')}catch(e){setStatus(e.message,'error')}}
  function applyFilters(){const q=(document.getElementById('odopEeSearch')?.value||'').toLowerCase();const type=document.getElementById('odopEeType')?.value||'all';state.filtered=state.items.filter(x=>(type==='all'||String(x.record_type||'Scheme').toLowerCase()===type)&&(String(x.name).toLowerCase().includes(q)||String(x.id).toLowerCase().includes(q)));renderList()}
  async function loadItem(id){const requestGeneration=++state.generation;clearPendingSaves();setStatus('Loading record…');try{const r=await api(`/api/admin/scheme/${encodeURIComponent(id)}/full`,{cache:'no-store'});const d=await r.json();if(requestGeneration!==state.generation)return;if(!r.ok||!d.success)throw new Error(d.error||'Unable to load');state.current={id,name:d.item.name||id};state.model=JSON.parse(JSON.stringify(d.item));renderList();renderEditor();setStatus('Ready — changes save automatically','saved')}catch(e){if(requestGeneration===state.generation)setStatus(e.message,'error')}}
  function mount(){
    if(document.getElementById('odopEasyEditFab'))return;
    const link=document.createElement('link');link.rel='stylesheet';link.href='admin-easy-editor.css';document.head.appendChild(link);
    const fab=document.createElement('button');fab.id='odopEasyEditFab';fab.textContent='✨ Easy Data Editor';fab.type='button';document.body.appendChild(fab);
    const ov=document.createElement('div');ov.id='odopEasyEditOverlay';ov.innerHTML=`<div id="odopEasyEditPanel"><div class="odop-ee-head"><div><h2>✨ Easy Data Editor</h2><p class="odop-ee-sub">No JSON, no curly brackets. Edit a value and it saves automatically.</p></div><button class="odop-ee-close" id="odopEeClose">Close</button></div><div class="odop-ee-toolbar"><input id="odopEeSearch" placeholder="Search scheme or service…"><select id="odopEeType"><option value="all">All records</option><option value="scheme">Schemes</option><option value="service">Services</option></select><select id="odopEeQuick"><option value="">Choose record…</option></select><div id="odopEeStatus" class="odop-ee-status">Ready</div></div><div class="odop-ee-body"><div id="odopEeList" class="odop-ee-list"></div><div id="odopEeEditor" class="odop-ee-editor"><div class="odop-ee-empty"><div><h3>Choose a record</h3><p>Your fields will appear here in simple, readable inputs.</p></div></div></div></div><div class="odop-ee-actions"><button class="odop-ee-refresh" id="odopEeRefresh">↻ Refresh</button><span class="odop-ee-note">Server cache is cleared after every successful save, so the updated value is used by the advisor on the next request.</span></div></div>`;document.body.appendChild(ov);
    fab.onclick=async()=>{ov.style.display='block';if(!state.items.length)await loadItems();if(!Object.keys(state.processTemplates).length)await loadProcessTemplates();};document.getElementById('odopEeClose').onclick=()=>ov.style.display='none';ov.addEventListener('click',e=>{if(e.target===ov)ov.style.display='none'});document.getElementById('odopEeSearch').oninput=applyFilters;document.getElementById('odopEeType').onchange=applyFilters;document.getElementById('odopEeRefresh').onclick=loadItems;
  }
  function waitAuth(){if(window.ODOPAdmin?.isAuthenticated?.())mount();else setTimeout(waitAuth,350)}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',waitAuth);else waitAuth();
})();
