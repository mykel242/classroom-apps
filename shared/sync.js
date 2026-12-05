/* Sync: scanned-sheet records and student codes, to the Google Sheet through tools/scan-sync.gs.
   Store (localStorage 'scan.v1'): records {key: rec}, settings {url, token}, lastSync, gone {studentId: time}.
   A record: {key, sheetId, cls, lesson, worksheet, wsCode, date, sid, code, score, outOf, notes, by, updated, pending}.
   Only ids, codes and scores leave the device, never names.
   Sync.onStatus(fn) gets {state:'ok'|'wait'|'bad'|'busy'|'off', text} whenever it changes. */
(function(){
  const KEY='scan.v1';
  const getJ=k=>{try{return JSON.parse(localStorage.getItem(k));}catch(e){return null;}};
  function load(){const s=getJ(KEY)||{}; s.records=s.records&&typeof s.records==='object'?s.records:{}; s.settings=s.settings||{}; s.gone=s.gone||{}; return s;}
  function save(S){try{localStorage.setItem(KEY,JSON.stringify(S)); return true;}catch(e){return false;}}
  let busy=false, lastErr='', subs=[];
  const hm=t=>new Date(t).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  function status(){
    const S=load(), n=Object.values(S.records).filter(r=>r.pending).length;
    let st;
    if(busy) st={state:'busy',text:'Syncing…'};
    else if(!S.settings.url||!S.settings.token) st={state:'off',text:'Sync not set up'};
    else if(lastErr) st={state:'bad',text:(n?n+' not synced · ':'')+lastErr};
    else if(!navigator.onLine) st={state:'wait',text:'Offline'+(n?' · '+n+' waiting':'')};
    else if(n) st={state:'wait',text:n+' not synced · tap to sync'};
    else if(!S.lastSync) st={state:'wait',text:'Not synced yet · tap to sync'};
    else st={state:'ok',text:'All synced · '+hm(S.lastSync)};
    subs.forEach(f=>{try{f(st);}catch(e){}}); return st;
  }
  async function run(){
    let S=load(); if(busy||!S.settings.url||!S.settings.token){status(); return false;}
    if(!navigator.onLine){status(); return false;}
    busy=true; status();
    try{
      const push=Object.values(S.records).filter(r=>r.pending).map(r=>{const o=Object.assign({},r); delete o.pending; return o;});
      const students=window.People?People.forSync():[];
      const res=await fetch(S.settings.url,{method:'POST',body:JSON.stringify({token:S.settings.token,records:push,students}),redirect:'follow'});
      const j=await res.json(); if(!j||!j.ok) throw new Error((j&&j.error)||'sync failed');
      if(window.People&&Array.isArray(j.students)) People.fromSync(j.students);
      S=load();
      push.forEach(p=>{const l=S.records[p.key]; if(l&&l.updated===p.updated) l.pending=false;});
      (j.records||[]).forEach(r=>{if(!r||!r.key) return; const l=S.records[r.key];
        if(l&&l.deleted&&!r.deleted&&(+r.updated||0)<=(+l.updated||0)) return; // our delete stands until the sheet agrees
        if(!l||(!l.pending&&(+r.updated||0)>=(+l.updated||0))) S.records[r.key]=Object.assign({},r,{updated:+r.updated||0,pending:false});});
      S.lastSync=Date.now(); save(S); lastErr='';
      return true;
    }catch(e){lastErr='Sync failed: '+(e.message||'error'); return false;}
    finally{busy=false; status(); subs.forEach(f=>{try{f(null,'data');}catch(e){}});}
  }
  // delete sheets: keep a small marker that syncs, so the Sheet and other devices drop them too
  function deleteRecords(keys){const S=load(), t=Date.now(); let n=0;
    keys.forEach(k=>{const r=S.records[k]; if(!r||r.deleted) return; S.records[k]={key:k,sid:r.sid||'',deleted:true,updated:t,pending:true}; n++;});
    save(S); status(); return n;}
  function saveRecord(rec){const S=load(); rec.updated=Date.now(); rec.pending=true; S.records[rec.key]=rec; const ok=save(S); status(); return ok;}
  function settings(v){const S=load(); if(v){S.settings={url:v.url||'',token:v.token||''}; save(S); lastErr=''; status();} return Object.assign({},S.settings);}
  // a student's code shown on records: the roster's current code if we know the student, else the code saved with the record
  const codeOf=r=>{const p=window.People&&r.sid?People.byId(r.sid):null; return p?p.code:(r.code||'');};
  addEventListener('online',()=>run()); addEventListener('offline',status);
  // settings sheet, shared by Scan, Students and More
  const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  window.Settings={open(){
    let w=document.getElementById('setWrap'); if(!w){w=document.createElement('div'); w.id='setWrap'; w.className='scrim'; w.style.zIndex=30; w.innerHTML='<div class="sheet" role="dialog"></div>';
      w.addEventListener('click',e=>{if(e.target===w) w.hidden=true;}); document.body.appendChild(w);}
    const s=w.firstChild, cfg=load().settings; w.hidden=false;
    s.innerHTML=`<h2 style="margin:0 6px">Sync settings</h2>
      <p class="hint" style="margin:0 6px">Scores and student codes sync to your Google Sheet. Names never leave this device.</p>
      <label class="lbl" for="sUrl" style="padding:0 6px">Web app URL</label><input type="url" id="sUrl" style="margin:0 6px" value="${esc(cfg.url||'')}" placeholder="https://script.google.com/macros/s/…/exec">
      <label class="lbl" for="sTok" style="padding:0 6px">Token (the phrase set in the script)</label><input type="password" id="sTok" style="margin:0 6px" value="${esc(cfg.token||'')}" autocomplete="off">
      <p class="hint" id="sErr" style="margin:0 6px;color:var(--not)"></p>
      <div class="bar" style="padding:6px"><button class="ghost grow" id="sClose">Close</button><button class="primary grow" id="sSave">Save and sync</button></div>`;
    s.querySelector('#sClose').addEventListener('click',()=>w.hidden=true);
    s.querySelector('#sSave').addEventListener('click',()=>{
      const u=s.querySelector('#sUrl').value.trim(), t=s.querySelector('#sTok').value.trim();
      if(u&&!/^https:\/\/script\.google(usercontent)?\.com\//.test(u)){s.querySelector('#sErr').textContent='That isn’t an Apps Script web app URL.'; return;}
      window.Sync.settings({url:u,token:t}); w.hidden=true; run();
    });
  }};
  window.Sync={run,status,saveRecord,settings,records:()=>Object.values(load().records).filter(r=>!r.deleted),deleteRecords,codeOf,onStatus:f=>{subs.push(f);},configured:()=>{const s=load().settings; return !!(s.url&&s.token);}};
})();
