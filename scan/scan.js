/* Scan: read a handout's footer QR, pick the student, save a score.
   QR text: "<sheet id>|<lesson>|<worksheet code>", e.g. "601-LD-1205-S1|LD Small Group|EX". A plain sheet ID works too.
   Students come from the one roster (People); records and sync live in Sync. */
(function(){
  const WS={SS:'Student sheet',EX:'Exit check',DN:'Do Now',QZ:'Quiz',HW:'Practice',KEY:'Key'};
  const $=id=>document.getElementById(id);
  const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const today=()=>{const d=new Date(); return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());};
  const device=()=>{let d='';try{d=localStorage.getItem('backup.device')||'';}catch(e){} return d||(/iPhone|Android.+Mobile/.test(navigator.userAgent)?'phone':'tablet');};
  function toast(m){const t=$('toast'); t.textContent=m; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>t.hidden=true,3000);}
  const msg=(el,text,kind)=>{el.textContent=text||''; el.className='msg'+(kind?' '+kind:'');};

  // one-time: codes typed into earlier versions of Scan become roster students
  try{const S=JSON.parse(localStorage.getItem('scan.v1'))||{};
    if(Array.isArray(S.codes)&&S.codes.length){const cls=People.classes();
      S.codes.forEach(c=>{const k=(cls.find(x=>x.name===c.cls)||{}).key; if(k&&!People.list().some(p=>p.code===People.clean(c.code))) People.add({cls:k,code:c.code});});
      const S2=JSON.parse(localStorage.getItem('scan.v1'))||{}; delete S2.codes; localStorage.setItem('scan.v1',JSON.stringify(S2));}}catch(e){}

  // ---- the sheet being scored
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
    const old=Sync.records().find(x=>x.key===r.key);
    cur=Object.assign({},r,old?{lesson:old.lesson||r.lesson}:{}); pick=old?(old.sid||''):'';
    $('sid').textContent=r.sheetId;
    $('sidMeta').textContent=[r.cls&&'Class '+r.cls,cur.lesson,r.worksheet].filter(Boolean).join(' · ')+(old?' · already saved, editing':'');
    $('score').value=old?old.score:''; $('outOf').value=old?old.outOf:($('outOf').value||'10'); $('date').value=old?old.date:today(); $('notes').value=old?old.notes:'';
    $('del').hidden=!old; $('del').textContent='Delete'; delArmed=false;
    $('formWrap').hidden=false; $('formWrap').firstChild.scrollTop=0; renderPicker(); msg($('scanMsg'),'');
    if(navigator.vibrate) try{navigator.vibrate(60);}catch(e){}
    return true;
  }
  function renderPicker(){
    const list=cur?People.inClass(cur.cls):[];
    $('noCodes').hidden=list.length>0;
    $('codes').innerHTML=list.map(p=>`<button type="button" data-id="${esc(p.id)}" aria-pressed="${p.id===pick}">${esc(p.code)}${p.named?`<small>${esc(p.name.split(' ')[0])}</small>`:''}</button>`).join('');
  }
  $('codes').addEventListener('click',e=>{const b=e.target.closest('button[data-id]'); if(!b) return; pick=b.dataset.id; renderPicker();});
  function quickAdd(){
    if(!cur) return; const k=(People.classes().find(c=>c.name===cur.cls||c.key===cur.cls)||{}).key;
    if(!k){toast('Add class '+cur.cls+' in Setup first'); return;}
    const r=People.add({cls:k,code:$('newCode').value}); if(r.error){toast(r.error); return;}
    $('newCode').value=''; pick=r.student.id; renderPicker(); Sync.run();
  }
  $('addCode').addEventListener('click',quickAdd);
  $('newCode').addEventListener('keydown',e=>{if(e.key==='Enter') quickAdd();});
  function closeForm(){cur=null; pick=''; $('formWrap').hidden=true; paused=false; lastAt=Date.now();}
  $('cancel').addEventListener('click',closeForm);
  let delArmed=false;
  $('del').addEventListener('click',()=>{ if(!cur) return;
    if(!delArmed){delArmed=true; $('del').textContent='Sure?'; return;}
    Sync.deleteRecords([cur.key]); toast('Deleted '+cur.sheetId); closeForm(); renderList(); Sync.run(); });
  $('formWrap').addEventListener('click',e=>{if(e.target===$('formWrap')) closeForm();});
  $('save').addEventListener('click',()=>{
    if(!cur) return; const p=People.byId(pick); if(!p){toast('Tap a student first'); return;}
    const rec={key:cur.key,sheetId:cur.sheetId,cls:cur.cls,lesson:cur.lesson,worksheet:cur.worksheet,wsCode:cur.wsCode,date:$('date').value||today(),
      sid:p.id,code:p.code,score:$('score').value.trim().slice(0,8),outOf:$('outOf').value.trim().slice(0,8),notes:$('notes').value.trim().slice(0,300),by:device()};
    if(!Sync.saveRecord(rec)){toast('Couldn’t save on this device: storage is full'); return;}
    toast('Saved '+rec.sheetId+' → '+p.code); closeForm(); renderList(); Sync.run();
  });

  // ---- camera: built-in detector where the browser has one (Chrome on Android), jsQR otherwise (iPhone)
  let stream=null, timer=0, paused=false, detector=null, lastText='', lastAt=0;
  const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d',{willReadFrequently:true});
  async function startCam(){
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){msg($('scanMsg'),'This browser can’t use the camera here. Use Photo instead.','bad'); return;}
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:960}},audio:false});}
    catch(e){msg($('scanMsg'),'Camera blocked. Allow camera access for this site, or use Photo.','bad'); return;}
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
        if('BarcodeDetector' in window){try{const d=detector||new BarcodeDetector({formats:['qr_code']}); const r=await d.detect(canvas); if(r&&r[0]) text=r[0].rawValue;}catch(x){}}
        if(!text&&window.jsQR){const r=jsQR(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height); if(r) text=r.data;}
        if(text){open(text); return;}
      }
      msg($('scanMsg'),'No QR found. Get closer to the footer, one QR in the shot, or type the ID.','bad');
    }catch(x){msg($('scanMsg'),'Couldn’t open that photo.','bad');}
    finally{URL.revokeObjectURL(url);}
  });
  $('useManual').addEventListener('click',()=>open($('manual').value));
  $('manual').addEventListener('keydown',e=>{if(e.key==='Enter') open($('manual').value);});

  // ---- records
  function renderList(){
    const all=Sync.records().map(r=>Object.assign({},r,{shown:Sync.codeOf(r)}));
    const f=$('filter'), keep=f.value;
    const codes=[...new Set(all.map(r=>r.shown).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
    f.innerHTML='<option value="">All students</option>'+codes.map(c=>`<option value="${esc(c)}">${esc(c)}</option>`).join(''); f.value=codes.includes(keep)?keep:'';
    const list=all.filter(r=>!f.value||r.shown===f.value).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.updated||0)-(a.updated||0));
    $('empty').hidden=list.length>0; shownKeys=list.map(r=>r.key); bulkArmed=false;
    $('bulk').hidden=!list.length; $('delShown').textContent=f.value?`Delete ${f.value}'s ${list.length} sheet${list.length>1?'s':''}`:`Delete all ${list.length} sheet${list.length>1?'s':''}`;
    $('list').innerHTML=list.slice(0,300).map(r=>`<button type="button" class="rec" data-k="${esc(r.key)}">
      <span class="t"><b>${esc(r.shown)} · ${esc(r.sheetId)}</b><small>${esc([r.date,r.lesson,r.worksheet].filter(Boolean).join(' · '))}${r.notes?' — '+esc(r.notes):''}</small></span>
      <span class="sc">${esc(r.score)}${r.outOf!==''&&r.outOf!=null?' / '+esc(r.outOf):''}${r.pending?'<em>not synced</em>':''}</span></button>`).join('');
  }
  $('filter').addEventListener('change',renderList);
  let shownKeys=[], bulkArmed=false;
  $('delShown').addEventListener('click',()=>{
    if(!bulkArmed){bulkArmed=true; $('delShown').textContent='Tap again: delete '+shownKeys.length+' from this phone and the Sheet'; return;}
    const n=Sync.deleteRecords(shownKeys); toast('Deleted '+n+' sheet'+(n===1?'':'s')); renderList(); Sync.run(); });
  $('list').addEventListener('click',e=>{const b=e.target.closest('.rec'); if(!b) return; const r=Sync.records().find(x=>x.key===b.dataset.k); if(!r) return;
    open(r.sheetId+'|'+(r.lesson||'')+'|'+(r.wsCode||''));});

  // ---- status + settings
  Sync.onStatus((st,ev)=>{ if(ev==='data'){renderList(); if(cur) renderPicker(); return;}
    if(!st) return; const b=$('status'); b.className='status '+({ok:'ok',wait:'wait',bad:'bad',off:'wait',busy:''}[st.state]||''); $('statusText').textContent=st.state==='off'?'Sync not set up · tap to set up':st.text;});
  $('status').addEventListener('click',()=>{ if(!Sync.configured()) Settings.open(); else Sync.run(); });
  $('setBtn').addEventListener('click',()=>Settings.open());

  $('date').value=today(); renderList(); Sync.status();
  if(Sync.configured()) Sync.run();
  window.ScanApp={parse,open};
})();
