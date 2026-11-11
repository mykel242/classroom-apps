/* Probes: who needs attention. Every active IEP goal has its own cadence (n per month, quarter, grading period…);
   each window needs one score. Two views:
     Students: one card per student, neediest first, a dot per goal (● measured this window, ◐ due within 2 weeks,
               ○ red = a window just closed without a score), plus the IEP annual review countdown.
     6 weeks:  students × the next six weeks; a cell's shade = goals whose window closes that week without a score;
               ★ marks the week an annual review is due.
   Scores can come from a probe or from general-ed classwork, with an optional link to the work sample (Drive).
   Data: goals and scores in iep.v1 (same format as Home), accommodations in accom.v1, rosters in classroom.v1. */
const $=id=>document.getElementById(id);
const esc=t=>String(t==null?'':t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const {today,add,parse,diff}=IEP;
const short=s=>parse(s).toLocaleDateString(undefined,{month:'short',day:'numeric'});
const uid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const plural=(n,w,ws)=>n+' '+(n===1?w:(ws||w+'s'));
let toastT; const toast=m=>{const t=$('toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,2200);};
const loadJ=(k,def)=>{try{const v=JSON.parse(localStorage.getItem(k)); return v&&typeof v==='object'?v:def;}catch(e){return def;}};
let D,I,C; const load=()=>{D=Classroom.load(); I=IEP.load(); C=loadJ('accom.v1',{}); C.students=C.students||{};}; load();
const saveI=()=>{try{IEP.save(I)}catch(e){toast("Couldn't save.");}};
const PK='probes.prefs'; let P=loadJ(PK,{}); const savePrefs=()=>{try{localStorage.setItem(PK,JSON.stringify(P))}catch(e){}};
const classOf=sid=>Object.keys(D.classes).find(c=>(D.classes[c].students||[]).some(s=>s.id===sid))||null;
const nameAny=sid=>{const c=classOf(sid); return c?Classroom.nameOf(D,c,sid):'(removed)';};
const goalShort=(g,n)=>{const t=IEP.fill(g.text,'').replace(/^\s*(within (?:one|a|1) year,?\s*)?(the student\s*)?(will\s*)?/i,''); const m=n||80; return (g.area?g.area+': ':'')+(t.length>m?t.slice(0,m-2).replace(/\s+\S*$/,'')+'…':t);};
const calX=()=>{const c=D.calendar||null, tf=I.settings&&I.settings.trackFrom; return tf?Object.assign({start:'',end:'',periods:[]},c||{},{trackFrom:tf}):c;};
const cadence=g=>{const s=g.sched||{}; return `${s.n||1}×/${({week:'week',month:'month',period:'grading period',quarter:'quarter',year:'year'})[s.per||'month']}`;};

// ---------- status of one goal today
function goalStatus(g,t){
  const sc=IEP.schedule(g,I.data,calX(),add(t,60),t);
  const cur=sc.slots.find(s=>s.start<=t&&s.end>=t)||sc.slots.find(s=>s.start>t)||null;
  const missed=sc.slots.filter(s=>!s.filled&&s.end<t&&s.end>=add(t,-30));
  const last=I.data.filter(p=>p.goal===g.id).sort((a,b)=>a.date<b.date?1:-1)[0]||null;
  let st='open';
  if(cur&&cur.filled&&cur.start<=t) st='done';
  else if(missed.length) st='over';
  else if(cur&&cur.start<=t&&diff(t,cur.end)<=14) st='soon';
  return {st,cur,missed,last,sc};
}
function reviewInfo(sid,t){ const r=((I.profiles||{})[sid]||{}).reviewDate; if(!r) return null; const n=diff(t,r); return {date:r,days:n,level:n<0?'over':n<=7?'week':n<=30?'month':null}; }
function students(){ const t=today(), out=[];
  Object.keys(D.classes).forEach(c=>{ if(P.cls&&P.cls!=='all'&&P.cls!==c) return;
    (D.classes[c].students||[]).forEach(s=>{ const gs=Object.values(I.goals).filter(g=>g.sid===s.id&&g.status==='active');
      const rv=reviewInfo(s.id,t); if(!gs.length&&!rv) return;
      const st=gs.map(g=>({g,...goalStatus(g,t)}));
      const score=st.filter(x=>x.st==='over').length*3+st.filter(x=>x.st==='soon').length*2+(rv&&rv.level==='over'?20:rv&&rv.level==='week'?10:rv&&rv.level==='month'?5:0);
      out.push({s,cls:c,st,rv,score}); }); });
  return out.sort((a,b)=>b.score-a.score||a.s.name.localeCompare(b.s.name)); }

// ---------- views
const DOT={done:'',soon:'',over:'',open:''}; // drawn with CSS
function render(){ load(); const view=P.view==='grid'?'grid':'cards';
  const cls=P.cls||'all';
  let h=`<div class="bar"><h1 class="grow">Probes</h1>
    <div class="seg" id="vSeg"><button type="button" data-v="cards" aria-pressed="${view==='cards'}">Students</button><button type="button" data-v="grid" aria-pressed="${view==='grid'}">6 weeks</button></div></div>
    <div class="bar"><div class="seg" id="cSeg"><button type="button" data-c="all" aria-pressed="${cls==='all'}">All</button>${Object.keys(D.classes).map(c=>`<button type="button" data-c="${esc(c)}" aria-pressed="${cls===c}">${esc(D.classes[c].name)}</button>`).join('')}</div>
    <span class="grow"></span><span class="legend"><b class="d done"></b>measured <b class="d soon"></b>due ≤2 wks <b class="d over"></b>missed <b class="d open"></b>later</span></div>`;
  const list=students();
  if(!list.length) h+=`<div class="card"><b>No IEP goals yet.</b><span class="meta">Add goals under Students (paste from IEP), then they appear here.</span></div>`;
  else if(view==='cards') h+=list.map(x=>{ const rv=x.rv, acc=(C.students[x.s.id]||[]).length;
      const next=x.st.filter(y=>y.st!=='done'&&y.cur).sort((a,b)=>a.cur.end<b.cur.end?-1:1)[0];
      return `<button type="button" class="scard" data-s="${esc(x.s.id)}"><span class="top"><b>${esc(x.s.name)}</b><span class="meta">${esc(D.classes[x.cls].name)}</span>
        ${rv?`<span class="rv ${rv.level||''}">IEP review ${rv.days<0?'overdue '+(-rv.days)+'d':rv.days===0?'today':'in '+rv.days+'d'} · ${esc(short(rv.date))}</span>`:'<span class="rv none">no review date</span>'}</span>
        <span class="dots">${x.st.map(y=>`<b class="d ${y.st}" title="${esc(goalShort(y.g,60))}">${DOT[y.st]}</b>`).join('')}</span>
        <span class="meta">${next?`Next: ${esc(next.g.area||'goal')} due by ${esc(short(next.cur.end))}`:x.st.length?'All measured this window':''}${acc?' · '+plural(acc,'accommodation'):''}</span></button>`; }).join('');
  else { const t=today(); let mon=add(t,-((parse(t).getDay()+6)%7)); const weeks=[0,1,2,3,4,5].map(i=>add(mon,7*i));
    h+=`<div class="gridwrap"><table class="heat"><thead><tr><th></th><th>Missed</th>${weeks.map(w=>`<th>${esc(short(w))}</th>`).join('')}</tr></thead><tbody>`+
      list.map(x=>{ const over=x.st.filter(y=>y.st==='over').length;
        const cells=weeks.map(w=>{ const we=add(w,6); let n=0, names=[];
          x.st.forEach(y=>{ if(y.st==='done') { const nx=y.sc.slots.find(s=>s.start>t&&!s.filled); if(nx&&nx.end>=w&&nx.end<=we){n++;names.push(y.g.area||'goal');} return; }
            if(y.cur&&!y.cur.filled&&y.cur.end>=w&&y.cur.end<=we){n++;names.push(y.g.area||'goal');} });
          const star=x.rv&&x.rv.date>=w&&x.rv.date<=we;
          return `<td class="h${Math.min(3,n)}" title="${esc(names.join(', '))}">${n||''}${star?'<i>★</i>':''}</td>`; }).join('');
        return `<tr data-s="${esc(x.s.id)}"><th>${esc(x.s.name)}</th><td class="${over?'miss':''}">${over||''}${x.rv&&x.rv.level==='over'?'<i>★</i>':''}</td>${cells}</tr>`; }).join('')+
      `</tbody></table></div><p class="hint">Each number is how many goals have a window closing that week without a score yet. ★ = IEP annual review that week (or overdue). Tap a row for that student.</p>`; }
  $('view').innerHTML=h;
  $('vSeg').addEventListener('click',e=>{const b=e.target.closest('[data-v]'); if(b){P.view=b.dataset.v; savePrefs(); render();}});
  $('cSeg').addEventListener('click',e=>{const b=e.target.closest('[data-c]'); if(b){P.cls=b.dataset.c; savePrefs(); render();}});
  $('view').querySelectorAll('[data-s]').forEach(b=>b.addEventListener('click',()=>studentSheet(b.dataset.s)));
}

// ---------- one student: goals with status, review date, accommodations, record a score
function openSheet(html,wire){$('sheet').innerHTML=html;$('sheetWrap').hidden=false;$('sheet').scrollTop=0;if(wire)wire($('sheet'));}
function closeSheet(){$('sheetWrap').hidden=true;$('sheet').innerHTML='';}
$('sheetWrap').addEventListener('click',e=>{if(e.target===$('sheetWrap'))closeSheet();});
function studentSheet(sid){
  load(); const t=today(), pr=(I.profiles||{})[sid]||{}, acc=C.students[sid]||[];
  const gs=Object.values(I.goals).filter(g=>g.sid===sid&&g.status==='active').map(g=>({g,...goalStatus(g,t)}));
  const lbl={done:'Measured this window',soon:'Due soon',over:'Missed last window',open:'Later'};
  openSheet(`<h2>${esc(nameAny(sid))}</h2>
    <div class="bar" style="padding:0 6px"><label class="meta" for="rvD">IEP annual review</label><input type="date" id="rvD" value="${esc(pr.reviewDate||'')}" style="width:180px"></div>
    <div class="field"><span class="lbl">Goals</span>${gs.map(x=>`<div class="pr"><span class="t"><b class="d ${x.st}">${DOT[x.st]}</b> ${esc(goalShort(x.g,90))}
      <small>${esc(cadence(x.g))} · ${esc(lbl[x.st])}${x.cur&&x.st!=='done'?' · window ends '+esc(short(x.cur.end)):''}${x.last?' · last '+esc(short(x.last.date))+' '+x.last.pct+'%'+(x.last.src==='classwork'?' (classwork)':''):' · no scores yet'}</small></span>
      <button class="primary" data-rec="${esc(x.g.id)}">Record</button></div>`).join('')||'<div class="meta">No active goals.</div>'}</div>
    <div class="field"><span class="lbl">Accommodations</span>${acc.length?`<ul style="margin:0;padding-left:20px">${acc.map(a=>`<li>${esc(a.text)}${a.note?' <small class="meta">· '+esc(a.note)+'</small>':''}</li>`).join('')}</ul>`:'<span class="meta">None listed.</span>'}
      <a class="lnk" href="../home/">Edit goals and accommodations in Students ›</a></div>
    <div class="sticky-actions"><button class="primary" id="sDone">Done</button></div>`,
  el=>{ el.querySelector('#rvD').addEventListener('change',e=>{I=IEP.load(); const p=I.profiles[sid]=I.profiles[sid]||{}; p.reviewDate=e.target.value; p.updated=Date.now(); saveI(); toast('Review date saved');});
    el.querySelectorAll('[data-rec]').forEach(b=>b.addEventListener('click',()=>recordSheet(I.goals[b.dataset.rec],()=>studentSheet(sid))));
    el.querySelector('#sDone').addEventListener('click',()=>{closeSheet(); render();}); });
}
function recordSheet(g,after){
  const c=g.criteria||{}, tri=c.trials!==false; let correct=null, total=Math.max(1,+c.y||5), src='probe';
  openSheet(`<h2>Record · ${esc(nameAny(g.sid))}</h2><p class="meta" style="margin:0 6px">${esc(goalShort(g,120))} · ${esc(IEP.critText(c))}</p>
    <div class="field"><span class="lbl">From</span><div class="seg" id="rSrc"><button type="button" data-v="probe" aria-pressed="true">Probe</button><button type="button" data-v="classwork" aria-pressed="false">Gen-ed classwork</button></div></div>
    <div class="field"><span class="lbl">Score</span><div class="nums" id="rNums"></div></div>
    <div class="bar"><label class="meta" for="rDate">Date</label><input type="date" id="rDate" value="${today()}" max="${today()}" style="width:180px"></div>
    <input type="url" id="rLink" placeholder="Link to the work sample (Drive), optional">
    <textarea id="rNote" placeholder="Note (optional): task, supports used…"></textarea>
    <div class="sticky-actions"><button class="ghost" id="rC">Cancel</button><button class="primary" id="rS">Save</button></div>`,
  el=>{ const draw=()=>{ el.querySelector('#rNums').innerHTML=tri?`<span class="step"><button type="button" data-a="-">−</button><output>${correct==null?'–':correct}</output><button type="button" data-a="+">+</button></span> correct of
        <span class="step"><button type="button" data-a="t-">−</button><output>${total}</output><button type="button" data-a="t+">+</button></span>${correct!=null?' = '+Math.round(100*correct/total)+'%':''}`
        :`<input type="number" id="rPct" min="0" max="100" inputmode="numeric" style="width:100px"> %`; };
    draw();
    el.querySelector('#rNums').addEventListener('click',e=>{const b=e.target.closest('[data-a]'); if(!b) return; const a=b.dataset.a;
      if(a==='+') correct=Math.min(total,(correct==null?-1:correct)+1); if(a==='-') correct=Math.max(0,(correct==null?1:correct)-1);
      if(a==='t+') total=Math.min(20,total+1); if(a==='t-'){total=Math.max(1,total-1); if(correct!=null) correct=Math.min(correct,total);} draw();});
    el.querySelector('#rSrc').addEventListener('click',e=>{const b=e.target.closest('[data-v]'); if(!b) return; src=b.dataset.v; el.querySelectorAll('#rSrc button').forEach(x=>x.setAttribute('aria-pressed',x===b));});
    el.querySelector('#rC').addEventListener('click',()=>after?after():closeSheet());
    el.querySelector('#rS').addEventListener('click',()=>{ let pt=null;
      if(tri&&correct!=null) pt={pct:Math.round(100*correct/total),correct,total};
      if(!tri){ const v=el.querySelector('#rPct').value; if(v!=='') pt={pct:Math.max(0,Math.min(100,Math.round(+v)))}; }
      if(!pt){ toast('Enter a score first'); return; }
      I=IEP.load(); const link=el.querySelector('#rLink').value.trim();
      I.data.push(Object.assign({id:uid('m'),goal:g.id,sid:g.sid,date:el.querySelector('#rDate').value||today(),t:Date.now(),method:src==='classwork'?'Class Activities':((g.methods||[])[0]||''),src,note:el.querySelector('#rNote').value.trim()},link?{link}:{},pt));
      saveI(); toast('Saved'); if(after) after(); else {closeSheet(); render();} }); });
}
addEventListener('storage',()=>render());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') render();});
render();
