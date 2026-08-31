const http = require('http');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/api/ask';
const DURATION_MS = Number(process.env.ENDURANCE_DURATION_MS || 180000);
const CONCURRENCY = Number(process.env.ENDURANCE_CONCURRENCY || 20);
const REQUEST_TIMEOUT_MS = Number(process.env.ENDURANCE_REQUEST_TIMEOUT_MS || 15000);
const SAMPLE_INTERVAL_MS = Number(process.env.ENDURANCE_SAMPLE_INTERVAL_MS || 5000);

const cases = [
  { id:'pmegp1', q:'PMEGP me 10 lakh project, urban, general, manufacturing me subsidy kitni milegi', mode:'calculation', scheme:'CREDIT-004', result:{subsidy:1.5} },
  { id:'pmegp2', q:'PMEGP me 20 lakh project, rural, special, manufacturing me subsidy kitni milegi', mode:'calculation', scheme:'CREDIT-004', result:{subsidy:7} },
  { id:'cmyuva1', q:'CM-YUVA me 8 lakh project me margin money kitni?', mode:'calculation', scheme:'CREDIT-001', result:{margin_money:0.8} },
  { id:'cmyuva2', q:'CM-YUVA me 15 lakh project me bank loan kitna?', mode:'calculation', scheme:'CREDIT-001', result:{bank_loan:15} },
  { id:'mysy1', q:'MYSY me 10 lakh manufacturing project me kitna loan?', mode:'calculation', scheme:'CREDIT-002', result:{bank_loan:7.5} },
  { id:'odop1', q:'ODOP Margin Money me 30 lakh project me subsidy?', mode:'calculation', scheme:'CREDIT-003', result:{subsidy:6.25} },
  { id:'cfc1', q:'ODOP CFC me 8 crore project me SPV share?', mode:'calculation', scheme:'INFRA-003', result:{spv_share_cr:1.6} },
  { id:'cfc2', q:'ODOP CFC me 10 crore project me state share aur SPV share dono?', mode:'calculation', scheme:'INFRA-003', result:{state_share_cr:7,spv_share_cr:3} },
  { id:'mse1', q:'MSE-CDP me 15 crore ID_NEW special project.', mode:'calculation', scheme:'INFRA-004', result:{goi_share:10.5,state_share:4.5,spv_share:0} },
  { id:'treds', q:'TReDS kya hai', mode:'concept', scheme:null, result:null },
  { id:'pmegpelig', q:'PMEGP ke liye kaun eligible hai', mode:'eligibility_info', scheme:'CREDIT-004', result:null },
  { id:'pmegpdocs', q:'PMEGP ke documents kya chahiye', mode:'documents', scheme:'CREDIT-004', result:null },
  { id:'pmegpportal', q:'PMEGP official portal kya hai', mode:'info_get', scheme:'CREDIT-004', result:null },
  { id:'compare', q:'PMEGP aur MUDRA mein kya antar hai', mode:'comparison', scheme:null, result:null },
];

