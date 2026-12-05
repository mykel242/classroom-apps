/* Scan: read a handout's footer QR, pick the student code, save a score.
   QR text: "<sheet id>|<lesson>|<worksheet code>", e.g. "601-LD-1205-S1|LD Small Group|EX". A plain sheet ID works too.
   Store (localStorage 'scan.v1'):
     records:  { key: {key, sheetId, cls, lesson, worksheet, wsCode, date, code, score, outOf, notes, by, updated, pending} }
     codes:    [ {cls, code} ]  student codes from the sync sheet (no names)
     settings: { url, token }  Apps Script web app (tools/scan-sync.gs)
   Only student codes ever leave this device. Names are shown next to codes only where this device has the roster. */
(function(){
  const KEY='scan.v1', IEP='iep.v1';
  const WS={SS:'Student sheet',EX:'Exit check',DN:'Do Now',QZ:'Quiz',HW:'Practice',KEY:'Key'};
  const $=id=>document.getElementById(id);
  const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const today=()=>{const d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
  const getJ=k=>{try{return JSON.parse(localStorage.getItem(k));}catch(e){return null;}};
  function load(){const s=getJ(KEY)||{}; s.records=s.records&&typeof s.records==='object'?s.records:{}; s.codes=Array.isArray(s.codes)?s.codes:[]; s.settings=s.settings||{}; return s;}
  let S=load();
  const save=()=>{try{localStorage.setItem(KEY,JSON.stringify(S));}catch(e){toast('Couldn’t save on this device: storage is full');}};
  const device=()=>{try{return localStorage.getItem('backup.device')||'tablet';}catch(e){return 'tablet';}};
  function toast(m){const t=$('toast'); t.textContent=m; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>t.hidden=true,3000);}
  const msg=(el,text,kind)=>{el.textContent=text||''; el.className='msg'+(kind?' '+kind:'');};

  // ---- student codes: synced list + this device's roster (names stay here)
  function localCodes(cls){
    const D=window.Classroom?Classroom.load():null, I=getJ(IEP)||{}, codes=I.codes||{};
    const c=D&&D.classes&&D.classes[cls]; if(!c) return [];
    return (c.students||[]).filter(s=>codes[s.id]).map(s=>({cls,code:codes[s.id],name:s.name}));
  }
  function codesFor(cls){
    const m=new Map(); S.codes.filter(c=>!cls||c.cls===cls).forEach(c=>m.set(c.code,{code:c.code,name:''}));
    localCodes(cls).forEach(c=>m.set(c.code,{code:c.code,name:c.name}));
    return [...m.values()].sort((a,b)=>a.code.length-b.code.length||a.code.localeCompare(b.code));
  }
  // give every student in each class a permanent code (same scheme as the mentor report), then share codes only
  function assignCodes(){
    const D=window.Classroom?Classroom.load():null; if(!D) return [];
    const I=getJ(IEP)||{}; I.codes=I.codes||{}; const used=new Set(Object.values(I.codes)); let n=0, out=[], changed=false;
    const label=k=>{let s=''; k++; while(k>0){const r=(k-1)%26; s=String.fromCharCode(65+r)+s; k=Math.floor((k-1)/26);} return s;};
    Object.keys(D.classes||{}).forEach(cls=>(D.classes[cls].students||[]).forEach(s=>{
      if(!I.codes[s.id]){let c; do{c=label(n++);}while(used.has(c)); I.codes[s.id]=c; used.add(c); changed=true;}
      out.push({cls,code:I.codes[s.id]});}));
    if(changed) try{localStorage.setItem(IEP,JSON.stringify(I));}catch(e){}
    return out;
  }

  // ---- current sheet
  let cur=null, pick='';
  function parse(raw){
    const p=String(raw||'').trim().split('|').map(t=>t.trim()), id=p[0]||'';
    if(!/^[A-Za-z0-9][A-Za-z0-9\-]{2,40}$/.test(id)) return null;
    const ws=(p[2]||'').replace(/[^A-Za-z0-9]/g,'').slice(0,8).toUpperCase();
    const cls=/^\d{3}$/.test(id.split('-')[0])?id.split('-')[0]:'';
    return {sheetId:id,lesson:(p[1]||'').slice(0,60),wsCode:ws,worksheet:ws?(WS[ws]||ws):'',cls,key:(id+(ws?'__'+ws:'')).replace(/[^A-Za-z0-9_\-]/g,'')};
  }
  function open(raw){
    const r=parse(raw); if(!r){msg($('scanMsg'),'That doesn’t look like a sheet ID.','bad'); return false;}
    const old=S.records[r.key]; cur=Object.assign({},r,old?{lesson:old.lesson||r.lesson}:{});
    pick=old?old.code:'';
    $('sid').textContent=r.sheetId;
    $('sidMeta').textContent=[r.cls&&'Class '+r.cls,cur.lesson,r.worksheet].filter(Boolean).join(' · ')+(old?' · already saved, editing':'');
    $('score').value=old?old.score:''; $('outOf').value=old?old.outOf:($('outOf').value||'10'); $('date').value=old?old.date:today(); $('notes').value=old?old.notes:'';
    $('formWrap').hidden=false; $('formWrap').firstChild.scrollTop=0; renderCodes(); msg($('scanMsg'),'');
    if(navigator.vibrate) try{navigator.vibrate(60);}catch(e){}
    return true;
  }
  function renderCodes(){
    const list=cur?codesFor(cur.cls):[];
    $('noCodes').hidden=list.length>0;
    $('codes').innerHTML=list.map(c=>`<button type="button" data-c="${esc(c.code)}" aria-pressed="${c.code===pick}">${esc(c.code)}${c.name?`<small>${esc(c.name.split(' ')[0])}</small>`:''}</button>`).join('');
  }
  function addCodeFor(cls,raw){
    const c=String(raw||'').trim().toUpperCase();
    if(!/^\d{3}$/.test(cls)){toast('Pick a class first'); return '';}
    if(!/^[A-Z0-9\-]{1,12}$/.test(c)){toast('Codes use letters, numbers and dashes only. No names.'); return '';}
    if(!S.codes.some(x=>x.cls===cls&&x.code===c)){S.codes.push({cls,code:c}); save(); sync(true);}
    return c;
  }
  function classes(){
    const D=window.Classroom?Classroom.load():null, set=new Set(S.codes.map(c=>c.cls).filter(Boolean));
    Object.keys((D&&D.classes)||{}).forEach(k=>{if(/^\d{3}$/.test(k)) set.add(k);});
    Object.values(S.records).forEach(r=>{if(r.cls) set.add(r.cls);});
    if(!set.size) set.add('601');
    return [...set].sort();
  }
  function renderStudents(){
    const sel=$('clsPick'), keep=sel.value||localStorage.getItem('scan.cls')||'', list=classes();
    sel.innerHTML=list.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join(''); sel.value=list.includes(keep)?keep:list[0];
    const cs=codesFor(sel.value);
    $('allCodes').innerHTML=cs.length?cs.map(c=>`<span class="btn ghost" style="min-height:40px;cursor:default">${esc(c.code)}${c.name?` <small style="font-weight:500;color:var(--muted)">${esc(c.name.split(' ')[0])}</small>`:''}</span>`).join(''):'<span class="hint">No students yet for this class.</span>';
  }
  $('clsPick').addEventListener('change',()=>{try{localStorage.setItem('scan.cls',$('clsPick').value);}catch(e){} renderStudents();});
  function mainAdd(){const c=addCodeFor($('clsPick').value,$('mainCode').value); if(c){$('mainCode').value=''; renderStudents(); toast('Added '+c);}}
  $('mainAdd').addEventListener('click',mainAdd);
  $('mainCode').addEventListener('keydown',e=>{if(e.key==='Enter') mainAdd();});
  function addCode(){
    if(!cur) return; const c=addCodeFor(cur.cls||$('clsPick').value,$('newCode').value); if(!c) return;
    $('newCode').value=''; pick=c; renderCodes(); renderStudents();
  }
  $('addCode').addEventListener('click',addCode);
  $('newCode').addEventListener('keydown',e=>{if(e.key==='Enter') addCode();});
  $('codes').addEventListener('click',e=>{const b=e.target.closest('button[data-c]'); if(!b) return; pick=b.dataset.c; renderCodes();});
  function closeForm(){cur=null; pick=''; $('formWrap').hidden=true; paused=false; lastAt=Date.now();}
  $('cancel').addEventListener('click',closeForm);
  $('formWrap').addEventListener('click',e=>{if(e.target===$('formWrap')) closeForm();});
  $('save').addEventListener('click',()=>{
    if(!cur) return; if(!pick){toast('Tap a student code first'); return;}
    const rec={key:cur.key,sheetId:cur.sheetId,cls:cur.cls,lesson:cur.lesson,worksheet:cur.worksheet,wsCode:cur.wsCode,date:$('date').value||today(),
      code:pick,score:$('score').value.trim().slice(0,8),outOf:$('outOf').value.trim().slice(0,8),notes:$('notes').value.trim().slice(0,300),by:device(),updated:Date.now(),pending:true};
    S.records[rec.key]=rec; save(); status(); toast('Saved '+rec.sheetId+' → '+rec.code);
    closeForm(); renderList(); sync(true);
  });

  // ---- camera: built-in detector where the browser has one (Chrome on Android), jsQR otherwise (iPhone)
  let stream=null, timer=0, paused=false, detector=null, lastText='', lastAt=0;
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  async function startCam(){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){msg($('scanMsg'),'This browser can’t use the camera here. Take a photo instead.','bad'); return;}
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});}
    catch(e){msg($('scanMsg'),'Camera blocked. Allow camera access for this app, or take a photo instead.','bad'); return;}
    const v=$('video'); v.srcObject=stream; v.hidden=false; $('aim').hidden=false; $('camStart').hidden=true; $('camStop').hidden=false;
    try{await v.play();}catch(e){}
    if('BarcodeDetector' in window){try{const f=await BarcodeDetector.getSupportedFormats(); if(f.includes('qr_code')) detector=new BarcodeDetector({formats:['qr_code']});}catch(e){detector=null;}}
    loop();
  }
  function stopCam(){clearTimeout(timer); if(stream) stream.getTracks().forEach(t=>t.stop()); stream=null;
    $('video').hidden=true; $('aim').hidden=true; $('camStart').hidden=false; $('camStop').hidden=true;}
  async function loop(){
    if(!stream) return;
    const v=$('video');
    if(!paused&&v.readyState>=2){
      let text='';
      try{
        if(detector){const r=await detector.detect(v); if(r&&r[0]) text=r[0].rawValue;}
        else if(window.jsQR){const w=Math.min(960,v.videoWidth), h=Math.round(v.videoHeight*w/v.videoWidth); canvas.width=w; canvas.height=h;
          ctx.drawImage(v,0,0,w,h); const r=jsQR(ctx.getImageData(0,0,w,h).data,w,h,{inversionAttempts:'dontInvert'}); if(r) text=r.data;}
      }catch(e){}
      // the sheet just saved is often still in view: ignore the same code for a few seconds
      if(text&&!(text===lastText&&Date.now()-lastAt<4000)&&open(text)){paused=true; lastText=text;}
    }
    timer=setTimeout(loop,paused?500:180);
  }
  $('camStart').addEventListener('click',startCam);
  $('camStop').addEventListener('click',stopCam);
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stopCam();});

  $('photo').addEventListener('change',async e=>{
    const f=e.target.files&&e.target.files[0]; e.target.value=''; if(!f) return;
    msg($('scanMsg'),'Reading the photo…');
    const url=URL.createObjectURL(f);
    try{
      const img=await new Promise((ok,no)=>{const i=new Image(); i.onload=()=>ok(i); i.onerror=no; i.src=url;});
      const tries=[[0,0,1,1,1600],[0,0,1,.5,1600],[0,.5,1,.5,1600],[.5,.6,.5,.4,1400],[0,0,1,1,2600]];
      for(const [fx,fy,fw,fh,max] of tries){
        const sw=img.naturalWidth*fw, sh=img.naturalHeight*fh, k=Math.min(1,max/Math.max(sw,sh));
        canvas.width=Math.round(sw*k); canvas.height=Math.round(sh*k);
        ctx.drawImage(img,img.naturalWidth*fx,img.naturalHeight*fy,sw,sh,0,0,canvas.width,canvas.height);
        let text='';
        if(detector||'BarcodeDetector' in window){try{const d=detector||new BarcodeDetector({formats:['qr_code']}); const r=await d.detect(canvas); if(r&&r[0]) text=r[0].rawValue;}catch(x){}}
        if(!text&&window.jsQR){const r=jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height); if(r) text=r.data;}
        if(text){open(text); return;}
      }
      msg($('scanMsg'),'No QR found. Get closer to the footer, one QR in the shot, or type the ID.','bad');
    }catch(x){msg($('scanMsg'),'Couldn’t open that photo.','bad');}
    finally{URL.revokeObjectURL(url);}
  });
  $('useManual').addEventListener('click',()=>open($('manual').value));
  $('manual').addEventListener('keydown',e=>{if(e.key==='Enter') open($('manual').value);});

  // ---- records list
  function renderList(){
    const f=$('filter'), keep=f.value, all=Object.values(S.records);
    const codes=[...new Set(all.map(r=>r.code).filter(Boolean))].sort((a,b)=>a.length-b.length||a.localeCompare(b));
    f.innerHTML='<option value="">All students</option>'+codes.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join(''); f.value=codes.includes(keep)?keep:'';
    const list=all.filter(r=>!f.value||r.code===f.value).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updated||0)-(a.updated||0));
    $('empty').hidden=list.length>0;
    $('list').innerHTML=list.slice(0,300).map(r=>`<button type="button" class="rec" data-k="${esc(r.key)}">
      <span class="t"><b>${esc(r.code)} · ${esc(r.sheetId)}</b><small>${esc([r.date,r.lesson,r.worksheet].filter(Boolean).join(' · '))}${r.notes?' — '+esc(r.notes):''}</small></span>
      <span class="sc">${esc(r.score)}${r.outOf!==''&&r.outOf!=null?' / '+esc(r.outOf):''}${r.pending?'<em>not synced</em>':''}</span></button>`).join('');
  }
  $('filter').addEventListener('change',renderList);
  $('list').addEventListener('click',e=>{const b=e.target.closest('.rec'); if(!b) return; const r=S.records[b.dataset.k]; if(!r) return;
    open(r.sheetId+'|'+(r.lesson||'')+'|'+(r.wsCode||''));});

  // ---- sync with the Google Sheet (tools/scan-sync.gs)
  let busy=false, lastErr='';
  const hm=t=>new Date(t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  function status(){
    const n=Object.values(S.records).filter(r=>r.pending).length, b=$('status');
    let cls='', t;
    if(busy){t='Syncing…';}
    else if(!S.settings.url||!S.settings.token){cls='wait'; t='Sync not set up · tap to set up';}
    else if(lastErr){cls='bad'; t=(n?n+' not synced · ':'')+lastErr;}
    else if(!navigator.onLine){cls='wait'; t='Offline'+(n?' · '+n+' waiting':'');}
    else if(n){cls='wait'; t=n+' not synced · tap to sync';}
    else if(!S.lastSync){cls='wait'; t='Not synced yet · tap to sync';}
    else{cls='ok'; t='All synced · '+hm(S.lastSync);}
    b.className='status '+cls; $('statusText').textContent=t;
  }
  async function call(body){
    const res=await fetch(S.settings.url,{method:'POST',body:JSON.stringify(Object.assign({token:S.settings.token},body)),redirect:'follow'});
    const j=await res.json(); if(!j||!j.ok) throw new Error((j&&j.error)||'sync failed'); return j;
  }
  async function sync(quiet,extra){
    if(busy) return; if(!S.settings.url||!S.settings.token){ if(!quiet) settings(); return; }
    if(!navigator.onLine){status(); return;}
    busy=true; status();
    try{
      const push=Object.values(S.records).filter(r=>r.pending).map(r=>{const o=Object.assign({},r); delete o.pending; return o;});
      const roster=assignCodes(); // this device's roster, codes only
      const j=await call(Object.assign({records:push,codes:S.codes.filter(c=>c.cls&&c.code).concat(roster)},extra||{}));
      S=load(); // pick up anything saved while waiting
      push.forEach(p=>{const l=S.records[p.key]; if(l&&l.updated===p.updated) l.pending=false;});
      (j.records||[]).forEach(r=>{if(!r||!r.key) return; const l=S.records[r.key]; if(!l||(!l.pending&&(+r.updated||0)>=(+l.updated||0))) S.records[r.key]=Object.assign({},r,{updated:+r.updated||0,pending:false});});
      if(Array.isArray(j.codes)){const m=new Map(S.codes.map(c=>[c.cls+'|'+c.code,c])); j.codes.forEach(c=>{if(c&&c.code) m.set(String(c.cls||'')+'|'+c.code,{cls:String(c.cls||''),code:String(c.code)});}); S.codes=[...m.values()];}
      S.lastSync=Date.now(); save(); renderList(); renderStudents(); if(cur) renderCodes();
      lastErr='';
    }catch(e){lastErr='Sync failed: '+(e.message||'error');}
    finally{busy=false; status();}
  }
  $('status').addEventListener('click',()=>sync(false));
  addEventListener('online',()=>sync(true)); addEventListener('offline',status);

  function settings(){
    let w=$('setWrap'); if(!w){w=document.createElement('div'); w.id='setWrap'; w.className='scrim'; w.innerHTML='<div class="sheet" role="dialog"></div>';
      w.addEventListener('click',e=>{if(e.target===w) w.hidden=true;}); document.body.appendChild(w);}
    w.hidden=false; const s=w.firstChild;
    s.innerHTML=`<h2 style="margin:0 6px">Sync settings</h2>
      <p class="hint" style="margin:0 6px">Records sync to your Google Sheet through its Apps Script web app. Only student codes are sent, never names.</p>
      <div class="field" style="padding:0 6px"><label class="lbl" for="sUrl">Web app URL</label><input type="url" id="sUrl" value="${esc(S.settings.url||'')}" placeholder="https://script.google.com/macros/s/…/exec"></div>
      <div class="field" style="padding:0 6px"><label class="lbl" for="sTok">Token (the phrase set in the script)</label><input type="password" id="sTok" value="${esc(S.settings.token||'')}" autocomplete="off"></div>

      <div class="sticky-actions"><button class="ghost" id="sClose">Close</button><button class="primary" id="sSave">Save and sync</button></div>`;
    s.querySelector('#sClose').addEventListener('click',()=>w.hidden=true);
    s.querySelector('#sSave').addEventListener('click',()=>{
      const u=s.querySelector('#sUrl').value.trim(), t=s.querySelector('#sTok').value.trim();
      if(u&&!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)){toast('That isn’t an Apps Script web app URL'); return;}
      S.settings={url:u,token:t}; save(); w.hidden=true; sync(false);
    });
  }
  $('setBtn').addEventListener('click',settings);

  $('date').value=today(); renderList();
  status(); renderStudents();
  if(S.settings.url&&S.settings.token) sync(true);
  window.ScanApp={parse,open,state:()=>S};
})();
