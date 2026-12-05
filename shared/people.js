/* People: one roster for every part of the app, with a short code per student.
   The roster lives in classroom.v1 (Classroom). Each student: {id, name, code, codeAt}.
   A student can be in more than one class: the same id sits in each class's list, with the same code and name.
     id      permanent, random; links records across devices and syncs
     code    short and editable (e.g. "MCR"); the only thing besides id that leaves the device
     name    stays on this device; a student added on the phone gets name = code until you give a name
   Deleted students are remembered in scan.v1.gone so the deletion syncs too. */
(function(){
  const SCAN='scan.v1', IEP='iep.v1';
  const getJ=k=>{try{return JSON.parse(localStorage.getItem(k));}catch(e){return null;}};
  const setJ=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v));return true;}catch(e){return false;}};
  const CODE=/^[A-Z0-9][A-Z0-9\-]{0,11}$/;
  const clean=c=>String(c||'').trim().toUpperCase().replace(/\s+/g,'');
  const label=k=>{let s=''; k++; while(k>0){const r=(k-1)%26; s=String.fromCharCode(65+r)+s; k=Math.floor((k-1)/26);} return s;};

  // give every student a code: reuse the mentor-report code if there is one, else the next free letters
  function ensure(D){
    D=D||Classroom.load(); const I=getJ(IEP)||{}, old=I.codes||{}; let changed=false;
    const used=new Set(); Object.values(D.classes||{}).forEach(c=>(c.students||[]).forEach(s=>{if(s.code) used.add(s.code);}));
    let n=0; const byId={}; Object.values(D.classes||{}).forEach(c=>(c.students||[]).forEach(s=>{if(s.code&&!byId[s.id]) byId[s.id]=s;}));
    Object.values(D.classes||{}).forEach(c=>(c.students||[]).forEach(s=>{
      const twin=byId[s.id]; if(twin&&twin!==s&&(s.code!==twin.code||s.name!==twin.name)){s.code=twin.code; s.codeAt=twin.codeAt; s.name=twin.name; changed=true;}
      if(s.code) return;
      let code=old[s.id]&&!used.has(old[s.id])?old[s.id]:'';
      while(!code){const t=label(n++); if(!used.has(t)) code=t;}
      s.code=code; s.codeAt=s.codeAt||1; used.add(code); byId[s.id]=s; changed=true;
    }));
    if(changed) Classroom.save(D);
    return D;
  }
  function list(){
    const D=ensure(); const out=[], at={};
    Object.keys(D.classes||{}).forEach(k=>{const c=D.classes[k];
      (c.students||[]).forEach(s=>{
        if(at[s.id]){const p=at[s.id]; p.clss.push(k); p.clsNames.push(c.name||k); return;}
        const p={id:s.id,code:s.code,name:s.name||'',named:!!s.name&&s.name!==s.code,cls:k,clsName:c.name||k,clss:[k],clsNames:[c.name||k],codeAt:s.codeAt||0};
        at[s.id]=p; out.push(p);});});
    return out;
  }
  const byId=id=>list().find(p=>p.id===id)||null;
  function inClass(clsName){return list().filter(p=>p.clsNames.includes(clsName)||p.clss.includes(clsName)).sort((a,b)=>a.code.localeCompare(b.code,undefined,{numeric:true}));}
  function classes(){const D=Classroom.load(); return Object.keys(D.classes||{}).map(k=>({key:k,name:D.classes[k].name||k}));}
  function codeTaken(code,exceptId){return list().some(p=>p.code===code&&p.id!==exceptId);}
  // who already has this code: lets the editor say "MCR is Mykel in 601" and offer to add them here
  function takenErr(code,exceptId){const p=list().find(x=>x.code===code&&x.id!==exceptId);
    return {error:code+' is '+(p.named?p.name+' ':'already used ')+'in '+p.clsNames.join(' + ')+'.',taken:p};}

  const asList=c=>(Array.isArray(c)?c:[c]).filter(Boolean);
  function add({cls,clss,code,name,id}){
    code=clean(code); if(!CODE.test(code)) return {error:'Codes use letters, numbers and dashes (up to 12).'};
    if(codeTaken(code)) return takenErr(code);
    const D=Classroom.load(); const ks=asList(clss||cls).filter(k=>D.classes[k]); if(!ks.length) return {error:'Pick a class.'};
    const s={id:id||Classroom.newStudentId(),name:String(name||'').trim()||code,code,codeAt:Date.now()};
    ks.forEach(k=>{const c=D.classes[k]; c.students=c.students||[]; c.students.push(Object.assign({},s));});
    Classroom.save(D); return {ok:true,student:s};
  }
  // put a student in exactly these classes (keeps seats in classes they stay in)
  function setClasses(D,id,ks,s){
    let changed=false;
    Object.keys(D.classes).forEach(k=>{const c=D.classes[k]; c.students=c.students||[]; const has=c.students.some(x=>x.id===id), want=ks.includes(k);
      if(has&&!want){c.students=c.students.filter(x=>x.id!==id); Object.keys(D.charts||{}).forEach(ck=>{if(ck.startsWith(k+'|')){const ch=D.charts[ck]; Object.keys(ch).forEach(seat=>{if(ch[seat]===id) delete ch[seat];});}}); changed=true;}
      if(!has&&want){c.students.push(Object.assign({},s)); changed=true;}});
    return changed;
  }
  function update(id,{code,name,cls,clss}){
    const D=Classroom.load(); const copies=[];
    Object.keys(D.classes).forEach(k=>(D.classes[k].students||[]).forEach(x=>{if(x.id===id) copies.push(x);}));
    if(!copies.length) return {error:'Student not found.'};
    const s=Object.assign({},copies[0]);
    if(code!=null){const c2=clean(code); if(!CODE.test(c2)) return {error:'Codes use letters, numbers and dashes (up to 12).'};
      if(c2!==s.code){ if(codeTaken(c2,id)) return takenErr(c2,id); if(s.name===s.code) s.name=c2; s.code=c2; s.codeAt=Date.now(); }}
    if(name!=null) s.name=String(name).trim()||s.code;
    const ks=(clss||cls)?asList(clss||cls).filter(k=>D.classes[k]):null;
    if(ks&&!ks.length) return {error:'Pick at least one class.'};
    copies.forEach(x=>Object.assign(x,{code:s.code,name:s.name,codeAt:s.codeAt}));
    if(ks&&setClasses(D,id,ks,s)){s.codeAt=Date.now(); Object.keys(D.classes).forEach(k=>(D.classes[k].students||[]).forEach(x=>{if(x.id===id) x.codeAt=s.codeAt;}));}
    Classroom.save(D); return {ok:true,student:s};
  }
  function remove(id){
    const D=Classroom.load(); let hit=false;
    Object.keys(D.classes).forEach(k=>{const c=D.classes[k]; const n=(c.students||[]).length; c.students=(c.students||[]).filter(x=>x.id!==id); if(c.students.length!==n) hit=true;});
    Object.keys(D.charts||{}).forEach(k=>{const ch=D.charts[k]; Object.keys(ch).forEach(seat=>{if(ch[seat]===id) delete ch[seat];});});
    if(!hit) return {error:'Student not found.'};
    Classroom.save(D);
    const S=getJ(SCAN)||{}; S.gone=S.gone||{}; S.gone[id]=Date.now(); setJ(SCAN,S);
    return {ok:true};
  }
  // what syncs: ids, codes, class names. Never names.
  function forSync(){
    const S=getJ(SCAN)||{};
    return list().map(p=>({id:p.id,code:p.code,cls:p.clsNames.join(','),updated:p.codeAt||0}))
      .concat(Object.keys(S.gone||{}).map(id=>({id,deleted:true,updated:S.gone[id]})));
  }
  // apply the sheet's list: new students appear (named by code), newer codes and moves win, deletions apply
  function fromSync(remote){
    if(!Array.isArray(remote)) return 0;
    const D=Classroom.load(), S=getJ(SCAN)||{}, gone=S.gone||{}; let n=0;
    const where={}; Object.keys(D.classes).forEach(k=>(D.classes[k].students||[]).forEach(s=>{if(!where[s.id]) where[s.id]={k,s};}));
    const clsKey=name=>Object.keys(D.classes).find(k=>(D.classes[k].name||k)===name)||(()=>{const k=String(name).replace(/[^A-Za-z0-9]/g,'')||'c'+Date.now().toString(36); D.classes[k]={name:String(name),students:[]}; return k;})();
    remote.forEach(r=>{
      if(!r||!r.id||!/^[A-Za-z0-9_\-]{3,40}$/.test(r.id)) return;
      const up=+r.updated||0, here=where[r.id];
      if(r.deleted){ if(here&&up>=(here.s.codeAt||0)){setClasses(D,r.id,[],here.s); n++;} return; }
      if(gone[r.id]&&gone[r.id]>=up) return;
      const code=clean(r.code); if(!CODE.test(code)||!r.cls) return;
      const ks=[...new Set(String(r.cls).split(',').map(x=>x.trim()).filter(Boolean).map(clsKey))];
      if(!here){setClasses(D,r.id,ks,{id:r.id,name:code,code,codeAt:up}); n++; return;}
      if(up>(here.s.codeAt||0)){
        const name=here.s.name===here.s.code?code:here.s.name;
        Object.keys(D.classes).forEach(k=>(D.classes[k].students||[]).forEach(x=>{if(x.id===r.id) Object.assign(x,{code,name,codeAt:up});}));
        setClasses(D,r.id,ks,{id:r.id,name,code,codeAt:up});
        n++;
      }
    });
    if(n) Classroom.save(D);
    return n;
  }
  window.People={list,byId,inClass,classes,add,update,remove,forSync,fromSync,ensure,clean};
})();