function postJson(url, body) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const data = Buffer.from(JSON.stringify(body));
    const req = http.request({
      hostname: u.hostname, port: u.port || 80, path: u.pathname + u.search,
      method:'POST', headers:{'Content-Type':'application/json','Content-Length':data.length}, timeout:REQUEST_TIMEOUT_MS
    }, (res) => {
      let raw='';
      res.setEncoding('utf8');
      res.on('data', c => { raw += c; if(raw.length > 2_000_000) req.destroy(); });
      res.on('end', () => {
        let bodyObj=null; try { bodyObj=JSON.parse(raw); } catch {}
        resolve({status:res.statusCode, body:bodyObj, raw, headers:res.headers});
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', e => resolve({status:0, error:e.message}));
    req.write(data); req.end();
  });
}

function eqNum(a,b){return Number.isFinite(Number(a)) && Math.abs(Number(a)-Number(b)) < 1e-9;}
function validate(item, resp){
  if(resp.status !== 200) return `HTTP_${resp.status}`;
  if(!resp.body?.success) return 'SUCCESS_FALSE';
  if(item.mode && resp.body.mode !== item.mode) return `MODE_${resp.body.mode}`;
  if(item.scheme && String(resp.body.scheme?.id) !== item.scheme) return `SCHEME_${resp.body.scheme?.id}`;
  if(item.result){
    for(const [k,v] of Object.entries(item.result)) if(!eqNum(resp.body.result?.[k],v)) return `RESULT_${k}_GOT_${resp.body.result?.[k]}_EXPECTED_${v}`;
  }
  return null;
}

function getListeningPid(){
  const commands = [
    `$x=Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty OwningProcess; if($x){$x}`,
    `(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server-improved\\.js' } | Select-Object -First 1 -ExpandProperty ProcessId)`
  ];
  for (const cmd of commands) {
    try {
      const out=execFileSync('powershell.exe',['-NoProfile','-Command',cmd],{encoding:'utf8',timeout:5000}).trim();
      const n=Number(out.split(/\r?\n/)[0].trim());
      if(Number.isInteger(n)&&n>0) return n;
    } catch {}
  }
  return null;
}
function getProcessSample(pid){
  if(!pid) return null;
  try{
    const cmd=`$p=Get-Process -Id ${pid} -ErrorAction SilentlyContinue; $o=$null; if($p){$o=[PSCustomObject]@{rss=$p.WorkingSet64; cpu=$p.CPU}}; if($o){$o | ConvertTo-Json -Compress}`;
    const out=execFileSync('powershell.exe',['-NoProfile','-Command',cmd],{encoding:'utf8',timeout:5000}).trim();
    if(!out) return null; const o=JSON.parse(out); return {rss_mb:Number(o.rss)/1048576,cpu_s:Number(o.cpu||0)};
  } catch { return null; }
}

async function main(){
  const started=Date.now();
  const pid=getListeningPid();
  let total=0, pass=0, fail=0, http429=0, http5xx=0, timeouts=0;
  const lat=[]; const errors=[]; const samples=[];
  let stop=false;

  const sampleTimer=setInterval(()=>{
    const s=getProcessSample(pid); if(s) samples.push({t_ms:Date.now()-started,...s});
  }, SAMPLE_INTERVAL_MS);

  async function worker(workerId){
    let idx=workerId % cases.length;
    while(!stop){
      const item=cases[idx % cases.length]; idx++;
      const sessionId=`endurance-${workerId}-${Math.floor(idx/ cases.length)}`;
      const t0=Date.now();
      const r=await postJson(BASE_URL,{question:item.q,sessionId});
      const ms=Date.now()-t0;
      total++; lat.push(ms); if(r.status===429) http429++; if(r.status>=500) http5xx++; if(r.error==='timeout') timeouts++;
      const err=validate(item,r);
      if(err){fail++; if(errors.length<30) errors.push({case:item.id,question:item.q,error:err,status:r.status,latency_ms:ms});}
      else pass++;
      if(Date.now()-started >= DURATION_MS){stop=true; break;}
    }
  }
  const workers=Array.from({length:CONCURRENCY},(_,i)=>worker(i));
  await Promise.all(workers);
  clearInterval(sampleTimer);
  const duration=Date.now()-started;
  lat.sort((a,b)=>a-b);
  const p50=lat.length?lat[Math.floor((lat.length-1)*0.50)]:0;
  const p95=lat.length?lat[Math.floor((lat.length-1)*0.95)]:0;
  const max=lat.length?lat[lat.length-1]:0;
  const min=lat.length?lat[0]:0;
  const first=samples[0], last=samples[samples.length-1];
  const memoryGrowthMb=first&&last?last.rss_mb-first.rss_mb:null;
  const result={
    base_url:BASE_URL,duration_ms:duration,configured_duration_ms:DURATION_MS,concurrency:CONCURRENCY,
    requests:{total,pass,fail,requests_per_second:Number((total/(duration/1000)).toFixed(2))},
    errors:{http_429:http429,http_5xx:http5xx,timeouts,validation_errors:errors},
    latency_ms:{min,p50,p95,max,avg:Number((lat.reduce((a,b)=>a+b,0)/(lat.length||1)).toFixed(2))},
    server:{pid,first_sample:first||null,last_sample:last||null,memory_growth_mb:memoryGrowthMb},
    samples_count:samples.length,
    verdict: total>0 && fail===0 && http429===0 && http5xx===0 && timeouts===0 ? 'PASS':'FAIL'
  };
  fs.mkdirSync(path.join(process.cwd(),'test-results'),{recursive:true});
  fs.writeFileSync(path.join(process.cwd(),'test-results','endurance-certification-results.json'),JSON.stringify(result,null,2));
  console.log('==============================================================================');
  console.log('ODOP AI ADVISOR — ENDURANCE / SUSTAINED LOAD CERTIFICATION');
  console.log(`Duration: ${Math.round(duration/1000)}s | Concurrency: ${CONCURRENCY} | Server PID: ${pid||'not-detected'}`);
  console.log(`REQUESTS: ${total} | PASS: ${pass} | FAIL: ${fail} | RPS: ${result.requests.requests_per_second}`);
  console.log(`429: ${http429} | 5xx: ${http5xx} | Timeouts: ${timeouts}`);
  console.log(`LATENCY ms: min=${min} | p50=${p50} | p95=${p95} | max=${max} | avg=${result.latency_ms.avg}`);
  console.log(`SERVER MEMORY GROWTH MB: ${memoryGrowthMb===null?'not-sampled':memoryGrowthMb.toFixed(2)}`);
  console.log(`ENDURANCE CERTIFICATION: ${result.verdict}`);
  if(errors.length) console.log(JSON.stringify(errors,null,2));
  console.log('==============================================================================');
  process.exitCode=result.verdict==='PASS'?0:1;
}
main().catch(e=>{console.error(e.stack||e);process.exit(2)});
