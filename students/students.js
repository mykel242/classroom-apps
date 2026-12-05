/* Students: add, edit and remove students in one place. Codes are editable and sync; names stay on this device. */
(function(){
  const $=id=>document.getElementById(id);
  const esc=t=>String(t==null?'':t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function toast(m){const t=$('toast'); t.textContent=m; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>t.hidden=true,2500);}
  let cls='', editing=null, armed=false;
  try{cls=localStorage.getItem('students.cls')||'';}catch(e){}

  function render(){
    const all=People.classes(); if(!all.some(c=>c.key===cls)) cls=(all[0]||{}).key||'';
    $('classes').innerHTML=all.map(c=>`<button type="button" data-c="${esc(c.key)}" aria-pressed="${c.key===cls}">${esc(c.name)}</button>`).join('');
    const name=(all.find(c=>c.key===cls)||{}).name||cls;
    const recs=Sync.records(), count={}; recs.forEach(r=>{if(r.sid) count[r.sid]=(count[r.sid]||0)+1;});
    const list=People.inClass(cls);
    $('list').innerHTML=list.map(p=>`<button type="button" class="person" data-id="${esc(p.id)}"><span class="code">${esc(p.code)}</span>
      <span class="t">${p.named?esc(p.name):'<span class="hint" style="margin:0">No name on this device</span>'}</span><span class="n">${count[p.id]?count[p.id]+' sheet'+(count[p.id]>1?'s':''):''} ›</span></button>`).join('');
    $('empty').hidden=list.length>0; $('empty').textContent=all.length?`No students in ${name} yet. Tap + Add.`:'No classes yet. Add one in More › Setup.';
  }
  $('classes').addEventListener('click',e=>{const b=e.target.closest('button[data-c]'); if(!b) return; cls=b.dataset.c; try{localStorage.setItem('students.cls',cls);}catch(x){} render();});

  function openEditor(p){
    editing=p||null; armed=false;
    $('edTitle').textContent=p?'Edit '+p.code:'Add student';
    $('edCode').value=p?p.code:''; $('edName').value=p&&p.named?p.name:'';
    $('edCls').innerHTML=People.classes().map(c=>`<option value="${esc(c.key)}">${esc(c.name)}</option>`).join(''); $('edCls').value=p?p.cls:cls;
    $('edDel').hidden=!p; $('edDel').textContent='Delete'; $('edErr').textContent='';
    const recs=p?Sync.records().filter(r=>r.sid===p.id).sort((a,b)=>(b.date||'').localeCompare(a.date||'')):[];
    $('edRecs').innerHTML=recs.length?'<div class="lbl" style="padding:8px 0 4px">Scanned sheets</div>'+recs.slice(0,30).map(r=>`<div><span>${esc(r.date)} · ${esc(r.sheetId)}${r.worksheet?' · '+esc(r.worksheet):''}</span><b>${esc(r.score)}${r.outOf?' / '+esc(r.outOf):''}</b></div>`).join(''):'';
    $('edWrap').hidden=false; if(!p) setTimeout(()=>$('edCode').focus(),50);
  }
  const close=()=>{$('edWrap').hidden=true; editing=null;};
  $('addBtn').addEventListener('click',()=>{ if(!People.classes().length){toast('Add a class in More › Setup first'); return;} openEditor(null); });
  $('list').addEventListener('click',e=>{const b=e.target.closest('.person'); if(!b) return; openEditor(People.byId(b.dataset.id));});
  $('edCancel').addEventListener('click',close);
  $('edWrap').addEventListener('click',e=>{if(e.target===$('edWrap')) close();});
  $('edSave').addEventListener('click',()=>{
    const v={code:$('edCode').value,name:$('edName').value,cls:$('edCls').value};
    const was=editing, r=was?People.update(was.id,v):People.add(v);
    if(r.error){$('edErr').textContent=r.error; return;}
    const to=(People.classes().find(c=>c.key===v.cls)||{}).name||v.cls;
    close(); cls=v.cls; render();
    toast(!was?'Added '+r.student.code:(was.cls!==v.cls?'Moved '+r.student.code+' to '+to:'Saved')); Sync.run();
  });
  $('edCode').addEventListener('keydown',e=>{if(e.key==='Enter') $('edSave').click();});
  $('edDel').addEventListener('click',()=>{
    if(!editing) return;
    if(!armed){armed=true; $('edDel').textContent='Tap again to delete '+editing.code; return;}
    const r=People.remove(editing.id); if(r.error){$('edErr').textContent=r.error; return;}
    toast('Deleted '+editing.code+' (scanned sheets are kept)'); close(); render(); Sync.run();
  });

  Sync.onStatus((st,ev)=>{if(ev==='data') render();});
  render();
  if(Sync.configured()) Sync.run();
})();
