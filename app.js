{
const S = JSON.parse(document.getElementById('state').textContent);
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = x => x == null ? '' : (Math.round(x*10)/10).toString().replace('.', ',');
const uid = () => Math.random().toString(36).slice(2, 9);
const nowTxt = () => new Date().toLocaleString('pt-PT', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'});
const normSail = s => String(s||'').toUpperCase().replace(/POR|[\s\-–.]/g,'').replace(/^0+(?=\d)/,'');
const CODES = ['DNF','DNS','OCS','UFD','BFD','RET','DSQ','DNE','DGM','DNC','SCP','ZFP','RDG','RDGa','RDGb'];
const clubName = c => (S.clubs.find(x=>x.code===c)||{}).name || c;
const cls = id => S.classes.find(c=>c.id===id);
const stage = id => S.stages.find(s=>s.id===id);

/* ---------- motor de pontuação (Apêndice A — validado contra os ficheiros Sailwave 2025/26) ---------- */
const PEN_RACE=new Set(['DNF','DNS','OCS','UFD','BFD','DSQ','RET','DNE','DGM']), FIN_CODES=new Set(['SCP','ZFP']), NO_DISC=new Set(['DNE','DGM']);
function discardsFor(list,n){ if(!n||!list||!list.length) return 0; return list[Math.min(n,list.length)-1]||0; }
function scoreSeries(entries,races,discList,porEtapa=false){
  const N=entries.length, ids=new Set(entries), T={}, redress=[];
  entries.forEach(e=>T[e]={id:e,pts:[],codes:[]});
  /* Ranking (porEtapa): quem não tem nenhum resultado numa etapa leva DNC = atletas do ranking + 1;
     quem tem pelo menos 1 resultado na etapa e falha/não termina uma regata leva DNF = atletas da etapa + 1. */
  const naEtapa={};
  if(porEtapa) races.forEach(r=>{ const set=naEtapa[r.stage]||(naEtapa[r.stage]=new Set()); (r.results||[]).forEach(x=>{ if(ids.has(x.e)&&x.code!=='DNC') set.add(x.e); }); });
  races.forEach((r,ri)=>{
    const P=porEtapa?naEtapa[r.stage]:null;
    const res=(r.results||[]).filter(x=>ids.has(x.e)&&(!P||P.has(x.e)));
    const boats=P?P.size:new Set(res.filter(x=>x.code!=='DNC').map(x=>x.e)).size;
    const got={}; let place=0,i=0; const fin=res.filter(x=>!x.code||FIN_CODES.has(x.code));
    while(i<fin.length){ let j=i+1; while(j<fin.length&&fin[j].tie) j++;
      const avg=(place+1+place+(j-i))/2;
      for(let k=i;k<j;k++){ const x=fin[k]; if(got[x.e]) continue; got[x.e]={p:FIN_CODES.has(x.code)?avg+Math.round(.2*N):avg,c:x.code||''}; }
      place+=j-i; i=j; }
    for(const x of res){ if(got[x.e]) continue;
      if(x.code==='DNC') got[x.e]=P?{p:boats+1,c:'DNF'}:{p:N+1,c:'DNC'};
      else if(x.code==='RDG') got[x.e]={p:+x.pts||N+1,c:'RDG'};
      else if(x.code==='RDGa'||x.code==='RDGb'){ got[x.e]={p:null,c:x.code}; redress.push([x.e,ri,x.code]); }
      else got[x.e]={p:boats+1,c:x.code}; }
    for(const e of entries){ const g=got[e]||(P&&P.has(e)?{p:boats+1,c:'DNF'}:{p:N+1,c:'DNC'}); T[e].pts.push(g.p); T[e].codes.push(g.c); }
  });
  for(const [e,ri,c] of redress){ const t=T[e], pool=t.pts.filter((p,i)=>i!==ri&&p!=null&&(c==='RDGa'||i<ri));
    t.pts[ri]=pool.length?Math.round(10*pool.reduce((a,b)=>a+b,0)/pool.length)/10:N+1; }
  const nd=discardsFor(discList,races.length);
  const rows=Object.values(T).map(t=>{ const idx=t.pts.map((p,i)=>i).filter(i=>!NO_DISC.has(t.codes[i])).sort((a,b)=>t.pts[b]-t.pts[a]||a-b);
    const ds=new Set(idx.slice(0,nd)); t.disc=t.pts.map((p,i)=>ds.has(i));
    t.total=t.pts.reduce((a,b)=>a+b,0); t.nett=t.pts.reduce((a,p,i)=>a+(ds.has(i)?0:p),0);
    t.kept=t.pts.filter((p,i)=>!ds.has(i)).sort((a,b)=>a-b); return t; });
  const cmp=(a,b)=>{ if(Math.abs(a.nett-b.nett)>1e-9) return a.nett-b.nett;
    for(let i=0;i<Math.min(a.kept.length,b.kept.length);i++) if(a.kept[i]!==b.kept[i]) return a.kept[i]-b.kept[i];
    for(let i=a.pts.length-1;i>=0;i--) if(a.pts[i]!==b.pts[i]) return a.pts[i]-b.pts[i]; return 0; };
  rows.sort(cmp); rows.forEach((r,i)=>r.rank=(i&&cmp(rows[i-1],r)===0)?rows[i-1].rank:i+1);
  return {rows,discards:nd};
}
const stageOrder = id => S.stages.findIndex(s=>s.id===id);
function racesOf(clsId, stageId){
  return S.races.filter(r=>r.cls===clsId && (!stageId||r.stage===stageId)).sort((a,b)=>stageOrder(a.stage)-stageOrder(b.stage)||a.n-b.n);
}
function raceLabel(r){ const all=racesOf(r.cls); const i=all.indexOf(r); return (stage(r.stage)?.code||'')+String(i+1).padStart(2,'0'); }
function entriesWithResult(rs){ const s=new Set(); rs.forEach(r=>r.results.forEach(x=>{ if(x.e&&x.code!=='DNC') s.add(x.e); })); return s; }
function etapaTable(clsId, stageId){
  const rs=racesOf(clsId,stageId); if(!rs.length) return null;
  const ids=entriesWithResult(rs); const pres=S.present[stageId]||{};
  S.entries[clsId].forEach(e=>{ if(pres[e.id]) ids.add(e.id); });
  return {races:rs, ...scoreSeries([...ids], rs, S.rules.etapa, true)};
}
const parStages = () => S.stages.filter(st=>st.par).map(st=>st.id);
const hasPar = clsId => /^o(inf|juv)$/.test(clsId);
function rankingTable(clsId, par=false){
  const ps=parStages(); const rs=racesOf(clsId).filter(r=>!par||ps.includes(r.stage)); if(!rs.length) return null;
  const ids=entriesWithResult(rs);
  Object.entries(S.present).forEach(([stId,p])=>{ if(par&&!ps.includes(stId)) return; S.entries[clsId].forEach(e=>{ if(p[e.id]) ids.add(e.id); }); });
  return {races:rs, ...scoreSeries([...ids], rs, S.rules.ranking, true)};
}
const entryById = (clsId,id) => S.entries[clsId].find(e=>e.id===id) || {name:'?',sail:'',club:'',cats:[]};

/* ---------- estado da sessão ---------- */
const V = {route:'inicio', rk:'ca', cls:S.classes[0].id, cat:'', stage:null, hseason:0, hcls:null, role:'public', club:null, sec:'chegadas', editor:null, msg:null};
const CAP = {user:null, artifact:null, assets:null, sample:null, me:null, names:{}};
function stageStatus(st){ const rs=S.races.filter(r=>r.stage===st.id); if(!rs.length) return st.imported?'b-none':'b-none';
  return rs.every(r=>r.status==='confirmada')?'b-conf':'b-prov'; }
function stageStatusTxt(st){ const rs=S.races.filter(r=>r.stage===st.id); if(!rs.length) return st.note||'Por realizar';
  return rs.every(r=>r.status==='confirmada')?'Confirmada':'Provisória'; }
V.stage = (S.stages.find(s=>S.races.some(r=>r.stage===s.id))||S.stages[0]).id;

/* ---------- vistas públicas ---------- */
function header(){
  const items=[['inicio','Início'],['etapas','Etapas'],['ranking','Ranking'],['historico','Histórico'],['documentos','Documentos']];
  if(V.role!=='public'||CAP.gas) items.push(['clubes','Área de clubes']);
  return `<header class="top"><div class="wrap"><img src="${S.logo}" alt="ARVS"><div class="brand">Campeonato do Algarve ${esc(S.season)}<small>Associação Regional de Vela do Sul</small></div>
  <nav>${items.map(([h,t])=>`<a href="#${h}" ${V.route===h?'aria-current="page"':''}>${t}</a>`).join('')}</nav>${CAP.gas&&CAP.code&&V.role!=='public'?`<div class="sess"><span>${esc(CAP.me||'')}</span><button type="button" data-act="gassair">Terminar sessão</button></div>`:''}</div></header>`;
}
const COAST = {CVLAGOS:[.05,.40,1],CNPORTIMÃO:[.16,.50,0],ICMPORTIMÃO:[.17,.51,0],CIMAV:[.40,.62,1],GCNFARO:[.585,.72,1],GNOLHÃO:[.665,.69,0],CNTAVIRA:[.81,.56,0],ANGUADIANA:[.95,.46,1]};
function drawCoast(){
  const box=document.getElementById('coast'); if(!box) return;
  const W=box.clientWidth, H=box.clientHeight, narrow=W<620;
  const pts=[[0,.40],[.06,.47],[.12,.45],[.175,.53],[.26,.55],[.33,.6],[.42,.65],[.52,.7],[.6,.77],[.65,.76],[.7,.72],[.78,.64],[.86,.58],[.93,.51],[1,.45]].map(([x,y])=>[x*W,y*H]);
  const line=pts.map(p=>p.map(v=>v.toFixed(1)).join(',')).join(' L');
  const logos=S.logos||{};
  const dots=S.stages.map((s,i)=>{ const c=s.pos||COAST[s.club]; if(!c) return ''; const x=c[0]*W, y=c[1]*H, up=c[2]===1, lab=s.short||s.name;
    const st=stageStatus(s), fill=st==='b-conf'?'#ffffff':st==='b-prov'?'#f4c20d':'#0a4a6e', tfill=fill==='#0a4a6e'?'#fff':'#0a4a6e';
    const logo=s.club&&logos[s.club], anchor=c[0]<.12?'start':c[0]>.88?'end':'middle';
    let mark, r;
    if(logo){ r=narrow?14:28; const br=narrow?8:11, bx=x+r*.74, by=y-r*.74;
      mark=`<clipPath id="lc${i}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>
       <image href="${logo}" x="${x-r}" y="${y-r}" width="${2*r}" height="${2*r}" clip-path="url(#lc${i})" preserveAspectRatio="xMidYMid slice"/>
       <circle class="ring" cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#fff" stroke-width="2.5"/>
       <circle cx="${bx}" cy="${by}" r="${br}" fill="${fill}" stroke="#fff" stroke-width="1.5"/><text x="${bx}" y="${by+(narrow?4:4.5)}" text-anchor="middle" font-size="${narrow?11:13}" font-weight="700" fill="${tfill}" font-family="Barlow Semi Condensed,Barlow,sans-serif">${i+1}</text>`; }
    else { r=narrow?11:13;
      mark=`<circle class="ring" cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#fff" stroke-width="2"/><text x="${x}" y="${y+5}" text-anchor="middle" font-size="${narrow?13:15}" font-weight="700" fill="${tfill}" font-family="Barlow Semi Condensed,Barlow,sans-serif">${i+1}</text>`; }
    const ty=up?y-r-11:y+r+21;
    return `<a href="#etapas" data-gostage="${s.id}" class="mapstage"><title>${esc(s.name)}: ver classificações</title>${mark}
      ${narrow?'':`<text x="${x}" y="${ty}" text-anchor="${anchor}" fill="#fff" font-family="Barlow Semi Condensed,Barlow,sans-serif" font-weight="700" font-size="19">${esc(lab)}</text>`}</a>`; }).join('');
  box.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Costa do Algarve com as etapas do campeonato">
   <defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d6a96"/><stop offset="1" stop-color="#062f48"/></linearGradient></defs>
   <path d="M${line} L${W},${H} L0,${H} Z" fill="url(#sea)"/><path d="M${line}" fill="none" stroke="#f4c20d" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>
   <text x="${W-12}" y="${H-12}" text-anchor="end" fill="rgba(255,255,255,.55)" font-size="13" font-family="Barlow,sans-serif">Oceano Atlântico</text>${dots}</svg>`;
}
const coastRO = new ResizeObserver(()=>drawCoast());
const fmtAt = iso => { try{ return new Date(iso).toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}); }catch(e){ return String(iso||''); } };
const sortedNotices = f => (S.notices||[]).filter(f).sort((a,b)=>String(b.at).localeCompare(String(a.at)));
function noticeList(list, withStage){ return list.length?`<ul class="notices">${list.map(n=>`<li><div class="nt-meta">${esc(fmtAt(n.at))}${withStage?' · '+esc(n.stage?((stage(n.stage)||{}).name||''):'Geral'):''}</div><b>${esc(n.title)}</b>${n.text?`<p>${esc(n.text).replace(/\n/g,'<br>')}</p>`:''}${okUrl(n.url)?`<a href="${esc(n.url)}" target="_blank" rel="noopener">Abrir documento ↗</a>`:''}</li>`).join('')}</ul>`:'<p class="mute">Ainda não há avisos.</p>'; }
function noticeBand(){ const l=sortedNotices(()=>true).slice(0,5); if(!l.length) return '';
  return `<section class="band"><div class="wrap"><h2>Quadro de avisos</h2>${noticeList(l,true)}</div></section>`; }
function secNotices(){ const l=sortedNotices(()=>true);
  const stOpt=`<option value="">Campeonato (geral)</option>`+S.stages.map((st,i)=>`<option value="${st.id}">Etapa ${i+1} · ${esc(st.name)}</option>`).join('');
  return `<div class="card" style="margin-top:18px"><h2>Quadro de avisos</h2><p class="note">Os avisos aparecem logo na página pública, com a data e a hora em que são publicados.</p>
   <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><select id="nStage">${stOpt}</select><input id="nTitle" placeholder="Título (ex.: Aviso 1 – Alteração às Instruções de Regata)" style="min-width:18em"></div>
   <label class="f" style="margin-top:8px">Texto (opcional)<textarea id="nText" rows="3" style="width:100%"></textarea></label>
   <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:8px"><input id="nUrl" placeholder="Link de documento (opcional, https://...)" style="min-width:18em"><button class="pri" data-act="addnotice">Publicar aviso</button></div>
   ${l.length?`<div class="scroll" style="margin-top:12px"><table><thead><tr><th>Data</th><th>Etapa</th><th>Título</th><th></th></tr></thead><tbody>${l.map(n=>`<tr><td>${esc(fmtAt(n.at))}</td><td>${esc(n.stage?((stage(n.stage)||{}).name||''):'Geral')}</td><td>${esc(n.title)}</td><td><button class="sm ghost" data-act="rmnotice" data-id="${esc(n.id)}">Apagar</button></td></tr>`).join('')}</tbody></table></div>`:''}</div>`; }
function gasFootLink(){ return CAP.gas&&V.role!=='public'?` · Sessão: ${esc(CAP.me||'')} · <button type="button" class="linkbtn" data-act="gassair">Sair</button><span class="pdfst">${V.pdfStatus?' · '+esc(V.pdfStatus):''}</span>`:''; }
function loginBox(){ return ''; }
function viewLogin(){
  return `<section class="band"><div class="wrap"><h1>Área de clubes</h1><div class="card" style="max-width:440px;margin-top:14px"><h2>Entrar</h2><p class="note">Acesso reservado à ARVS e aos clubes. Peça os dados de acesso à ARVS.</p>${V.loginMsg?`<div class="msg err">${esc(V.loginMsg)}</div>`:''}
   <label class="f" style="margin-top:8px">Utilizador<input id="gasUser" autocomplete="username" autocapitalize="off"></label>
   <label class="f" style="margin-top:8px">Palavra-passe<input id="gasPass" type="password" autocomplete="current-password"></label>
   <div class="row" style="margin-top:12px"><button class="pri" type="button" data-act="gasentrar">Entrar</button></div></div></div></section>`; }
async function gasEntrar(user, pass){
  V.loginMsg=''; 
  try{ const r=JSON.parse(await gasCall('entrar', user, pass));
    if(r.ok){ r.user=String(user||'').trim().toLowerCase(); gasSessao(r); try{ sessionStorage.setItem('ca_ses',JSON.stringify(r)); }catch(e){} trazerRascunho(); V.sec=r.tipo==='juiz'?'juri':r.clube==='ARVS'?'admin':'chegadas'; render(); return true; }
    V.loginMsg='Utilizador ou palavra-passe errados.'; render();
  }catch(e){ V.loginMsg='Não foi possível entrar: '+String(e&&e.message||e); render(); }
  return false; }
function gasSessao(r){ NASC.m=null; setTimeout(loadNasc,0); CAP.user=r.user||''; CAP.code=r.token; CAP.me=r.nome; CAP.nom=r.nomeacoes||{}; if(r.tipo==='juiz'){ V.role='juiz'; V.club=null; V.sec='juri'; } else if(r.clube==='ARVS'){ V.role='admin'; V.club='ARVS'; } else { V.role='club'; V.club=r.clube; } }
/* Datas de nascimento completas: só com sessão iniciada (nascimentos.json na pasta privada do Drive).
   O estado público (estado.json) só tem o ano. Chave: licença desportiva; sem licença, 'id:'+id do inscrito. */
const NASC={m:null,busy:false};
const nascKey = e => String(e.ld||'').trim() || 'id:'+e.id;
const nascOf = e => NASC.m ? (NASC.m[String(e.ld||'').trim()] || NASC.m['id:'+e.id] || '') : '';
const fmtData = d => /^\d{4}-\d{2}-\d{2}$/.test(d||'') ? d.slice(8)+'/'+d.slice(5,7)+'/'+d.slice(0,4) : '';
async function loadNasc(){ if(NASC.busy||!CAP.code) return; NASC.busy=true;
  try{ const r=JSON.parse(await gasCall('nascimentos',CAP.code)); NASC.m=r.ok?(r.nasc||{}):{}; }catch(e){ NASC.m={}; } finally{ NASC.busy=false; render(); } }
async function saveNasc(list){
  try{ const r=JSON.parse(await gasCall('gravarNascimentos',CAP.code||'',list));
    if(r.ok){ const no=r.recusados||[]; NASC.m=NASC.m||{}; list.forEach(x=>{ if(no.includes(x.k)) return; if(x.d) NASC.m[x.k]=x.d; else delete NASC.m[x.k]; });
      V.msg=no.length?['warn','Gravado, mas '+no.length+' data(s) de nascimento não foram aceites (atletas de outro clube).']:['ok','Gravado. A data de nascimento completa só se vê com sessão iniciada; na página pública aparece só o ano.']; }
    else V.msg=['err','As datas de nascimento não foram gravadas ('+r.code+').']; }
  catch(e){ V.msg=['err','As datas de nascimento não foram gravadas: '+String(e&&e.message||e)]; }
  render(); }
function nascCell(e,ed){ const d=nascOf(e), y=birthYear(e.birth)||'';
  if(ed) return `<input class="small" type="date" data-ent="${e.id}" data-f="nasc" data-orig="${esc(d)}" value="${esc(d)}" style="width:9.5em"${NASC.m?'':' disabled title="A carregar…"'}>${!d&&y?`<div class="mute">ano ${y}</div>`:''}`;
  return d?esc(fmtData(d)):esc(y); }
function tabAtletasLeitura(clsId){ const ents=(S.entries[clsId]||[]).slice().sort(bySailClub); if(!ents.length) return '<div class="empty">Sem inscritos.</div>';
  return `<div class="scroll"><table><thead><tr><th>Vela</th><th class="stick">Atleta</th><th>Lic. desp.</th><th>Nascimento</th><th>Clube</th></tr></thead><tbody>${ents.map(e=>`<tr><td>${esc(e.sail)}</td><td class="stick">${esc(e.name)}</td><td>${esc(e.ld||'')}</td><td>${nascCell(e,false)}</td><td>${esc(e.club)}</td></tr>`).join('')}</tbody></table></div>`; }
/* ---------- Pedidos ao júri ----------
   Público: formulário de entrega (sem login) e quadro (audiências e decisão curta, só números de vela).
   Com sessão: júri nomeado (PCP/MCP) e ARVS gerem audiência e decisão; clubes veem os pedidos dos seus atletas.
   Rascunhos das decisões gravam-se sozinhos no servidor (recuperam-se noutro dispositivo). */
const PED_TIPO={protesto:'Protesto',reparacao:'Pedido de reparação',reabertura:'Pedido de reabertura de audiência',outro:'Outro pedido'};
const PED_EST={recebido:'Recebido',agendado:'Audiência marcada',decidido:'Decidido',retirado:'Retirado',invalido:'Inválido'};
const DEC_CURTA=['Improcedente','DSQ','DNE','Penalização em pontos','Reparação concedida','Reparação recusada','Advertência','Outra'];
const JURI={q:null,busy:false,full:null,fbusy:false,form:{},sent:null,sending:false,edit:{},rasc:null,use:{},timers:{}};
const juriStage = id => S.stages.find(s=>s.id===id)||{};
async function loadQuadro(force){ if(JURI.busy||(JURI.q&&!force)) return; JURI.busy=true;
  try{ const r=JSON.parse(await gasCall('quadroJuri')); JURI.q=r.ok?r:{pedidos:[],prazos:{}}; }catch(e){ JURI.q={pedidos:[],prazos:{},err:1}; } finally{ JURI.busy=false; render(); } }
async function loadPedidos(force){ if(JURI.fbusy||(JURI.full&&!force)||!CAP.code) return; JURI.fbusy=true;
  try{ const [r,d]=await Promise.all([gasCall('pedidosJuri',CAP.code).then(JSON.parse), gasCall('rascunho',CAP.code,'*').then(JSON.parse).catch(()=>({}))]);
    JURI.full=r.ok?r:{pedidos:[],prazos:{},err:r.code}; JURI.rasc=(d&&d.ok&&d.r)||{}; }
  catch(e){ JURI.full={pedidos:[],prazos:{},err:String(e&&e.message||e)}; } finally{ JURI.fbusy=false; render(); } }
const fmtDia = d => /^\d{4}-\d{2}-\d{2}/.test(d||'') ? d.slice(8,10)+'/'+d.slice(5,7) : (d||'');
const hojeISO = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
function prazosTxt(prz,stId){ const p=(prz||{})[stId]||{}, ks=Object.keys(p).sort(); if(!ks.length) return '';
  const h=p[hojeISO()]; return `<p class="note"><b>Prazo para pedidos ao júri:</b> ${h?`hoje até às ${esc(h)}`:''}${h&&ks.length>1?' · ':''}${ks.filter(k=>k!==hojeISO()).map(k=>`${esc(fmtDia(k))} até às ${esc(p[k])}`).join(' · ')}.</p>`; }
function audTxt(a){ return a&&(a.hora||a.dia)?`${esc(fmtDia(a.dia))} ${esc(a.hora||'')}${a.local?' · '+esc(a.local):''}`:'a marcar'; }

/* Quadro público (separador Etapas) */
function cardJuriPublico(st){
  if(!CAP.gas) return '';
  if(!JURI.q){ loadQuadro(); return `<div class="card"><h2>Júri · ${esc(st.name)}</h2><p class="mute">A carregar…</p></div>`; }
  const list=(JURI.q.pedidos||[]).filter(p=>p.stage===st.id).sort((a,b)=>a.n-b.n);
  const rows=list.map(p=>`<tr><td>${p.n}</td><td>${esc(PED_TIPO[p.tipo]||p.tipo)}${p.fora?' <span class="badge">fora de prazo</span>':''}</td><td>${esc(cls(p.cls)?.name||p.cls)}${p.race?' · '+esc(p.race):''}</td><td>${esc(p.de)}${p.contra.length?' × '+esc(p.contra.join(', ')):''}</td><td>${audTxt(p.aud)}</td><td>${p.dec?`<b>${esc(p.dec)}</b>`:esc(PED_EST[p.estado]||p.estado)}</td></tr>`).join('');
  return `<div class="card"><h2>Júri · ${esc(st.name)}</h2>${prazosTxt(JURI.q.prazos,st.id)}
   ${list.length?`<div class="scroll"><table><thead><tr><th>N.º</th><th>Pedido</th><th>Classe · regata</th><th>Velas</th><th>Audiência</th><th>Decisão</th></tr></thead><tbody>${rows}</tbody></table></div>`:'<p class="mute">Ainda não há pedidos ao júri nesta etapa.</p>'}
   <div class="row" style="margin-top:12px"><button class="${V.pedForm?'ghost':'pri'}" data-act="pedform">${V.pedForm?'Fechar formulário':'Entregar pedido ao júri'}</button><button class="ghost sm" data-act="quadroreload">Atualizar</button></div>
   ${V.pedForm?formPedido(st):''}${JURI.sent?`<div class="msg ok" style="margin-top:12px">${esc(JURI.sent)}</div>`:''}</div>`;
}
function formPedido(st){ const f=JURI.form, v=k=>esc(f[k]||''), C=S.classes;
  const inp=(k,lab,extra='')=>`<label class="fld"><span>${lab}</span><input data-pf="${k}" value="${v(k)}" ${extra}></label>`;
  const area=(k,lab,rows=3,extra='')=>`<label class="fld"><span>${lab}</span><textarea data-pf="${k}" rows="${rows}" ${extra}>${v(k)}</textarea></label>`;
  return `<div class="pedform" style="margin-top:14px"><h3>Pedido ao júri · ${esc(st.name)}</h3>
   <p class="note">Preencha e carregue em «Entregar». Recebe um número de pedido. O júri marca a audiência; a hora aparece neste quadro. Os nomes e contactos não ficam públicos.</p>
   <div class="grid2">
    <label class="fld"><span>Tipo de pedido *</span><select data-pf="tipo"><option value="">—</option>${Object.entries(PED_TIPO).map(([k,t])=>`<option value="${k}" ${f.tipo===k?'selected':''}>${t}</option>`).join('')}</select></label>
    <label class="fld"><span>Classe *</span><select data-pf="cls"><option value="">—</option>${C.map(c=>`<option value="${c.id}" ${f.cls===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label>
    ${inp('race','Regata (ex.: R3)','maxlength="20"')}${inp('sail','A sua vela *','maxlength="12" inputmode="numeric"')}
    ${inp('ld','A sua licença desportiva','maxlength="12" inputmode="numeric"')}${inp('nome','O seu nome *','maxlength="80"')}
    ${inp('resp','Treinador ou encarregado de educação *','maxlength="80"')}${inp('tel','Telefone do responsável','maxlength="30" inputmode="tel"')}
    ${inp('email','Email do responsável','maxlength="80" type="email"')}${inp('contra','Velas protestadas / envolvidas','maxlength="80" placeholder="ex.: 2805, 2731"')}
    ${inp('quando','Quando (hora, perna, marca)','maxlength="200"')}${inp('onde','Onde (local no campo)','maxlength="200"')}
    ${inp('regras','Regras que acha que foram infringidas','maxlength="300" placeholder="ex.: 10, 31"')}${inp('avisou','Como avisou o protestado (grito «Protesto», bandeira…)','maxlength="200"')}
   </div>
   ${area('desc','Descrição do incidente *',6,'maxlength="4000"')}${inp('testemunhas','Testemunhas (velas ou nomes)','maxlength="300"')}
   <input data-pf="site" value="" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px">
   <p class="note">* obrigatório. Indique telefone ou email do responsável.</p>
   ${JURI.ferr?`<div class="msg err">${esc(JURI.ferr)}</div>`:''}<div class="row"><button class="pri" data-act="pedenviar" ${JURI.sending?'disabled':''}>${JURI.sending?'A entregar…':'Entregar'}</button></div></div>`; }
const PED_ERR={etapa:'Etapa inválida.',classe:'Escolha a classe.',tipo:'Escolha o tipo de pedido.',vela:'A vela não está inscrita nessa classe. Confirme a vela e a classe.',licenca:'A licença não corresponde a essa vela.',campos:'Faltam campos obrigatórios (nome, responsável, telefone ou email, e a descrição com pelo menos 10 caracteres).',limite:'Limite de pedidos do dia atingido. Fale com o júri no secretariado.'};
async function enviarPedido(){ const f=Object.assign({},JURI.form,{stage:V.stage}); JURI.sending=true; JURI.sent=null; JURI.ferr=null; V.msg=null; render();
  try{ const r=JSON.parse(await gasCall('entregarPedido',f));
    if(r.ok){ JURI.form={}; V.pedForm=false; JURI.sent=`Pedido entregue: n.º ${r.n}${r.fora?' (fora do prazo; o júri decide se o aceita)':''}. Guarde este número. A audiência aparece neste quadro.`; JURI.q=null; JURI.full=null; }
    else JURI.ferr=PED_ERR[r.code]||('Não foi possível entregar ('+r.code+').'); }
  catch(e){ JURI.ferr='Não foi possível entregar: '+String(e&&e.message||e); }
  finally{ JURI.sending=false; render(); } }

/* Gestão (com sessão) */
function pedVal(p,path){ const e=JURI.edit[p.id], dr=JURI.use[p.id]&&JURI.rasc?.['ped:'+p.id]?.dados;
  if(e&&path in e) return e[path]; if(dr&&path in dr) return dr[path];
  return path.split('.').reduce((o,k)=>o?.[k],p)??''; }
function secJuriGest(stFilt){
  if(!JURI.full){ loadPedidos(); return '<p class="mute">A carregar os pedidos…</p>'; }
  if(JURI.full.err) return `<div class="msg err">Não foi possível ler os pedidos (${esc(JURI.full.err)}).</div>`;
  const sts=S.stages.filter(stFilt); if(!sts.length) return '<div class="empty">Não tem etapas atribuídas.</div>';
  if(!sts.some(s=>s.id===V.stage)) V.stage=sts[0].id;
  const st=juriStage(V.stage), list=JURI.full.pedidos.filter(p=>p.stage===st.id).sort((a,b)=>a.n-b.n);
  const pp=(JURI.full.prazos||{})[st.id]||{}, podePrazo=isAdmin()||isJuizDe(st)||(V.role==='club'&&st.club===V.club);
  return `<div class="tabs" role="group" aria-label="Etapa">${sts.map(s=>`<button class="tab" data-stage="${s.id}" aria-pressed="${s.id===st.id}">${esc(s.name)}</button>`).join('')}</div>
   <div class="card"><h2>Prazo para pedidos · ${esc(st.name)}</h2>${Object.keys(pp).length?`<p>${Object.keys(pp).sort().map(k=>`${esc(fmtDia(k))} até às <b>${esc(pp[k])}</b>`).join(' · ')}</p>`:'<p class="mute">Sem prazo marcado.</p>'}
    ${podePrazo?`<div class="row"><input type="date" id="przDia" value="${hojeISO()}"><input type="time" id="przHora"><button class="sm" data-act="przsave">Gravar prazo</button><span class="mute">Hora vazia apaga o prazo desse dia.</span></div>`:''}</div>
   ${list.length?list.map(p=>cardPedido(p)).join(''):'<div class="empty">Sem pedidos nesta etapa.</div>'}
   <div class="row" style="margin-top:10px"><button class="ghost sm" data-act="pedreload">Atualizar</button></div>`; }
function cardPedido(p){ const ed=p.podeDecidir, v=k=>esc(pedVal(p,k)), r=JURI.rasc?.['ped:'+p.id];
  const fld=(k,lab,extra='')=>`<label class="fld"><span>${lab}</span><input data-ped="${p.id}" data-f="${k}" value="${v(k)}" ${extra}></label>`;
  const area=(k,lab)=>`<label class="fld"><span>${lab}</span><textarea data-ped="${p.id}" data-f="${k}" rows="4" maxlength="4000">${v(k)}</textarea></label>`;
  const c=p.contacto;
  return `<div class="card pedcard"><h3>N.º ${p.n} · ${esc(PED_TIPO[p.tipo]||p.tipo)} · ${esc(cls(p.cls)?.name||p.cls)}${p.race?' · '+esc(p.race):''} ${p.fora?'<span class="badge">fora de prazo</span>':''}</h3>
   <p class="note">${esc(p.de.sail)} ${esc(p.de.name)} (${esc(p.de.club)})${p.contra.length?' × '+p.contra.map(x=>esc(x.sail)+(x.club?' ('+esc(x.club)+')':'')).join(', '):''} · entregue ${esc(fmtDia(p.at))} ${esc(String(p.at).slice(11,16))} · <b>${esc(PED_EST[p.estado]||p.estado)}</b>${p.aud?.hora?' · audiência '+audTxt(p.aud):''}</p>
   <details><summary>Pedido</summary><p style="white-space:pre-wrap">${esc(p.desc)}</p>
    <p class="note">Quando: ${esc(p.quando||'—')} · Onde: ${esc(p.onde||'—')} · Regras: ${esc(p.regras||'—')} · Aviso: ${esc(p.avisou||'—')} · Testemunhas: ${esc(p.testemunhas||'—')}</p>
    ${c?`<p class="note">Responsável: ${esc(c.resp)} · ${esc(c.tel||'')} ${esc(c.email||'')} · Atleta: ${esc(c.nome)}</p>`:''}</details>
   ${!ed&&p.dec&&p.estado==='decidido'?`<details><summary>Decisão</summary><p><b>${esc(p.dec.curta)}</b> ${esc(p.dec.velas||'')} ${esc(p.dec.regatas||'')}</p><p style="white-space:pre-wrap">${esc(p.dec.factos||'')}\n\n${esc(p.dec.conclusoes||'')}\n\n${esc(p.dec.texto||'')}</p></details>`:''}
   ${ed?`${r&&!JURI.use[p.id]&&!JURI.edit[p.id]?`<div class="msg warn">Tem um rascunho de ${esc(r.at)}. <button class="sm" data-act="rascusar" data-id="${p.id}">Recuperar</button> <button class="sm ghost" data-act="rascdel" data-id="${p.id}">Descartar</button></div>`:''}
    <details ${JURI.edit[p.id]||JURI.use[p.id]?'open':''}><summary>Audiência e decisão</summary><div class="grid2">
     <label class="fld"><span>Dia</span><input type="date" data-ped="${p.id}" data-f="aud.dia" value="${v('aud.dia')}"></label>
     <label class="fld"><span>Hora</span><input type="time" data-ped="${p.id}" data-f="aud.hora" value="${v('aud.hora')}"></label>
     ${fld('aud.local','Local','maxlength="80"')}
     <label class="fld"><span>Estado</span><select data-ped="${p.id}" data-f="estado">${Object.entries(PED_EST).map(([k,t])=>`<option value="${k}" ${pedVal(p,'estado')===k?'selected':''}>${t}</option>`).join('')}</select></label>
     <label class="fld"><span>Decisão (pública)</span><select data-ped="${p.id}" data-f="dec.curta"><option value="">—</option>${DEC_CURTA.map(k=>`<option ${pedVal(p,'dec.curta')===k?'selected':''}>${k}</option>`).join('')}</select></label>
     ${fld('dec.velas','Velas afetadas (pública)','maxlength="80"')}${fld('dec.regatas','Regatas afetadas (pública)','maxlength="60"')}${fld('dec.juri','Júri (nomes)','maxlength="200"')}</div>
     ${aplEditor(p)}
     ${area('dec.factos','Factos apurados')}${area('dec.conclusoes','Conclusões e regras aplicáveis')}${area('dec.texto','Decisão completa')}
     <p class="note">No quadro público aparecem só a decisão, as velas e as regatas. O resto fica para as partes, o júri e a ARVS. Os rascunhos gravam-se sozinhos.</p>
     <div class="row"><button class="pri" data-act="pedsave" data-id="${p.id}">Gravar</button></div></details>`:''}</div>`; }
const APL_COD={DSQ:'DSQ · desclassificado',DNE:'DNE · desclassificado (não descartável)',DGM:'DGM · desclassificado por má conduta',SCP:'SCP · penalização 20%',ZFP:'ZFP · penalização 20%',RDG:'RDG · reparação (pontos fixos)',RDGa:'RDGa · reparação (média de todas as regatas)',RDGb:'RDGb · reparação (média das regatas anteriores)','':'Repor (tirar código)'};
function aplLista(p){ const v=pedVal(p,'dec.aplicar'); return Array.isArray(v)?v:[]; }
function aplEditor(p){ const L=aplLista(p), rs=S.races.filter(r=>r.stage===p.stage&&r.cls===p.cls).sort((a,b)=>a.n-b.n), ents=(S.entries[p.cls]||[]).slice().sort(bySailClub);
  const row=(x,i)=>`<div class="row" style="margin:4px 0">
    <select data-apl="${p.id}" data-i="${i}" data-k="race" aria-label="Regata"><option value="">Regata</option>${rs.map(r=>`<option value="${r.id}" ${x.race===r.id?'selected':''}>R${r.n}</option>`).join('')}</select>
    <select data-apl="${p.id}" data-i="${i}" data-k="e" aria-label="Atleta"><option value="">Atleta</option>${ents.map(e=>`<option value="${e.id}" ${x.e===e.id?'selected':''}>${esc(e.sail)} ${esc(e.name)}</option>`).join('')}</select>
    <select data-apl="${p.id}" data-i="${i}" data-k="code" aria-label="Código">${Object.entries(APL_COD).map(([k,t])=>`<option value="${k}" ${(x.code??'DSQ')===k?'selected':''}>${t}</option>`).join('')}</select>
    ${x.code==='RDG'?`<input class="small" data-apl="${p.id}" data-i="${i}" data-k="pts" value="${esc(x.pts||'')}" inputmode="decimal" placeholder="pontos">`:''}
    <button class="sm ghost" data-act="apldel" data-id="${p.id}" data-i="${i}">Tirar</button></div>`;
  const ap=(p.aplicado||[]).length;
  return `<div class="card" style="margin:10px 0;background:var(--soft)"><h3 style="margin-top:0">Alterar as classificações</h3>
   <p class="note">Aplica-se quando o estado é «Decidido» e carrega em «Gravar». Se mudar a decisão, a alteração anterior é desfeita. ${rs.length?'':'Ainda não há regatas desta classe nesta etapa.'}</p>
   ${L.map(row).join('')}<button class="sm" data-act="apladd" data-id="${p.id}">+ Acrescentar linha</button>
   ${ap?`<p class="note" style="margin-top:8px">Já aplicado às classificações: ${ap} linha(s).</p>`:''}</div>`; }
function aplSet(id,fn){ const p=JURI.full.pedidos.find(x=>x.id===id); const L=aplLista(p).map(x=>Object.assign({},x)); fn(L); (JURI.edit[id]=JURI.edit[id]||{})['dec.aplicar']=L; rascAgendar(id); }
document.addEventListener('change', ev=>{ const t=ev.target; if(!t.dataset||!t.dataset.apl) return; aplSet(t.dataset.apl,L=>{ const x=L[+t.dataset.i]; if(x) x[t.dataset.k]=t.value; }); if(t.dataset.k==='code') render(); });
function pedCampos(id){ const e=Object.assign({},(JURI.use[id]&&JURI.rasc?.['ped:'+id]?.dados)||{},JURI.edit[id]||{}), p=JURI.full.pedidos.find(x=>x.id===id), g=k=>k in e?e[k]:pedVal(p,k);
  const ap=g('dec.aplicar'); return {aplicar:Array.isArray(ap)?ap:[],aud:{dia:g('aud.dia'),hora:g('aud.hora'),local:g('aud.local')},estado:g('estado'),dec:{curta:g('dec.curta'),velas:g('dec.velas'),regatas:g('dec.regatas'),juri:g('dec.juri'),factos:g('dec.factos'),conclusoes:g('dec.conclusoes'),texto:g('dec.texto')}}; }
function rascAgendar(id){ clearTimeout(JURI.timers[id]); JURI.timers[id]=setTimeout(()=>rascGravar(id),4000); }
async function rascGravar(id){ clearTimeout(JURI.timers[id]); delete JURI.timers[id]; const d=Object.assign({},(JURI.use[id]&&JURI.rasc?.['ped:'+id]?.dados)||{},JURI.edit[id]||{});
  if(!CAP.code||!Object.keys(d).length) return; try{ await gasCall('rascunho',CAP.code,'ped:'+id,d); JURI.rasc=JURI.rasc||{}; JURI.rasc['ped:'+id]={at:nowTxt(),dados:d}; JURI.use[id]=true; }catch(e){} }
async function rascFlushAll(){ await Promise.all(Object.keys(JURI.timers).map(id=>rascGravar(id))); }
async function pedGravar(id){ V.msg=['warn','A gravar…']; render();
  try{ const r=JSON.parse(await gasCall('gravarPedido',CAP.code||'',id,pedCampos(id)));
    if(r.ok){ clearTimeout(JURI.timers[id]); delete JURI.timers[id]; delete JURI.edit[id]; delete JURI.use[id]; try{ await gasCall('rascunho',CAP.code,'ped:'+id,null); }catch(e){} if(JURI.rasc) delete JURI.rasc['ped:'+id];
      const i=JURI.full.pedidos.findIndex(x=>x.id===id); JURI.full.pedidos[i]=Object.assign(r.pedido,{podeDecidir:true}); JURI.q=null; V.msg=['ok','Pedido gravado. O quadro público mostra a audiência e a decisão curta.'+(r.aplicado?' Classificações alteradas: '+r.aplicado:'')]; if(r.aplicado) await recarregarEstado(); }
    else V.msg=['err',r.code==='denied'?'Sem permissão para decidir este pedido (só PCP/MCP da etapa e ARVS).':'Não foi possível gravar ('+r.code+').']; }
  catch(e){ V.msg=['err','Não foi possível gravar: '+String(e&&e.message||e)]; } render(); }
async function recarregarEstado(){ try{ const t=await fetch(GAS.api+'?api=estado',{credentials:'omit',cache:'no-store'}).then(r=>r.text()); const N=JSON.parse(t); Object.keys(S).forEach(k=>delete S[k]); Object.assign(S,N); }catch(e){} }
async function prazoGravar(){ const dia=($('#przDia')||{}).value||'', hora=($('#przHora')||{}).value||'';
  try{ const r=JSON.parse(await gasCall('gravarPrazo',CAP.code||'',V.stage,dia,hora)); if(r.ok){ JURI.full.prazos=r.prazos; JURI.q=null; V.msg=['ok','Prazo gravado.']; } else V.msg=['err','Prazo não gravado ('+r.code+').']; }
  catch(e){ V.msg=['err','Prazo não gravado: '+String(e&&e.message||e)]; } render(); }
document.addEventListener('input', ev=>{ const t=ev.target;
  if(t.dataset&&t.dataset.pf){ JURI.form[t.dataset.pf]=t.value; return; }
  if(t.dataset&&t.dataset.ped){ const id=t.dataset.ped; (JURI.edit[id]=JURI.edit[id]||{})[t.dataset.f]=t.value; rascAgendar(id); } });
function viewInicio(){
  const last=(S.log||[]).slice(-6).reverse();
  return `<section class="hero band"><div class="wrap"><h1>Campeonato do Algarve de Vela Ligeira ${esc(S.season)}</h1>
   <p>Sete etapas, de Lagos a Vila Real de Santo António. Classificações publicadas no fim de cada regata, primeiro como provisórias e confirmadas no fim do dia.</p>
   <div class="coast" id="coast"></div></div></section>${regBand()}${noticeBand()}
  <section class="band"><div class="wrap"><h2>Calendário</h2><div class="stages">${S.stages.map((s,i)=>`<a class="stage" href="#etapas" data-gostage="${s.id}"><b>${i+1}. ${esc(s.name)}</b>
   <div class="meta">${esc(clubName(s.club)||'Clube a definir')}</div><div class="meta">${esc(s.dates||'Datas a definir')}</div>
   <div class="row" style="margin-top:6px"><span class="badge ${stageStatus(s)}">${esc(stageStatusTxt(s))}</span>${s.par?'<span class="badge b-par">PAR Optimist</span>':''}</div><span class="go">${S.races.some(r=>r.stage===s.id)?'Ver classificações →':'Ver etapa →'}</span></a>`).join('')}</div>
   <div class="grid2" style="margin-top:26px"><div><h2>Últimas atualizações</h2>${last.length?`<ul class="log">${last.map(l=>`<li><b>${esc(l.at)}</b> · ${esc(l.txt)}</li>`).join('')}</ul>`:'<p class="mute">Ainda não há resultados publicados nesta época.</p>'}</div>
   <div><h2>Classes</h2><p>${S.classes.map(c=>`<a href="#ranking" data-gocls="${c.id}">${esc(c.name)}</a>`).join(' · ')}</p><p class="note">Pontuação pelo Apêndice A das Regras de Regata à Vela. Etapa: ${descTxt(S.rules.etapa)}. Ranking: ${descTxt(S.rules.ranking)}.</p></div></div></div></section>`;
}
function regBand(){ const w=S.wix||{}, a=okUrl(w.indUrl), b=okUrl(w.teamUrl); if(!a&&!b) return '';
  return `<section class="band regband"><div class="wrap"><div><h2>Inscrições ${esc(S.season)}</h2><p>A inscrição faz-se uma vez e vale para a época toda. Atletas novos podem inscrever-se a qualquer momento.</p></div>
   <div class="row">${a?`<a class="btnlink pri" href="${esc(w.indUrl)}" target="_blank" rel="noopener">Inscrição individual ↗</a>`:''}${b?`<a class="btnlink" href="${esc(w.teamUrl)}" target="_blank" rel="noopener">Inscrição de equipa (clubes) ↗</a>`:''}</div></div></section>`; }
function descTxt(list){ const f=list.findIndex(x=>x>0); if(f<0) return 'sem descartes'; const max=Math.max(...list);
  if(max===1) return `1 descarte a partir de ${f+1} regatas`; return `1 descarte a partir de ${f+1} regatas, até ${max}`; }
function clsTabs(cur, attr='data-cls', list=S.classes){ return `<div class="tabs" role="group" aria-label="Classe">${list.map(c=>`<button class="tab" ${attr}="${c.id}" aria-pressed="${c.id===cur}">${esc(c.name)}</button>`).join('')}</div>`; }
function catChips(clsId){ const c=cls(clsId); if(!c?.cats?.length) return ''; return `<div class="tabs" role="group" aria-label="Categoria"><button class="chip" data-cat="" aria-pressed="${!V.cat}">Geral</button>${c.cats.map(k=>`<button class="chip" data-cat="${k}" aria-pressed="${V.cat===k}">${k}</button>`).join('')}</div>`; }
/* Categorias por idade: contam os anos que o atleta faz no ano em que a etapa se realiza.
   No ranking conta o ano da etapa mais recente. Sem ano de nascimento, usa as categorias marcadas à mão. */
const AGE_CATS={SUB11:{max:10},SUB16:{max:15},MASTER:{min:40}};
const yearIn = t => { const m=String(t||'').match(/(20\d\d)/); return m?+m[1]:null; };
function stageYear(st){ if(!st) return null; const i=S.stages.indexOf(st);
  for(let k=i;k>=0;k--){ const y=yearIn(S.stages[k].dates); if(y) return y; }
  for(let k=i+1;k<S.stages.length;k++){ const y=yearIn(S.stages[k].dates); if(y) return y; }
  return +String(S.season).slice(0,4)||new Date().getFullYear(); }
function entCats(clsId,e,year){ const c=e.cats||[], by=birthYear(e.birth); if(!by||!year) return c;
  const age=year-by, out=c.filter(k=>!AGE_CATS[k]);
  (cls(clsId)?.cats||[]).forEach(k=>{ const r=AGE_CATS[k]; if(r&&(r.max==null||age<=r.max)&&(r.min==null||age>=r.min)) out.push(k); });
  return out; }
const tableYear = T => stageYear(stage(T.races[T.races.length-1]?.stage));
const refYear = () => { const done=S.stages.filter(st=>S.races.some(r=>r.stage===st.id)); return stageYear(done[done.length-1]||S.stages[0])||new Date().getFullYear(); };
function resultTable(clsId, T, labelFn){
  let rows=T.rows; const ent=id=>entryById(clsId,id), yr=tableYear(T), ecats=id=>entCats(clsId,ent(id),yr), one=T.races.every(r=>r.stage===T.races[0]?.stage)?T.races[0]?.stage:null;
  if(V.cat) rows=rows.filter(r=>ecats(r.id).includes(V.cat));
  if(!rows.length) return '<div class="empty">Ninguém nesta categoria.</div>';
  const heads=T.races.map(r=>`<th class="n" title="${esc(stage(r.stage)?.name)} · regata ${r.n}${r.status!=='confirmada'?' · provisória':''}">${esc(labelFn(r))}${r.status!=='confirmada'?'*':''}</th>`).join('');
  return `<div class="scroll"><table><thead><tr><th class="n">${V.cat?'Cat.':'Pos.'}</th>${V.cat?'<th class="n">Geral</th>':''}<th class="stick">Atleta</th><th>Vela</th><th>Clube</th><th>Cat.</th>${heads}<th class="n">Total</th><th class="n">Líq.</th></tr></thead><tbody>
   ${rows.map((r,i)=>{ const e=ent(r.id); return `<tr class="${r.rank<=3&&!V.cat?'top3':''}"><td class="n pos">${V.cat?i+1:r.rank}</td>${V.cat?`<td class="n">${r.rank}</td>`:''}<td class="stick big">${esc(e.name)}</td><td>${esc(sailAt(e,one))}</td><td>${esc(e.club)}</td><td>${esc(ecats(r.id).join(' · '))}</td>
     ${r.pts.map((p,k)=>`<td class="r ${r.disc[k]?'d':''}">${r.disc[k]?'('+fmt(p)+')':fmt(p)}${r.codes[k]?`<span class="c">${esc(r.codes[k])}</span>`:''}</td>`).join('')}<td class="n">${fmt(r.total)}</td><td class="n big">${fmt(r.nett)}</td></tr>`; }).join('')}
   </tbody></table></div>`;
}

/* ---------- PDF ---------- */
function pdfBtn(meta){ V.pdf=meta; if(CAP.downloads) return `<button class="sm pdfbtn" data-act="pdf" type="button">Descarregar PDF</button>`;
  const id=(S.pdfFiles||{})[pdfName(meta.file)];
  if(id&&/^[\w-]+$/.test(id)) return `<a class="pdflink" href="https://drive.google.com/file/d/${id}/view" target="_blank" rel="noopener">Abrir PDF ↗</a>`;
  return /^https:\/\//.test(S.pdfLink||'')?`<a class="pdflink" href="${esc(S.pdfLink)}" target="_blank" rel="noopener">PDF das classificações ↗</a>`:''; }
let PDFJS=null;
function loadScript(urls){ return new Promise((res,rej)=>{ let i=0; const next=()=>{ if(i>=urls.length) return rej(new Error('load')); const sc=document.createElement('script'); sc.src=urls[i++]; sc.onload=()=>res(); sc.onerror=()=>{ sc.remove(); next(); }; document.head.appendChild(sc); }; next(); }); }
function pdfLib(){ if(!PDFJS) PDFJS=(async()=>{
    if(!window.jspdf?.jsPDF) await loadScript(['https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js','https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js']);
    if(!window.jspdf.jsPDF.API.autoTable) await loadScript(['https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js','https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js']);
    return window.jspdf.jsPDF; })().catch(e=>{ PDFJS=null; throw e; });
  return PDFJS; }
const cellTxt = (c,sep=' ') => [...c.childNodes].map(n=>n.textContent.trim()).filter(Boolean).join(sep);
const pdfName = t => t.normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^A-Za-z0-9]+/g,'_').replace(/^_|_$/g,'')+'.pdf';
function tableData(table){
  const hc=[...table.tHead.rows[0].cells], head=hc.map(c=>cellTxt(c)), num=hc.map(c=>c.classList.contains('n'));
  const wide=head.length>11; return {head,num,body:[...table.tBodies[0].rows].map(r=>[...r.cells].map(c=>cellTxt(c,wide?'\n':' ')))};
}
function htmlTable(html){ const t=document.createElement('template'); t.innerHTML=html; return t.content.querySelector('table'); }
function buildPdf(jsPDF,M,{head,num,body}){
  const nc=head.length, wide=nc>11, nameIdx=head.findIndex(h=>h==='Atleta'||h==='Embarcação');
  const FIX={'Pos.':8,'Vela':16,'Clube':24,'Cat.':13,'Total':12,'Líq.':12,'Skipper':30,'Pontos':12,'Líquido':12};
  const fixed=head.reduce((a,h,i)=>a+(i===nameIdx?40:(FIX[h]||0)),0), nr=head.filter((h,i)=>i!==nameIdx&&!FIX[h]).length;
  const big=wide&&nr&&(297-24-fixed)/nr<6.5;
  const doc=new jsPDF({orientation:wide?'landscape':'portrait',unit:'mm',format:big?'a3':'a4'});
  const W=doc.internal.pageSize.getWidth(), H=doc.internal.pageSize.getHeight();
  const rw=nr?Math.min(14,(W-24-fixed)/nr):0;
  try{ doc.addImage(S.logo,'PNG',12,8,24,14); }catch(e){}
  doc.setFont('helvetica','bold'); doc.setFontSize(13); doc.setTextColor(10,74,110); doc.text(`Campeonato do Algarve ${M.season||S.season}`,40,12.5);
  doc.setFontSize(11.5); doc.setTextColor(12,31,46); doc.text(M.title,40,18.5);
  doc.setFont('helvetica','normal'); doc.setFontSize(8.5); doc.setTextColor(90,107,120); doc.text(doc.splitTextToSize(M.sub,W-52),40,23.5);
  doc.autoTable({head:[head],body,startY:31,margin:{left:12,right:12,bottom:14},theme:'grid',
    styles:{font:'helvetica',fontSize:big?6.5:nc>24?6:nc>16?6.5:wide?7.2:8.5,cellPadding:wide?.8:1.3,lineColor:[217,226,232],lineWidth:.15,textColor:[12,31,46],overflow:'linebreak',valign:'middle'},
    headStyles:{fillColor:[10,74,110],textColor:255,fontStyle:'bold'},
    alternateRowStyles:{fillColor:[241,245,248]},
    columnStyles:Object.fromEntries(head.map((h,i)=>[i,{halign:num[i]?'right':'left',cellWidth:!wide?(i===nameIdx?'auto':'wrap'):i===nameIdx?'auto':(FIX[h]||rw)}])),
    didParseCell:d=>{ if(d.section==='head'&&num[d.column.index]) d.cell.styles.halign='right';
      if(d.section!=='body') return; const t=String(d.cell.raw||'');
      if(d.column.index===nameIdx||d.column.index===nc-1) d.cell.styles.fontStyle='bold';
      if(t.startsWith('(')) d.cell.styles.textColor=[140,150,160]; }});
  const n=doc.internal.getNumberOfPages(), when=new Date().toLocaleString('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  for(let i=1;i<=n;i++){ doc.setPage(i); doc.setFontSize(7.5); doc.setTextColor(90,107,120);
    doc.text(`Associação Regional de Vela do Sul · Campeonato do Algarve ${M.season||S.season} · gerado em ${when}`,12,H-7); doc.text(`Página ${i} de ${n}`,W-12,H-7,{align:'right'}); }
  return doc;
}
function btnDone(btn,label){ return t=>{ btn.textContent=t; setTimeout(()=>{ btn.textContent=label; btn.disabled=false; },3000); }; }
async function makePdf(btn){
  const M=V.pdf, table=document.querySelector('main table'); if(!M||!table||!CAP.downloads) return;
  const label=btn.textContent, done=btnDone(btn,label); btn.disabled=true; btn.textContent='A preparar…';
  let doc; try{ doc=buildPdf(await pdfLib(),M,tableData(table)); }catch(e){ console.log('pdf',e); return done('Sem ligação. Tente de novo.'); }
  try{ await CAP.downloads.save({filename:pdfName(M.file),data:doc.output('blob')}); done('Descarregado'); }
  catch(e){ done(e?.code==='declined'?label:'Não foi possível descarregar'); }
}
/* zip sem compressão (PDF já vem comprimido) */
const CRCT=(()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function crc32(b){ let c=~0; for(let i=0;i<b.length;i++) c=CRCT[(c^b[i])&255]^(c>>>8); return (~c)>>>0; }
function zipStore(files){
  const enc=new TextEncoder(), parts=[], central=[]; let off=0;
  for(const f of files){ const nm=enc.encode(f.name), crc=crc32(f.data), sz=f.data.length;
    const h=new DataView(new ArrayBuffer(30)); h.setUint32(0,0x04034b50,true); h.setUint16(4,20,true); h.setUint16(6,0x0800,true); h.setUint16(12,0x21,true); h.setUint32(14,crc,true); h.setUint32(18,sz,true); h.setUint32(22,sz,true); h.setUint16(26,nm.length,true);
    parts.push(new Uint8Array(h.buffer),nm,f.data);
    const c=new DataView(new ArrayBuffer(46)); c.setUint32(0,0x02014b50,true); c.setUint16(4,20,true); c.setUint16(6,20,true); c.setUint16(8,0x0800,true); c.setUint16(14,0x21,true); c.setUint32(16,crc,true); c.setUint32(20,sz,true); c.setUint32(24,sz,true); c.setUint16(28,nm.length,true); c.setUint32(42,off,true);
    central.push(new Uint8Array(c.buffer),nm); off+=30+nm.length+sz; }
  const cs=central.reduce((a,b)=>a+b.length,0), e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true); e.setUint16(8,files.length,true); e.setUint16(10,files.length,true); e.setUint32(12,cs,true); e.setUint32(16,off,true);
  return new Blob([...parts,...central,new Uint8Array(e.buffer)]);
}
/* PDFs públicos: gerados por quem edita, guardados como ficheiros da página */
function fnv(str){ let h=0x811c9dc5; for(let i=0;i<str.length;i++){ h^=str.charCodeAt(i); h=Math.imul(h,0x01000193); } return (h>>>0).toString(16); }
function pdfJobs(){
  const keep={route:V.route,rk:V.rk,stage:V.stage,cls:V.cls,cat:V.cat,hseason:V.hseason,hcls:V.hcls,pdf:V.pdf,dl:CAP.downloads}, jobs=[];
  const grab=fn=>{ V.pdf=null; const html=fn(); const tb=V.pdf&&htmlTable(html); if(tb&&V.pdf) jobs.push({M:V.pdf,data:tableData(tb)}); };
  CAP.downloads=CAP.downloads||{};
  try{
    for(const c of S.classes) for(const k of ['',...(c.cats||[])]){ V.cls=c.id; V.cat=k;
      for(const st of S.stages) if(S.races.some(r=>r.stage===st.id&&r.cls===c.id)){ V.stage=st.id; grab(viewEtapas); }
      if(S.races.some(r=>r.cls===c.id)){ V.rk='ca'; grab(viewRanking); if(hasPar(c.id)&&S.races.some(r=>r.cls===c.id&&parStages().includes(r.stage))){ V.rk='par'; grab(viewRanking); } V.rk='ca'; } }
    V.cat='';
    S.history.forEach((H,hi)=>{ V.hseason=hi; [...H.classes,...(H.orc||[])].forEach(x=>{ V.hcls=x.id; grab(viewHistorico); }); });
  } finally { CAP.downloads=keep.dl; Object.assign(V,{route:keep.route,rk:keep.rk,stage:keep.stage,cls:keep.cls,cat:keep.cat,hseason:keep.hseason,hcls:keep.hcls,pdf:keep.pdf}); }
  jobs.forEach(j=>j.sig=fnv(JSON.stringify([j.M.title,j.M.sub,j.data.head,j.data.body])));
  return jobs;
}
function pdfPath(M){ const season=S.season.replace('/','-'), [t,a,b]=M.key.split(':');
  if(t==='et'){ const st=stage(a), si=S.stages.indexOf(st)+1; return `${season}/Etapa ${si} - ${st.name}/${pdfName(M.file)}`; }
  if(t==='rk') return `${season}/Ranking/${pdfName(M.file)}`;
  if(t==='rkpar') return `${season}/Ranking PAR/${pdfName(M.file)}`;
  return `${a.replace('/','-')}/${pdfName(M.file)}`; }
if(window.__CA_EXPORT) window.__caExport=async()=>{ const jsPDF=await pdfLib(); return pdfJobs().map(j=>{ const u=new Uint8Array(buildPdf(jsPDF,j.M,j.data).output('arraybuffer')); let b=''; for(let i=0;i<u.length;i+=8192) b+=String.fromCharCode(...u.subarray(i,i+8192)); return {path:pdfPath(j.M),sig:j.sig,b64:btoa(b)}; }); };
/* PDFs no Drive: quem tem sessão gera no navegador e o Apps Script guarda na pasta pública (só os que mudaram) */
function u8b64(u){ let b=''; for(let i=0;i<u.length;i+=8192) b+=String.fromCharCode(...u.subarray(i,i+8192)); return btoa(b); }
let pdfTimer=null, pdfBusy=false, pdfAgain=false;
function pdfStatus(t){ V.pdfStatus=t; document.querySelectorAll('.pdfst').forEach(el=>el.textContent=t?' · '+t:''); }
function agendarPdfs(){ if(!CAP.gas||!CAP.code) return; clearTimeout(pdfTimer); pdfTimer=setTimeout(()=>publicarPdfsDrive(),4000); }
async function publicarPdfsDrive(){
  if(!CAP.gas||!CAP.code) return; if(pdfBusy){ pdfAgain=true; return; } pdfBusy=true; pdfStatus('A atualizar os PDFs no Drive…');
  try{
    const r=JSON.parse(await gasCall('pdfsAssinaturas',CAP.code)); if(!r.ok) throw new Error(r.code);
    const jobs=pdfJobs().map(j=>Object.assign(j,{path:pdfPath(j.M)})).filter(j=>r.sigs[j.path]!==j.sig);
    if(!jobs.length){ pdfStatus('Os PDFs no Drive já estão atualizados.'); return; }
    const jsPDF=await pdfLib(); let n=0, err=[];
    for(let i=0;i<jobs.length;i+=6){
      const lote=jobs.slice(i,i+6).map(j=>({path:j.path,sig:j.sig,b64:u8b64(new Uint8Array(buildPdf(jsPDF,j.M,j.data).output('arraybuffer')))}));
      const q=JSON.parse(await gasCall('publicarPdfs',lote,CAP.code)); if(!q.ok) throw new Error(q.code);
      n+=q.feitos; err=err.concat(q.erros||[]); pdfStatus(`A atualizar os PDFs no Drive… ${n} de ${jobs.length}`); }
    pdfStatus(err.length?`PDFs atualizados: ${n}. Falharam ${err.length}.`:`PDFs no Drive atualizados (${n}).`); if(err.length) console.log('pdfs',err);
  }catch(e){ pdfStatus('Não foi possível atualizar os PDFs no Drive ('+String(e&&e.message||e)+').'); }
  finally{ pdfBusy=false; if(pdfAgain){ pdfAgain=false; agendarPdfs(); } }
}
async function exportZip(btn){
  const st=stage($('#pdfStage').value), withRk=$('#pdfRank').checked; if(!st||!CAP.downloads) return;
  const label=btn.textContent, done=btnDone(btn,label); btn.disabled=true; btn.textContent='A gerar PDFs…';
  const keep={cls:V.cls,cat:V.cat}, files=[]; const si=S.stages.indexOf(st)+1;
  try{
    const jsPDF=await pdfLib();
    for(const c of S.classes){
      const cats=['',...(c.cats||[])]; V.cls=c.id;
      const T=etapaTable(c.id,st.id);
      if(T) for(const k of cats){ V.cat=k; const tb=htmlTable(resultTable(c.id,T,r=>'R'+r.n)); if(!tb) continue;
        const M={title:`Etapa ${si} · ${st.name} · ${c.name}${k?' · '+k:''}`,sub:`${clubName(st.club)||'Clube a definir'} · ${st.dates||'datas a definir'} · Classificação ${stageStatusTxt(st).toLowerCase()} · ${T.races.length} regatas · ${T.discards} descarte(s)`,file:`Etapa ${si} ${st.name} ${c.name} ${k}`};
        files.push({name:pdfName(M.file),data:new Uint8Array(buildPdf(jsPDF,M,tableData(tb)).output('arraybuffer'))}); }
      const R=withRk&&rankingTable(c.id);
      if(R) for(const k of cats){ V.cat=k; const tb=htmlTable(resultTable(c.id,R,raceLabel)); if(!tb) continue;
        const prov=R.races.some(r=>r.status!=='confirmada');
        const M={title:`Ranking ${S.season} · ${c.name}${k?' · '+k:''}`,sub:`${R.races.length} regatas · ${R.discards} descarte(s)${prov?' · * regata provisória, sujeita a protestos':''}`,file:`Ranking ${S.season} ${c.name} ${k}`};
        files.push({name:pdfName(M.file),data:new Uint8Array(buildPdf(jsPDF,M,tableData(tb)).output('arraybuffer'))}); }
    }
  }catch(e){ console.log('zip',e); Object.assign(V,keep); return done('Erro ao gerar. Tente de novo.'); }
  Object.assign(V,keep);
  if(!files.length) return done('Sem resultados nesta etapa');
  try{ await CAP.downloads.save({filename:pdfName(`PDFs ${st.name} ${S.season}`).replace(/\.pdf$/,'.zip'),data:zipStore(files)}); done(`${files.length} PDFs descarregados`); }
  catch(e){ done(e?.code==='declined'?label:'Não foi possível descarregar'); }
}
function viewRanking(){
  if(!hasPar(V.cls)) V.rk='ca';
  const par=V.rk==='par', T=rankingTable(V.cls,par); const c=cls(V.cls); V.pdf=null;
  const prov=T&&T.races.some(r=>r.status!=='confirmada');
  const pn=S.stages.filter(st=>st.par).map(st=>st.name), lbl=par?'Ranking PAR':'Ranking';
  const rkTabs=hasPar(V.cls)?`<div class="tabs" role="group" aria-label="Tipo de ranking"><button class="chip" data-rk="ca" aria-pressed="${!par}">Campeonato do Algarve</button><button class="chip" data-rk="par" aria-pressed="${par}">Ranking PAR (Provas de Apuramento Regional)</button></div>`:'';
  const parNote=par?`<p class="note">Conta só as etapas que são PAR Optimist: ${pn.length?esc(pn.join(', ')):'ainda nenhuma definida'}.</p>`:'';
  return `<section class="band"><div class="wrap"><h1>${lbl} ${esc(S.season)}</h1>${clsTabs(V.cls)}${rkTabs}${parNote}${catChips(V.cls)}
   ${T?`<div class="notebar"><p class="note">${esc(c.name)} · ${T.races.length} regatas · ${T.rows.length} atletas · ${T.discards} descarte(s).${prov?' * Regata provisória, sujeita a protestos.':''}</p>${pdfBtn({title:`${lbl} ${S.season} · ${c.name}${V.cat?' · '+V.cat:''}`,sub:`${T.races.length} regatas · ${T.rows.length} atletas · ${T.discards} descarte(s)${prov?' · * regata provisória, sujeita a protestos':''}`,file:`${lbl} ${S.season} ${c.name} ${V.cat}`,key:`${par?'rkpar':'rk'}:${c.id}:${V.cat}`})}</div>${resultTable(V.cls,T,raceLabel)}`:`<div class="empty">${par?'Ainda não há regatas em etapas PAR nesta época.':'Ainda não há regatas desta classe nesta época.'}</div>`}</div></section>`;
}
/* ---------- Inscritos por etapa: todos os inscritos da época (e os novos), menos os retirados pelos treinadores ---------- */
const stageStarted = st => S.races.some(r=>r.stage===st.id);
function nextStage(){ const i=S.stages.findIndex(st=>!stageStarted(st)); if(i<0) return null;
  const prev=S.stages.slice(0,i).filter(stageStarted); const last=prev[prev.length-1];
  if(last&&!S.races.filter(r=>r.stage===last.id).every(r=>r.status==='confirmada')) return null; return S.stages[i]; }
const isOut = (stId,eid) => !!((S.out||{})[stId]||{})[eid];
const stageList = (stId,clsId) => S.entries[clsId].filter(e=>!isOut(stId,e.id));
const sailAt = (e,stId) => (stId&&e.sailHist&&e.sailHist[stId])||e.sail;
const sailNum = x => { const m=String(x||'').match(/\d+/); return m?+m[0]:Infinity; };
const bySailClub = (a,b) => String(a.club).localeCompare(String(b.club))||(sailNum(a.sail)-sailNum(b.sail))||String(a.sail).localeCompare(String(b.sail))||String(a.name).localeCompare(String(b.name));
function listaInscritos(st,clsId){
  const nx=nextStage(); if(!nx||nx.id!==st.id){ const i=S.stages.indexOf(st), p=S.stages[i-1];
    return `<div class="empty">${p&&!stageStarted(p)?'A lista de inscritos desta etapa abre quando terminar a etapa anterior.':'A lista de inscritos abre quando a etapa anterior estiver confirmada.'}</div>`; }
  const yr=stageYear(st); let L=stageList(st.id,clsId).slice().sort(bySailClub);
  if(V.cat) L=L.filter(e=>entCats(clsId,e,yr).includes(V.cat));
  if(!L.length) return '<div class="empty">Ainda não há inscritos nesta classe.</div>';
  return `<div class="notebar"><p class="note"><b>Lista de inscritos</b> · ${L.length} atleta(s). Os treinadores podem corrigir na Área de clubes, em "Inscritos na etapa", até começar a primeira regata.</p></div>
   <div class="scroll"><table><thead><tr><th class="n">#</th><th>Vela</th><th class="stick">Atleta</th><th>Clube</th><th>Cat.</th></tr></thead><tbody>${L.map((e,i)=>`<tr><td class="n">${i+1}</td><td>${esc(e.sail)}</td><td class="stick big">${esc(e.name)}</td><td>${esc(e.club)}</td><td>${esc(entCats(clsId,e,yr).join(' · '))}</td></tr>`).join('')}</tbody></table></div>`;
}
const canStageList = st => isAdmin() || (V.role==='club' && (st.club===V.club || !stageStarted(st)));
const canOutEntry = (st,e) => isAdmin() || (V.role==='club' && (st.club===V.club || (e.club===V.club && !stageStarted(st))));
function secInscEtapa(){
  const nx=nextStage(); const st=nx||null;
  if(!st) return '<div class="empty">Não há nenhuma etapa com inscrições abertas. A etapa seguinte abre quando a anterior estiver confirmada.</div>';
  const c=cls(V.cls), ents=S.entries[V.cls].slice().sort(bySailClub), yr=stageYear(st);
  const mine=e=>isAdmin()||e.club===V.club||st.club===V.club;
  const rows=ents.filter(mine), n=stageList(st.id,V.cls).length;
  return `${clsTabs(V.cls)}<div class="card"><h2>Inscritos na etapa · ${esc(st.name)}</h2>
   <p class="note">Estão inscritos todos os atletas da época nesta classe (${n} de ${ents.length}). Retire quem não vai a esta etapa e corrija o número de vela, se mudou de barco. A correção da vela vale desta etapa em diante. Para acrescentar um atleta novo use o separador Inscritos. ${isAdmin()||st.club===V.club?'Pode alterar todos os clubes.':'Só altera os atletas do seu clube.'}</p>
   <div class="scroll"><table><thead><tr><th>Participa</th><th>Vela</th><th class="stick">Atleta</th><th>Clube</th><th>Cat.</th></tr></thead><tbody>
   ${rows.map(e=>{ const ed=canOutEntry(st,e), eds=ed&&canEntry(e); return `<tr${isOut(st.id,e.id)?' class="mute"':''}><td><input type="checkbox" data-sl="${e.id}" data-f="in" ${isOut(st.id,e.id)?'':'checked'} ${ed?'':'disabled'} aria-label="participa"></td>
     <td>${eds?`<input class="sail" data-sl="${e.id}" data-f="sail" value="${esc(e.sail)}">`:esc(e.sail)}</td><td class="stick">${esc(e.name)}</td><td>${esc(e.club)}</td><td>${esc(entCats(V.cls,e,yr).join(' · '))}</td></tr>`; }).join('')}
   </tbody></table></div>
   <div class="row" style="margin-top:12px"><button class="pri" data-act="saveslist">Gravar inscritos na etapa</button></div></div>`;
}
function readStageList(){ const st=nextStage(); if(!st) return; S.out=S.out||{}; const o=S.out[st.id]=S.out[st.id]||{};
  document.querySelectorAll('[data-sl]').forEach(i=>{ if(i.disabled) return; const e=S.entries[V.cls].find(x=>x.id===i.dataset.sl); if(!e) return;
    if(i.dataset.f==='in'){ if(i.checked) delete o[e.id]; else o[e.id]=true; }
    else if(i.dataset.f==='sail'){ const v=i.value.trim(); if(v&&v!==e.sail){ e.sailHist=e.sailHist||{};
      S.stages.filter(x=>stageStarted(x)&&!e.sailHist[x.id]).forEach(x=>e.sailHist[x.id]=e.sail); e.sail=v; } } });
  if(!Object.keys(o).length) delete S.out[st.id]; }
function viewEtapas(){
  const st=stage(V.stage); const T=etapaTable(V.cls,V.stage); V.pdf=null; const c=cls(V.cls), si=S.stages.indexOf(st)+1;
  const lg=st.club&&(S.logos||{})[st.club];
  const logoBox=lg?`<figure class="stagelogo"><img src="${lg}" alt="Logótipo ${esc(clubName(st.club))}" width="112" height="112"><figcaption>${esc(clubName(st.club))}</figcaption></figure>`:'';
  return `<section class="band"><div class="wrap"><div class="stagehead"><div class="sh-main"><h1>Etapas</h1>
   <div class="tabs" role="group" aria-label="Etapa">${S.stages.map((s,i)=>`<button class="tab" data-stage="${s.id}" aria-pressed="${s.id===V.stage}">${i+1}. ${esc(s.name)}</button>`).join('')}</div>
   ${clsTabs(V.cls)}${catChips(V.cls)}
   <p class="note">${esc(clubName(st.club))} · ${esc(st.dates||'datas a definir')} ${st.par?'· conta como PAR':''} · <span class="badge ${stageStatus(st)}">${esc(stageStatusTxt(st))}</span></p></div>${logoBox}</div>
   <div class="card noticecard"><h2>Quadro de avisos · ${esc(st.name)}</h2>${noticeList(sortedNotices(n=>n.stage===st.id||!n.stage),false)}</div>
   ${cardJuriPublico(st)}
   ${T?`<div class="notebar"><p class="note">${T.races.length} regatas · ${T.rows.length} atletas · ${T.discards} descarte(s).</p>${pdfBtn({title:`Etapa ${si} · ${st.name} · ${c.name}${V.cat?' · '+V.cat:''}`,sub:`${clubName(st.club)||'Clube a definir'} · ${st.dates||'datas a definir'} · Classificação ${stageStatusTxt(st).toLowerCase()} · ${T.races.length} regatas · ${T.rows.length} atletas · ${T.discards} descarte(s)`,file:`Etapa ${si} ${st.name} ${c.name} ${V.cat}`,key:`et:${st.id}:${c.id}:${V.cat}`})}</div>${resultTable(V.cls,T,r=>'R'+r.n)}`:!stageStarted(st)?listaInscritos(st,V.cls):`<div class="empty">${esc(st.note||'Sem resultados desta classe nesta etapa.')}</div>`}</div></section>`;
}
function viewHistorico(){
  const H=S.history[V.hseason]; if(!H) return '<section class="band"><div class="wrap"><div class="empty">Sem histórico.</div></div></section>';
  const tabs=[...H.classes.map(c=>({id:c.id,name:c.name})),...(H.orc||[]).map(o=>({id:o.id,name:o.name}))];
  if(!V.hcls||!tabs.some(t=>t.id===V.hcls)) V.hcls=tabs[0].id;
  let body='';
  const hc=H.classes.find(c=>c.id===V.hcls), ho=(H.orc||[]).find(o=>o.id===V.hcls); V.pdf=null;
  const hname=(hc||ho)?.name||'', hb=x=>`<div class="notebar">${x}${pdfBtn({season:H.season,title:`Ranking final · ${hname}`,sub:x.replace(/<[^>]+>/g,''),file:`Ranking final ${H.season} ${hname}`,key:`h:${H.season}:${V.hcls}`})}</div>`;
  if(hc) body=`${hb(`<p class="note">${hc.rows.length} atletas · ${hc.races.length} regatas · classificação final (Sailwave).</p>`)}<div class="scroll"><table><thead><tr><th class="n">Pos.</th><th class="stick">Atleta</th><th>Vela</th><th>Clube</th><th>Cat.</th>${hc.races.map(r=>`<th class="n">${esc(r)}</th>`).join('')}<th class="n">Total</th><th class="n">Líq.</th></tr></thead><tbody>
    ${hc.rows.map(r=>`<tr class="${r.rank<=3?'top3':''}"><td class="n pos">${r.rank}</td><td class="stick big">${esc(r.name)}</td><td>${esc(r.sail)}</td><td>${esc(r.club)}</td><td>${esc(r.cats.join(' · '))}</td>${r.r.map(x=>{ if(typeof x==='string'){ const d=x[0]==='(', t=d?x.slice(1,-1):x, i=t.indexOf(' '); x=[i<0?t:t.slice(0,i), i<0?'':t.slice(i+1), d]; } return `<td class="r ${x[2]?'d':''}">${x[2]?'('+esc(x[0])+')':esc(x[0])}${x[1]?`<span class="c">${esc(x[1])}</span>`:''}</td>`; }).join('')}<td class="n">${esc(r.total)}</td><td class="n big">${esc(r.nett)}</td></tr>`).join('')}</tbody></table></div>`;
  if(ho) body=`${hb(`<p class="note">${ho.rows.length} embarcações · ${ho.provas.length} provas · ${esc(ho.name)}.</p>`)}<div class="scroll"><table><thead><tr><th class="n">Pos.</th><th class="stick">Embarcação</th><th>Clube</th><th>Skipper</th>${ho.provas.map(p=>`<th class="n">${esc(p)}</th>`).join('')}<th class="n">Total</th><th class="n">Líq.</th></tr></thead><tbody>
    ${ho.rows.map((r,i)=>`<tr class="${i<3?'top3':''}"><td class="n pos">${i+1}</td><td class="stick big">${esc(r.boat)}</td><td>${esc(r.club)}</td><td>${esc(r.skipper)}</td>${r.cells.map(c=>`<td class="r ${c.disc?'d':''}">${c.disc?'('+fmt(c.v)+')':fmt(c.v)}${(c.code||(c.dnc?'DNC':''))?`<span class="c">${esc(c.code||'DNC')}</span>`:''}</td>`).join('')}<td class="n">${fmt(r.total)}</td><td class="n big">${fmt(r.nett)}</td></tr>`).join('')}</tbody></table></div>`;
  return `<section class="band"><div class="wrap"><h1>Histórico</h1>
   <div class="tabs" role="group" aria-label="Época">${S.history.map((h,i)=>`<button class="tab" data-hseason="${i}" aria-pressed="${i===V.hseason}">${esc(h.season)}</button>`).join('')}</div>
   <div class="tabs" role="group" aria-label="Classe">${tabs.map(t=>`<button class="tab" data-hcls="${t.id}" aria-pressed="${t.id===V.hcls}">${esc(t.name)}</button>`).join('')}</div>${body}</div></section>`;
}

/* ---------- área de clubes ---------- */
const isAdmin = () => V.role==='admin';
const canStage = st => isAdmin() || (V.role==='club' && st.club===V.club);
const canEntry = e => isAdmin() || (V.role==='club' && e.club===V.club);
function viewClubes(){
  if(V.role==='public') return CAP.gas?viewLogin():viewInicio();
  if(V.role==='pending'||V.role==='editor') return viewPedido();
  if(V.role==='juiz') return viewJuri();
  const nreg=regsVisible().length;
  const tabs=[['chegadas','Chegadas'],['presencas','Presenças'],['slist','Inscritos na etapa'],['inscritos','Inscritos'],['online','Inscrições online'+(nreg?` (${nreg})`:'')]];
  if(CAP.gas) tabs.push(['docsp','Documentos das etapas'],['juri','Júri']);
  if(isAdmin()){ tabs.push(['admin','Administração']); if(CAP.gas) tabs.push(['users','Utilizadores']); }
  const myStages=S.stages.filter(canStage);
  if(!myStages.some(s=>s.id===V.stage) && myStages.length && ['chegadas'].includes(V.sec)) V.stage=myStages[0].id;
  let body='';
  if(V.sec==='chegadas') body=secChegadas(); else if(V.sec==='presencas') body=secPresencas(); else if(V.sec==='inscritos') body=secInscritos(); else if(V.sec==='slist') body=secInscEtapa(); else if(V.sec==='online') body=secOnline(); else if(V.sec==='docsp') body=secDocsPriv(canStage); else if(V.sec==='juri') body=secJuriGest(()=>true); else if(V.sec==='users'&&isAdmin()) body=secUsers(); else body=secAdmin();
  return `<section class="band"><div class="wrap"><h1>Área de clubes</h1><p class="note" style="margin-bottom:14px">${isAdmin()?'Administração ARVS':'Clube: '+esc(clubName(V.club))}${CAP.sample?'':' · leitura de fotografias indisponível nesta vista'}</p>
   ${V.msg?`<div class="msg ${V.msg[0]}">${esc(V.msg[1])}</div>`:''}${draftBanner()}
   <div class="tabs" role="group" aria-label="Secção">${tabs.map(([k,t])=>`<button class="tab" data-sec="${k}" aria-pressed="${V.sec===k}">${t}</button>`).join('')}</div>${body}</div></section>`;
}
function viewPedido(){
  const p=S.pending?.[CAP.me];
  return `<section class="band"><div class="wrap"><h1>Área de clubes</h1>${V.msg?`<div class="msg ${V.msg[0]}">${esc(V.msg[1])}</div>`:''}
   ${p?`<div class="msg warn">Pedido de acesso enviado para ${esc(clubName(p.club))}. A ARVS vai aprovar.</div>`:`<div class="card"><h2>Pedir acesso</h2><p>Escolha o clube que representa. A ARVS aprova o pedido e passa a poder gerir inscrições, presenças e chegadas.</p>
   <div class="row"><select id="reqClub">${S.clubs.filter(c=>c.code!=='ARVS').map(c=>`<option value="${c.code}">${esc(c.name)}</option>`).join('')}</select><button class="pri" data-act="request">Pedir acesso</button></div></div>`}</div></section>`;
}
function stageSelect(filterFn){ const list=S.stages.filter(filterFn); if(!list.length) return '<div class="empty">Não tem etapas atribuídas.</div>';
  return `<div class="tabs" role="group" aria-label="Etapa">${list.map(s=>`<button class="tab" data-stage="${s.id}" aria-pressed="${s.id===V.stage}">${esc(s.name)}</button>`).join('')}</div>`; }
function secChegadas(){
  const st=stage(V.stage); if(!canStage(st)) return stageSelect(canStage);
  if(V.editor) return raceEditor();
  const rs=racesOf(V.cls,V.stage);
  const conf=S.races.filter(r=>r.stage===st.id); const allConf=conf.length&&conf.every(r=>r.status==='confirmada');
  return `${stageSelect(canStage)}${clsTabs(V.cls)}
   <div class="row" style="margin:6px 0 14px"><button class="pri" data-act="newrace">+ Nova regata ${esc(cls(V.cls).name)} (R${rs.length+1})</button></div>
   ${rs.length?`<div class="scroll"><table><thead><tr><th>Regata</th><th>Estado</th><th class="n">Linhas</th><th>Publicada</th><th></th></tr></thead><tbody>${rs.map(r=>`<tr><td><b>R${r.n}</b> · ${esc(raceLabel(r))}</td><td><span class="badge ${r.status==='confirmada'?'b-conf':'b-prov'}">${r.status==='confirmada'?'Confirmada':'Provisória'}</span></td><td class="n">${r.results.length}</td><td>${esc(r.at||'')}</td><td><button class="sm" data-act="editrace" data-id="${r.id}">Editar</button> <button class="sm ghost" data-act="delrace" data-id="${r.id}">Apagar</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">Ainda não há regatas desta classe nesta etapa.</div>'}
   <div class="card" style="margin-top:18px"><h3 style="margin-top:0">Fim do dia</h3><p>Depois de protestos e correções, confirme a etapa. As classificações passam de provisórias a confirmadas.</p>
   ${conf.length?(allConf?`<button data-act="unconfirm">Reabrir etapa</button>`:`<button class="warn" data-act="confirm">Confirmar todas as regatas de ${esc(st.name)} (${conf.length})</button>`):'<p class="mute">Sem regatas para confirmar.</p>'}</div>`;
}
function raceEditor(){
  const E=V.editor, c=cls(E.cls), ents=S.entries[E.cls];
  const used=new Set(E.lines.map(l=>l.e).filter(Boolean));
  const missing=ents.filter(e=>!used.has(e.id) && ((S.present[E.stage]||{})[e.id] || entriesWithResult(racesOf(E.cls,E.stage)).has(e.id)));
  let pos=0;
  const opt=(l)=>{ const m=ents.filter(e=>normSail(e.sail)===normSail(l.sail)); const list=m.length?m:ents;
    return `<select data-line="${l.k}" data-f="e" aria-label="Atleta"><option value="">${m.length?'— escolher —':'Vela não inscrita — escolher atleta'}</option>${list.map(e=>`<option value="${e.id}" ${e.id===l.e?'selected':''}>${esc(e.sail)} · ${esc(e.name)} (${esc(e.club)})</option>`).join('')}</select>`; };
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">${esc(c.name)} · ${esc(stage(E.stage).name)} · R${E.n}</h2><button class="ghost" data-act="closeeditor">Fechar sem gravar</button></div>
   ${CAP.sample?`<div class="row" style="margin:14px 0"><label class="btn" for="photoIn">Tirar ou escolher fotografia da folha</label><input id="photoIn" type="file" accept="image/*" capture="environment" style="display:none">
     <label class="row mute" style="gap:6px"><input type="checkbox" id="careful" ${E.careful?'checked':''}> leitura cuidadosa (mais lenta)</label></div>`:'<p class="mute">A leitura automática de fotografias não está disponível aqui; escreva as velas à mão.</p>'}
   ${E.photoUrl?`<p><img class="photo" src="${esc(E.photoUrl)}" alt="Folha de chegadas"></p>`:''}
   ${E.reading?`<div class="msg warn pulse">A ler a folha… ${esc(E.reading)}</div>`:''}
   ${E.notes?`<div class="msg warn">Notas da leitura: ${esc(E.notes)}</div>`:''}
   <div class="scroll"><table><thead><tr><th class="n">Lugar</th><th>Vela</th><th>Atleta</th><th>Código</th><th>Empate</th><th></th></tr></thead><tbody>
   ${E.lines.map((l,i)=>{ const fin=!l.code||l.code==='SCP'; if(fin&&!l.tie) pos++; const ok=!!l.e;
     return `<tr><td class="n">${fin?pos:'—'}</td><td><input class="sail" data-line="${l.k}" data-f="sail" value="${esc(l.sail)}" inputmode="numeric" aria-label="Vela">${l.doubt?' <span class="bad" title="leitura duvidosa">?</span>':''}</td>
       <td>${opt(l)}${!ok?' <span class="bad">!</span>':''}${l.nota?`<div class="note">${esc(l.nota)}</div>`:''}</td>
       <td><select data-line="${l.k}" data-f="code" aria-label="Código"><option value="">chegou</option>${CODES.map(k=>`<option ${l.code===k?'selected':''}>${k}</option>`).join('')}</select></td>
       <td><input type="checkbox" data-line="${l.k}" data-f="tie" ${l.tie?'checked':''} ${i&&fin?'':'disabled'} aria-label="empatado com o anterior"></td>
       <td><button class="sm ghost" data-act="up" data-k="${l.k}" aria-label="subir">↑</button><button class="sm ghost" data-act="down" data-k="${l.k}" aria-label="descer">↓</button><button class="sm ghost" data-act="rmline" data-k="${l.k}" aria-label="apagar">✕</button></td></tr>`; }).join('')}
   </tbody></table></div>
   <div class="row" style="margin-top:10px"><input class="sail" id="addSail" placeholder="vela" inputmode="numeric"><button data-act="addline">+ Acrescentar chegada</button></div>
   ${missing.length?`<h3>Inscritos sem resultado nesta regata (contam DNF)</h3><div class="row">${missing.map(e=>`<span class="card" style="padding:6px 10px">${esc(e.sail)} ${esc(e.name)} <button class="sm" data-act="addcode" data-e="${e.id}" data-code="DNS">DNS</button><button class="sm" data-act="addcode" data-e="${e.id}" data-code="DNF">DNF</button><button class="sm" data-act="addcode" data-e="${e.id}" data-code="">chegou</button></span>`).join('')}</div>`:''}
   ${(()=>{ const others=ents.filter(e=>!used.has(e.id)&&!missing.includes(e)); return others.length?`<details style="margin-top:10px"><summary>Outros inscritos da classe (${others.length})</summary><div class="row" style="margin-top:8px">${others.map(e=>`<span class="card" style="padding:6px 10px">${esc(e.sail)} ${esc(e.name)} <button class="sm" data-act="addcode" data-e="${e.id}" data-code="">chegou</button><button class="sm" data-act="addcode" data-e="${e.id}" data-code="DNF">DNF</button></span>`).join('')}</div></details>`:''; })()}
   <div class="row" style="margin-top:18px"><button class="pri" data-act="saverace">Publicar provisória</button><span class="note">A página pública atualiza logo. Pode corrigir depois.</span></div></div>`;
}
function secPresencas(){
  const st=stage(V.stage); const pres=S.present[st.id]||{};
  const ents=S.entries[V.cls].filter(e=>!isOut(st.id,e.id)||pres[e.id]).sort(bySailClub);
  const can=e=>canStage(st)||canEntry(e);
  return `${stageSelect(()=>true)}${clsTabs(V.cls)}<p class="note">Marque quem está inscrito nesta etapa. Quem não estiver marcado e não tiver resultados não conta na classificação da etapa.</p>
   ${canStage(st)?`<div class="row" style="margin-bottom:8px"><button class="sm" data-act="presall">Marcar todos</button><button class="sm ghost" data-act="presnone">Desmarcar todos</button></div>`:''}
   <div class="scroll"><table><thead><tr><th>Presente</th><th class="stick">Atleta</th><th>Vela</th><th>Clube</th><th>Cat.</th></tr></thead><tbody>
   ${ents.map(e=>`<tr><td><input type="checkbox" data-pres="${e.id}" ${pres[e.id]?'checked':''} ${can(e)?'':'disabled'} aria-label="presente"></td><td class="stick">${esc(e.name)}</td><td>${esc(e.sail)}</td><td>${esc(e.club)}</td><td>${esc(entCats(V.cls,e,stageYear(st)).join(' · '))}</td></tr>`).join('')}</tbody></table></div>
   <div class="row" style="margin-top:12px"><button class="pri" data-act="savepres">Gravar presenças</button></div>`;
}
function secInscritos(){
  const c=cls(V.cls), ents=S.entries[V.cls].slice().sort(bySailClub), ry=refYear();
  return `${clsTabs(V.cls)}<p class="note">${ents.length} inscritos. ${isAdmin()?'Pode alterar todos.':'Pode alterar os atletas do seu clube.'} Com o ano de nascimento preenchido, as categorias por idade (${Object.keys(AGE_CATS).join(', ')}) são calculadas sozinhas em cada etapa, pelos anos que o atleta faz no ano da etapa (marcadas com *; aqui mostradas para ${ry}). A data de nascimento completa só se vê com sessão iniciada; na página pública aparece só o ano.</p>
   <div class="scroll"><table><thead><tr><th>Vela</th><th class="stick">Atleta</th><th>Lic. desp.</th><th>Nascimento</th><th>Clube</th><th>Categorias</th><th></th></tr></thead><tbody>
   ${ents.map(e=>{ const ed=canEntry(e); return `<tr><td>${ed?`<input class="sail" data-ent="${e.id}" data-f="sail" value="${esc(e.sail)}">`:esc(e.sail)}</td>
     <td class="stick">${ed?`<input data-ent="${e.id}" data-f="name" value="${esc(e.name)}" style="width:16em">`:esc(e.name)}</td>
     <td>${ed?`<input class="small" data-ent="${e.id}" data-f="ld" value="${esc(e.ld)}">`:esc(e.ld)}</td>
     <td>${nascCell(e,ed)}</td>
     <td>${isAdmin()?`<select data-ent="${e.id}" data-f="club">${S.clubs.map(k=>`<option value="${k.code}" ${k.code===e.club?'selected':''}>${esc(k.code)}</option>`).join('')}</select>`:esc(e.club)}</td>
     <td>${(()=>{ const auto=!!birthYear(e.birth), now=entCats(V.cls,e,ry); return c.cats.map(k=>{ const byAge=auto&&AGE_CATS[k]; return `<label class="row" style="gap:4px;display:inline-flex;margin-right:8px"${byAge?` title="Calculada pelo ano de nascimento em cada etapa"`:''}><input type="checkbox" data-ent="${e.id}" data-f="cat" data-cat="${k}" ${(byAge?now:(e.cats||[])).includes(k)?'checked':''} ${ed&&!byAge?'':'disabled'}>${k}${byAge?'*':''}</label>`; }).join(''); })()}</td>
     <td>${ed?`<button class="sm ghost" data-act="delent" data-id="${e.id}">Retirar</button>`:''}</td></tr>`; }).join('')}
   </tbody></table></div>
   <div class="row" style="margin-top:12px"><button data-act="addent">+ Novo atleta</button><button class="pri" data-act="saveents">Gravar inscritos</button></div>`;
}

/* ---------- Inscrições online (Wix Forms) ---------- */
const WIXDOCS=['https://dev.wix.com/docs/api-reference/crm/forms/skills/read-forms-and-submissions','https://dev.wix.com/docs/api-reference/crm/forms/form-submissions/query-submissions-by-namespace'];
const regsVisible = () => (S.regs||[]).filter(r=>r.status==='pend' && (isAdmin() || (V.role==='club' && r.club===V.club)));
const norm = t => String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
function clubCode(name){ const n=norm(name); const c=S.clubs.find(k=>norm(k.name)===n||norm(k.code)===n); return c?c.code:''; }
function clsId(name){ const n=norm(name); if(!n) return '';
  const c=S.classes.find(k=>norm(k.name)===n||norm(k.id)===n); if(c) return c.id;
  if(/inf/.test(n)) return 'oinf'; if(/juv/.test(n)) return 'ojuv'; if(/(ilca|laser)?4/.test(n)&&/4/.test(n)) return 'ilca4'; if(/6/.test(n)) return 'ilca6'; if(/pico/.test(n)) return 'pico'; return ''; }
function birthYear(d){ const m=String(d||'').match(/(\d{4})/); return m?+m[1]:null; }
function isoBirth(d){ d=String(d||'').trim(); let m=d.match(/^(\d{4})-(\d{2})-(\d{2})/); if(m) return d.slice(0,10); m=d.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/); return m?`${m[3]}-${m[2].padStart(2,'0')}-${m[1].padStart(2,'0')}`:d; }
function regCats(r){ const c=cls(r.cls); if(!c) return []; const out=[];
  if(r.gender==='F'&&c.cats.includes('FEM')) out.push('FEM');
  return entCats(r.cls,{cats:out,birth:r.birth},refYear()); }
function regFromValues(sub, kind){
  const v=sub.v||{}, pick=re=>{ const k=Object.keys(v).find(k=>re.test(k)); return k?v[k]:''; };
  const base={at:sub.at, kind, email:pick(/^email_/), phone:pick(/^phone_/), status:'pend'};
  if(kind==='ind'){ const g=pick(/^genero_/);
    const r=Object.assign(base,{sid:sub.id, name:String(pick(/^nome_atleta_/)).trim().toUpperCase(), birth:isoBirth(pick(/^data_nascimento_/)), gender:/^f/i.test(g)?'F':/^m/i.test(g)?'M':'',
      ld:String(pick(/^licenca_/)).trim(), sail:String(pick(/^n_vela_/)).trim(), clubTxt:pick(/^clube_/), cls:clsId(pick(/^classe_/)), clsTxt:pick(/^classe_/)});
    r.club=clubCode(r.clubTxt); r.cats=regCats(r); return [r]; }
  const club=pick(/^clube_/), resp=String(pick(/^responsavel_/)).trim();
  return String(pick(/^atletas_/)).split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map((l,i)=>{ const p=l.split(/\s*[;\t]\s*/);
    const r=Object.assign({},base,{sid:sub.id+'#'+i, resp, line:l, name:(p[0]||'').toUpperCase(), ld:p[1]||'', birth:isoBirth(p[2]||''), cls:clsId(p[3]||''), clsTxt:p[3]||'', sail:p[4]||'',
      gender:/^f/i.test(p[5]||'')?'F':/^m/i.test(p[5]||'')?'M':'', clubTxt:club, club:clubCode(club)});
    r.cats=regCats(r); return r; }); }
function regDup(r){ return r.cls && r.ld ? (S.entries[r.cls]||[]).find(e=>String(e.ld).trim()===String(r.ld).trim()) : null; }
function regProblems(r){ const p=[]; if(!r.name) p.push('sem nome'); if(!r.cls) p.push('classe por escolher'); if(!r.club) p.push('clube por escolher'); if(!r.sail) p.push('sem n.º de vela'); return p; }
function payloadOf(res){ let p=res&&res.payload; if(typeof p==='string'){ try{ p=JSON.parse(p); }catch(e){} }
  if(p&&!Array.isArray(p)&&Array.isArray(p.result)) p=p.result; if(p&&!Array.isArray(p)&&typeof p.result==='string'){ try{ p=JSON.parse(p.result); }catch(e){} }
  if(!Array.isArray(p)&&res&&Array.isArray(res.content)){ for(const b of res.content){ if(b.type==='text'){ const m=b.text.match(/\[[\s\S]*\]/); if(m){ try{ p=JSON.parse(m[0]); break; }catch(e){} } } } }
  return Array.isArray(p)?p:null; }
async function wixFetch(){
  const w=S.wix||{}; if(!CAP.mcp){ V.msg=['err','A ligação ao Wix não está disponível nesta vista.']; render(); return; }
  V.busy='wix'; V.msg=['ok','A ler as inscrições no Wix…']; render();
  const ids=[w.indForm,w.teamForm].filter(Boolean);
  const code=`async () => {
  const ids = ${JSON.stringify(ids)};
  const out = [];
  let cursor = null;
  for (let p = 0; p < 20; p++) {
    const first = { query: { filter: { namespace: "wix.form_app.form", formId: { $in: ids } }, sort: [{ fieldName: "createdDate", order: "ASC" }], cursorPaging: { limit: 100 } } };
    const next = { query: { cursorPaging: { limit: 100, cursor: cursor } } };
    const r = await wix.request({ method: "POST", url: "https://www.wixapis.com/form-submission-service/v4/submissions/namespace/query", body: cursor ? next : first });
    for (const s of (r.data.submissions || [])) out.push({ id: s.id, formId: s.formId, at: s.createdDate, status: s.status, v: s.submissions });
    if (!r.data.metadata || !r.data.metadata.hasNext) break;
    cursor = r.data.metadata.cursors.next;
  }
  return out;
}`;
  try{
    const res=await CAP.mcp.callTool('Wix','ExecuteWixAPI',{siteId:w.siteId, reason:'Ler as inscrições do Campeonato do Algarve recebidas nos formulários Wix, para a lista de inscritos da página.', sourceDocUrls:WIXDOCS, hasMutations:false, code});
    const subs=payloadOf(res); if(!subs) throw {code:'parse', message:'Resposta do Wix inesperada'};
    const seen=new Set([...(S.wixSeen||[]), ...(S.regs||[]).map(r=>r.sid.split('#')[0])]);
    const fresh=subs.filter(x=>!seen.has(x.id));
    const add=[]; fresh.forEach(x=>add.push(...regFromValues(x, x.formId===w.teamForm?'team':'ind')));
    S.regs=(S.regs||[]).concat(add); S.wixSeen=[...seen, ...fresh.map(x=>x.id)]; w.fetchedAt=new Date().toISOString(); S.wix=w; V.busy=null;
    V.msg=['ok', fresh.length?`${add.length} atleta(s) novo(s) em ${fresh.length} inscrição(ões) do Wix.`:'Não há inscrições novas no Wix.'];
    await save(fresh.length?`Inscrições online: ${add.length} atleta(s) recebido(s)`:null);
  }catch(e){ V.busy=null; const c=e&&e.code;
    const txt = c==='server_not_connected'||c==='selection_required' ? 'O Wix não está ligado à sua conta Claude. Ligue-o em Definições → Conectores e volte a tentar.'
      : c==='needs_reauth' ? 'A ligação ao Wix expirou. Volte a ligar o Wix em Definições → Conectores.'
      : c==='not_in_manifest'||c==='approval_required'||c==='consent_required' ? 'É preciso autorizar esta página a usar o Wix. Carregue de novo no botão e escolha Permitir.'
      : c==='server_unavailable'||c==='upstream_error' ? 'O Wix não respondeu. Tente daqui a um minuto.'
      : c==='tool_error' ? 'O Wix recusou o pedido: '+String(e.message||'').slice(0,200)
      : 'Não foi possível ler o Wix ('+(c||'erro')+').';
    V.msg=['err',txt]; render(); } }
function readRegInputs(){ document.querySelectorAll('[data-reg]').forEach(i=>{ const r=(S.regs||[]).find(x=>x.sid===i.dataset.reg); if(!r||i.disabled) return;
  const f=i.dataset.f, val=i.value.trim(); if(f==='name') r.name=val.toUpperCase(); else r[f]=val; if(f==='cls'||f==='gender'||f==='birth') r.cats=regCats(r); }); }
function acceptReg(r){
  const d=regDup(r);
  if(d){ d.sail=r.sail||d.sail; if(isAdmin()) d.club=r.club||d.club; r.status='ok'; r.entry=d.id; r.note='já inscrito: dados atualizados'; return; }
  const e={id:r.cls+'-w'+uid(), sail:r.sail, name:r.name, ld:r.ld, club:r.club, cats:r.cats||[]}; if(birthYear(r.birth)) e.birth=birthYear(r.birth); if(r.gender) e.gender=r.gender;
  S.entries[r.cls].push(e); r.status='ok'; r.entry=e.id; }
function secOnline(){
  const w=S.wix||{}, list=regsVisible(), done=(S.regs||[]).filter(r=>r.status!=='pend'&&(isAdmin()||r.club===V.club)).slice(-30).reverse();
  const kindTxt=r=>r.kind==='team'?`Equipa · ${esc(r.resp||'')}`:'Individual';
  const gi=(S.gforms||{}).importedAt;
  const head = `<p class="note">${isAdmin()?'':'Atletas do seu clube. '}As inscrições feitas nos boletins online (Google Forms) entram sozinhas na lista de inscritos nos dias de prova (ao fim do dia) ou quando a ARVS pede a atualização. Aqui só ficam as que têm dados em falta: corrija e aceite.${gi?' Última importação: '+esc(new Date(gi).toLocaleString('pt-PT'))+'.':''}</p>`;
  const opt=(arr,cur,ph)=>`<option value="">${ph}</option>`+arr.map(([v,t])=>`<option value="${esc(v)}" ${v===cur?'selected':''}>${esc(t)}</option>`).join('');
  const rows=list.map(r=>{ const pr=regProblems(r), d=regDup(r);
    return `<tr><td>${esc(new Date(r.at).toLocaleDateString('pt-PT'))}<div class="mute">${kindTxt(r)}</div></td>
     <td class="stick"><input data-reg="${esc(r.sid)}" data-f="name" value="${esc(r.name)}" style="width:15em">${r.line?`<div class="mute" title="linha original">${esc(r.line)}</div>`:''}</td>
     <td><input class="sail" data-reg="${esc(r.sid)}" data-f="sail" value="${esc(r.sail)}"></td>
     <td><input class="small" data-reg="${esc(r.sid)}" data-f="ld" value="${esc(r.ld)}"></td>
     <td><input class="small" type="date" data-reg="${esc(r.sid)}" data-f="birth" value="${esc(/^\d{4}-\d{2}-\d{2}$/.test(r.birth||'')?r.birth:'')}" style="width:9.5em">${r.birth&&!/^\d{4}-\d{2}-\d{2}$/.test(r.birth)?`<div class="mute">${esc(r.birth)}</div>`:''}</td>
     <td><select data-reg="${esc(r.sid)}" data-f="gender">${opt([['F','F'],['M','M']],r.gender,'—')}</select></td>
     <td>${isAdmin()?`<select data-reg="${esc(r.sid)}" data-f="club">${opt(S.clubs.filter(k=>k.code!=='ARVS').map(k=>[k.code,k.code]),r.club,'— clube —')}</select>`:esc(r.club)}${r.club?'':`<div class="mute">${esc(r.clubTxt||'')}</div>`}</td>
     <td><select data-reg="${esc(r.sid)}" data-f="cls">${opt(S.classes.map(c=>[c.id,c.name]),r.cls,'— classe —')}</select>${r.cls?'':`<div class="mute">${esc(r.clsTxt||'')}</div>`}</td>
     <td>${esc((r.cats||[]).join(' · '))}</td>
     <td>${pr.length?`<span class="badge b-prov">${esc(pr.join(', '))}</span>`:''}${d?`<span class="badge">já inscrito (vela ${esc(d.sail)})</span>`:''}<div class="mute">${esc(r.email||'')} ${esc(r.phone||'')}</div></td>
     <td><button class="sm pri" data-act="regok" data-id="${esc(r.sid)}">Aceitar</button><button class="sm ghost" data-act="regno" data-id="${esc(r.sid)}">Recusar</button></td></tr>`; }).join('');
  return `${head}${list.length?`<div class="scroll"><table><thead><tr><th>Recebida</th><th class="stick">Atleta</th><th>Vela</th><th>Lic. desp.</th><th>Nascimento</th><th>Género</th><th>Clube</th><th>Classe</th><th>Cat.</th><th>Notas</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="row" style="margin-top:12px"><button class="pri" data-act="regall">Aceitar todas as que estão completas</button></div>
    <p class="note">Ao aceitar, o atleta entra na lista de inscritos da classe (FEM pelo género; SUB11, SUB16 e MASTER pelo ano de nascimento, em cada etapa). Se a licença desportiva já estiver inscrita na classe, só atualiza a vela.</p>`
    :'<div class="empty">Sem inscrições por aceitar.</div>'}
   ${done.length?`<details style="margin-top:14px"><summary>Já tratadas (${done.length})</summary><ul class="log">${done.map(r=>`<li><b>${r.status==='ok'?'Aceite':'Recusada'}</b> · ${esc(r.name)} · ${esc(cls(r.cls)?.name||'')} · ${esc(r.club)}${r.note?' · '+esc(r.note):''}</li>`).join('')}</ul></details>`:''}`;
}

const DOCTYPES=['Regulamento','Anúncio de Regata','Calendário','Nomeação','Instruções de Regata','Aditamento','Comunicado','Resultados oficiais','Outro'];
const okUrl = u => /^https:\/\//.test(u||'');
function docItem(d){ return `<li class="doc"><a href="${okUrl(d.url)?esc(d.url):'#'}" target="_blank" rel="noopener"><span class="dt">${esc(d.type||'Documento')}</span><b>${esc(d.title)}</b><span class="go">Abrir ↗</span></a></li>`; }
function viewDocumentos(){
  const docs=(S.docs||[]).filter(d=>okUrl(d.url));
  const groups=[{id:'',name:'Campeonato do Algarve '+S.season}].concat(S.stages.map((st,i)=>({id:st.id,name:`Etapa ${i+1} · ${st.name}`,sub:st.dates})));
  const body=groups.map(g=>{ const ds=docs.filter(d=>(d.stage||'')===g.id); if(!ds.length) return '';
    ds.sort((a,b)=>DOCTYPES.indexOf(a.type)-DOCTYPES.indexOf(b.type));
    return `<div class="card docgroup"><h2>${esc(g.name)}</h2>${g.sub?`<p class="note">${esc(g.sub)}</p>`:''}<ul class="docs">${ds.map(docItem).join('')}</ul></div>`; }).join('');
  return `<section class="band"><div class="wrap"><h1>Documentos técnicos</h1><p class="note">Regulamento do campeonato, anúncios e instruções de regata de cada etapa, aditamentos e comunicados.</p>
   ${body||'<div class="empty">Os documentos técnicos da época vão ser publicados aqui.</div>'}</div></section>`;
}
function secDocs(){
  const docs=S.docs||[];
  const stOpt=sel=>`<option value="">Campeonato (geral)</option>`+S.stages.map((st,i)=>`<option value="${st.id}" ${sel===st.id?'selected':''}>Etapa ${i+1} · ${esc(st.name)}</option>`).join('');
  return `<div class="card" style="margin-top:18px"><h2>Documentos técnicos</h2><p class="note">Cola o link de partilha do documento (por exemplo do OneDrive: botão direito → Partilhar → "Qualquer pessoa com a ligação pode ver" → Copiar ligação).</p>
   ${docs.length?`<div class="scroll"><table><thead><tr><th>Tipo</th><th>Título</th><th>Etapa</th><th>Link</th><th></th></tr></thead><tbody>${docs.map(d=>`<tr><td>${esc(d.type)}</td><td>${esc(d.title)}</td><td>${esc(d.stage?(stage(d.stage)||{}).name||'':'Geral')}</td><td>${okUrl(d.url)?`<a href="${esc(d.url)}" target="_blank" rel="noopener">abrir ↗</a>`:'—'}</td><td><button class="sm ghost" data-act="rmdoc" data-id="${esc(d.id)}">Apagar</button></td></tr>`).join('')}</tbody></table></div>`:'<p class="mute">Ainda não há documentos.</p>'}
   <div class="row" style="margin-top:10px;flex-wrap:wrap;gap:8px"><select id="dType">${DOCTYPES.map(t=>`<option>${t}</option>`).join('')}</select><input id="dTitle" placeholder="Título (ex.: Anúncio de Regata – Olhão)" style="min-width:16em"><select id="dStage">${stOpt('')}</select><input id="dUrl" placeholder="https://1drv.ms/..." style="min-width:16em"><button class="pri" data-act="adddoc">Adicionar documento</button></div></div>`;
}
function secAdmin(){
  const pend=Object.entries(S.pending||{}), users=Object.entries(S.users||{});
  const nm=id=>CAP.names[id]||'Utilizador';
  return `<div class="grid2"><div class="card"><h2>Pedidos de acesso</h2>${pend.length?pend.map(([id,p])=>`<div class="row" style="margin:6px 0"><b>${esc(nm(id))}</b> → ${esc(clubName(p.club))} <button class="sm pri" data-act="approve" data-id="${id}">Aprovar</button><button class="sm ghost" data-act="reject" data-id="${id}">Recusar</button></div>`).join(''):'<p class="mute">Sem pedidos.</p>'}
   <h3>Utilizadores dos clubes</h3>${users.length?users.map(([id,u])=>`<div class="row" style="margin:6px 0">${esc(nm(id))} · ${esc(clubName(u.club))} <button class="sm ghost" data-act="rmuser" data-id="${id}">Retirar acesso</button></div>`).join(''):'<p class="mute">Ainda nenhum. Partilhe a página como Editor com cada clube; ao abrirem, pedem acesso aqui.</p>'}</div>
   <div class="card"><h2>Inscrições online (Google Forms)</h2><p class="note">Links públicos dos boletins de inscrição. Aparecem como botões na página inicial.${/^[\w-]+$/.test(S.gforms?.sheetId||'')?` As respostas ficam na <a href="https://docs.google.com/spreadsheets/d/${S.gforms.sheetId}/edit" target="_blank" rel="noopener">folha de respostas ↗</a> (conta campeonato.algarve).`:''}</p>
    <label class="f">Inscrição individual<input id="indUrl" value="${esc(S.wix?.indUrl||'')}" placeholder="https://..."></label>
    <label class="f" style="margin-top:8px">Inscrição de equipa<input id="teamUrl" value="${esc(S.wix?.teamUrl||'')}" placeholder="https://..."></label>
    <div class="row" style="margin-top:8px"><button class="pri" data-act="savewix">Gravar links</button></div></div>
   <div class="card"><h2>Regras de descarte</h2><label class="f">Etapa (lista Sailwave)<input id="rEt" value="${esc(S.rules.etapa.join(','))}"></label><label class="f" style="margin-top:8px">Ranking<input id="rRk" value="${esc(S.rules.ranking.join(','))}"></label>
</div></div>
   ${secNotices()}${secDocs()}
   <div class="card" style="margin-top:18px"><h2>PDFs públicos</h2><p class="note">Os PDF das classificações ficam na pasta pública do Google Drive. Sempre que alguém com sessão grava alterações, os PDFs que mudaram são atualizados automaticamente (mantêm o mesmo link). Na página, qualquer pessoa pode também descarregar o PDF de cada classificação.</p>${CAP.gas?`<div class="row" style="margin-top:8px"><button data-act="pdfdrive">Atualizar PDFs no Drive agora</button><span class="note pdfst">${V.pdfStatus?' · '+esc(V.pdfStatus):''}</span></div>`:''}
   <label class="f" style="margin-top:8px">Link da pasta partilhada (Google Drive)<input id="pdfLink" value="${esc(S.pdfLink||'')}" placeholder="https://drive.google.com/drive/folders/..."></label>
   <div class="row" style="margin-top:8px"><button class="pri" data-act="savepdflink">Gravar link</button>${CAP.downloads?`<select id="pdfStage">${S.stages.filter(x=>S.races.some(r=>r.stage===x.id)).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select><label class="row" style="gap:6px"><input type="checkbox" id="pdfRank" checked> com ranking</label><button data-act="pdfzip">Descarregar .zip da etapa</button>`:''}</div></div>
   <div class="card" style="margin-top:18px"><h2>Calendário</h2><div class="scroll"><table><thead><tr><th>#</th><th>Etapa</th><th>Código</th><th>Clube organizador</th><th>Datas</th><th>PAR</th><th>Nota pública</th></tr></thead><tbody>
   ${S.stages.map((s,i)=>`<tr><td>${i+1}</td><td><input data-stg="${s.id}" data-f="name" value="${esc(s.name)}" style="width:10em"></td><td><input class="small" data-stg="${s.id}" data-f="code" value="${esc(s.code)}" style="width:4em"></td>
     <td><select data-stg="${s.id}" data-f="club"><option value="">a definir</option>${S.clubs.map(k=>`<option value="${k.code}" ${k.code===s.club?'selected':''}>${esc(k.code)}</option>`).join('')}</select></td>
     <td><input data-stg="${s.id}" data-f="dates" value="${esc(s.dates)}" placeholder="ex.: 30 e 31 jan" style="width:10em"></td><td><input type="checkbox" data-stg="${s.id}" data-f="par" ${s.par?'checked':''}></td>
     <td><input data-stg="${s.id}" data-f="note" value="${esc(s.note||'')}" style="width:14em"></td></tr>`).join('')}</tbody></table></div>
   <div class="row" style="margin-top:12px"><button class="pri" data-act="saveadmin">Gravar calendário e regras</button></div></div>`;
}

/* ---------- rascunho (sobrevive ao recarregamento) ---------- */
function stash(obj){ try{ sessionStorage.setItem('ca_draft', JSON.stringify(obj)); }catch(e){} }
function readDraft(){ try{ return JSON.parse(sessionStorage.getItem('ca_draft')||'null'); }catch(e){ return null; } }
function clearDraft(){ try{ sessionStorage.removeItem('ca_draft'); }catch(e){} }
/* Trabalho por gravar ao terminar a sessão.
   - Regata a meio (rascunho): pode ficar guardada neste dispositivo, só para o mesmo utilizador; volta quando ele entrar outra vez.
   - Alterações em tabelas (inscritos, presenças, utilizadores…): avisa para gravar antes de sair. */
let DIRTY=false, LEAVING=false;
document.addEventListener('input', ev=>{ const t=ev.target; if(CAP.code&&t.closest&&t.closest('#root')&&(t.dataset.ent||t.dataset.pres||t.dataset.reg||t.dataset.usr)) DIRTY=true; });
window.addEventListener('beforeunload', ev=>{ if(!LEAVING&&CAP.code&&(DIRTY||V.editor?.lines?.length)){ ev.preventDefault(); ev.returnValue=''; } });
function draftPendente(){ const d=readDraft(); if(!d||!d.race) return null; const r=S.races.find(x=>x.id===d.race.id); return r&&r.at===d.race.at?null:d; }
const rascKey = () => CAP.user?'ca_rasc_'+CAP.user:'';
function guardarRascunho(){ const d=draftPendente(), k=rascKey(); if(!d||!k) return; try{ d.savedAt=nowTxt(); localStorage.setItem(k,JSON.stringify(d)); }catch(e){} }
function trazerRascunho(){ const k=rascKey(); if(!k) return; try{ const t=localStorage.getItem(k); if(t){ sessionStorage.setItem('ca_draft',t); localStorage.removeItem(k); } }catch(e){} }
async function terminarSessao(){ try{ await rascFlushAll(); }catch(e){} const tk=CAP.code; if(tk){ try{ await Promise.race([gasCall('sair',tk), new Promise(r=>setTimeout(r,2500))]); }catch(e){} }
  NASC.m=null; CAP.code=''; CAP.me=null; CAP.user=''; V.role='public'; LEAVING=true;
  try{ ['ca_ses','ca_draft','ca_view'].forEach(k=>sessionStorage.removeItem(k)); }catch(e){}
  history.replaceState(null,'',location.pathname+'#inicio'); location.reload(); }
function avisoSair(){ const d=draftPendente(); if(V.editor) stash({race:editorToRace(V.editor,true)}); const dd=draftPendente();
  const txt=dd?`Há uma regata por gravar (${esc(cls(dd.race.cls)?.name||'')} R${esc(dd.race.n)}). Pode guardá-la como rascunho neste dispositivo: volta a aparecer quando ${esc(CAP.me||'este utilizador')} entrar outra vez. Mais ninguém a vê.`
    :'Tem alterações nesta página que ainda não foram gravadas. Volte e carregue em «Gravar», ou saia sem gravar.';
  const b=dd?'<button class="pri" data-act="sairrasc">Sair e guardar rascunho</button><button data-act="sairmesmo">Sair sem guardar</button>':'<button data-act="sairmesmo">Sair sem gravar</button>';
  const el=document.createElement('div'); el.className='dlg'; el.id='dlg';
  el.innerHTML=`<div class="card" role="dialog" aria-modal="true"><p>${txt}</p><div class="row">${b}<button class="${dd?'':'pri'}" data-act="dlgno">Voltar</button></div></div>`; document.body.append(el); }
function draftBanner(){ if(V.editor) return ''; const d=readDraft(); if(!d||!d.race) return '';
  const r=S.races.find(x=>x.id===d.race.id); if(r&&r.at===d.race.at){ clearDraft(); return ''; }
  return `<div class="msg warn">Há uma regata que não ficou gravada (${esc(cls(d.race.cls)?.name)} R${d.race.n}). <button class="sm" data-act="restore">Recuperar</button> <button class="sm ghost" data-act="dropdraft">Descartar</button></div>`; }

/* ---------- publicação ---------- */
const HEAD = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Campeonato do Algarve</title><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Semi+Condensed:wght@500;600;700&display=swap" rel="stylesheet">';
function buildDoc(st){
  const css=document.getElementById('css').textContent, app=document.getElementById('app').textContent;
  const json=JSON.stringify(st).replace(/</g,'\\u003c');
  return '<!DOCTYPE html>\n<html lang="pt">\n<head>'+HEAD+'<style id="css">'+css+'</style></head>\n<body><div id="root"></div>\n<script type="application/json" id="state">'+json+'<\/script>\n<script id="app">'+app+'<\/script>\n</body></html>';
}
function gasCall(fn,...args){
  if(window.GAS&&GAS.api) return fetch(GAS.api,{method:'POST',credentials:'omit',headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({fn,args})}).then(r=>{ if(!r.ok) throw new Error('HTTP '+r.status); return r.text(); });
  return new Promise((res,rej)=>{ google.script.run.withSuccessHandler(res).withFailureHandler(rej)[fn](...args); }); }
async function saveGas(){
  V.msg=['warn','A gravar…']; render();
  try{ const r=JSON.parse(await gasCall('guardarEstado', JSON.stringify(S,(k,v)=>k==='_nasc'||k==='nasc'?undefined:v), S.rev||0, CAP.code||''));
    if(r.ok){ S.rev=r.rev; DIRTY=false; V.msg=['ok','Gravado. Já está visível na página pública.']; render(); agendarPdfs(); return true; }
    V.msg=['err', r.code==='conflict'?'Outra pessoa gravou entretanto. Recarregue a página e repita a alteração.':r.code==='denied'?'A sessão expirou ou não tem permissão. Saia e entre outra vez.':'Não foi possível gravar ('+r.code+').']; render(); return false;
  }catch(e){ V.msg=['err','Não foi possível gravar: '+String(e&&e.message||e)]; render(); return false; } }
async function save(logTxt){
  if(CAP.gas){ if(logTxt){ S.log=(S.log||[]).concat([{at:nowTxt(),txt:logTxt}]).slice(-40); } S.updated=new Date().toISOString(); return saveGas(); }
  if(!CAP.artifact){ V.msg=['err','Gravar não está disponível nesta vista.']; render(); return false; }
  if(logTxt){ S.log=(S.log||[]).concat([{at:nowTxt(),txt:logTxt}]).slice(-40); }
  S.updated=new Date().toISOString();
  try{ sessionStorage.setItem('ca_view',JSON.stringify({route:V.route,sec:V.sec,cls:V.cls,stage:V.stage})); }catch(e){}
  V.msg=['warn','A gravar…']; render();
  try{ await CAP.artifact.publish(buildDoc(S)); return true; }
  catch(e){
    if(e?.code==='conflict') V.msg=['warn','Outra pessoa gravou ao mesmo tempo. A página vai recarregar com a versão dela; se a sua alteração não aparecer, repita-a.'];
    else if(e?.code==='not_writer'||e?.code==='not_granted') V.msg=['err','Esta conta só pode ver a página. Peça à ARVS acesso de edição.'];
    else if(e?.code==='rate_limited') V.msg=['err','Gravações demasiado seguidas. Espere um minuto e tente outra vez.'];
    else V.msg=['err','Não foi possível gravar ('+(e?.code||'erro')+'). Tente outra vez.'];
    render(); return false; }
}

/* ---------- leitura da fotografia ---------- */
async function readPhoto(file){
  const E=V.editor; if(!E) return;
  E.reading='a enviar a fotografia'; render();
  try{ if(CAP.assets){ const a=await CAP.assets.upload(file); E.photo=a.id; E.photoUrl=a.url; } else { E.photoUrl=URL.createObjectURL(file); } }catch(e){ E.photoUrl=URL.createObjectURL(file); }
  E.reading='o Claude está a ler as velas (pode levar até um minuto)'; render();
  const c=cls(E.cls), list=S.entries[E.cls].map(e=>e.sail+' '+e.name).join('\n');
  const prompt=`Estás a ajudar o secretariado de uma regata de vela ligeira (Campeonato do Algarve). A imagem é uma folha de chegadas escrita à mão pela Comissão de Regata. Classe: ${c.name}. Regata: ${E.n} da etapa de ${stage(E.stage).name}.
Lê os números de vela pela ordem de chegada (de cima para baixo, e coluna a coluna se houver várias). Ao lado de alguns números pode haver códigos: DNF, DNS, OCS, UFD, BFD, RET, DSQ, DNC. Barcos com código podem estar no fim da lista.
Se a folha tiver várias classes ou regatas, lê só a da classe e regata indicadas, se as conseguires distinguir; caso contrário lê tudo e explica em "notas".
Números de vela inscritos nesta classe (usa-os só para desfazer dúvidas de leitura, nunca para acrescentar barcos que não estão na folha):
${list}
Se um número não estiver na lista, ou se a leitura for incerta, escreve-o como o lês e marca "duvida": true. Não inventes linhas.
Responde só com JSON neste formato: {"linhas":[{"vela":"2805","codigo":"","duvida":false,"nota":""}],"notas":""}`;
  try{
    const out=await CAP.sample.json(prompt,{images:[file],modelTier:E.careful?'complex':'default'});
    const lines=Array.isArray(out?.linhas)?out.linhas:[];
    E.lines=lines.map(x=>{ const sail=String(x.vela??'').trim(); const m=S.entries[E.cls].filter(e=>normSail(e.sail)===normSail(sail));
      let code=String(x.codigo||'').toUpperCase().trim(); if(code&&!CODES.includes(code)) code='';
      return {k:uid(),sail,e:m.length===1?m[0].id:'',code,doubt:!!x.duvida||m.length!==1,nota:String(x.nota||'').slice(0,140),tie:false}; });
    E.notes=String(out?.notas||'').slice(0,300); E.reading=null;
    if(!E.lines.length) V.msg=['warn','A leitura não encontrou velas. Escreva-as à mão ou tente outra fotografia.']; else V.msg=['ok',`Lidas ${E.lines.length} linhas. Confira as marcadas com ? ou ! antes de publicar.`];
  }catch(e){ E.reading=null;
    const t={not_granted:'A leitura com o Claude não foi autorizada nesta conta.',rate_limited:'Limite de utilização do Claude atingido. Escreva as velas à mão ou tente mais tarde.',image_rejected:'A fotografia não foi aceite. Tente outra (JPEG ou PNG).',invalid_json:'A leitura falhou. Tente outra vez ou use a leitura cuidadosa.'};
    V.msg=['err',t[e?.code]||'A leitura falhou ('+(e?.code||'erro')+'). Tente outra vez.']; }
  stash({race:editorToRace(E,true)}); render();
}
function editorToRace(E,draft){ return {id:E.id,stage:E.stage,cls:E.cls,n:E.n,photo:E.photo||null,status:'provisoria',by:CAP.me||null,at:draft?'draft':nowTxt(),
  results:E.lines.filter(l=>l.e).map(l=>{ const o={e:l.e,sail:l.sail}; if(l.code) o.code=l.code; if(l.tie) o.tie=true; if(l.pts&&l.code==='RDG') o.pts=l.pts; if(l.jury) o.jury=l.jury; return o; })}; }
function openEditor(r){ const lines=r.results.map(x=>({k:uid(),sail:x.sail||entryById(r.cls,x.e).sail,e:x.e,code:x.code||'',tie:!!x.tie,doubt:false,pts:x.pts,jury:x.jury}));
  V.editor={id:r.id,stage:r.stage,cls:r.cls,n:r.n,photo:r.photo,photoUrl:r.photo?'/_blob/'+r.photo:null,lines,careful:false}; }

/* ---------- Júri, documentos privados das etapas e utilizadores (servidor Google) ---------- */
const CARGOS={PCR:'Presidente da Comissão de Regatas',MCR:'Membro da Comissão de Regatas',PCP:'Presidente da Comissão de Protestos',MCP:'Membro da Comissão de Protestos'};
const isJuizDe = st => V.role==='juiz' && !!(CAP.nom||{})[st.id];
const canDocs = st => canStage(st) || isJuizDe(st);
function viewJuri(){
  const nom=CAP.nom||{}, mine=S.stages.filter(st=>nom[st.id]);
  return `<section class="band"><div class="wrap"><h1>Júri</h1><p class="note" style="margin-bottom:14px">${esc(CAP.me||'')}</p>
   ${V.msg?`<div class="msg ${V.msg[0]}">${esc(V.msg[1])}</div>`:''}
   <div class="card"><h2>As minhas nomeações ${esc(S.season)}</h2>${mine.length?`<div class="scroll"><table><thead><tr><th>Etapa</th><th>Datas</th><th>Clube organizador</th><th>Cargo</th></tr></thead><tbody>${mine.map(st=>`<tr><td><b>${esc(st.name)}</b></td><td>${esc(st.dates||'a definir')}</td><td>${esc(clubName(st.club)||'a definir')}</td><td>${esc(CARGOS[nom[st.id]]||nom[st.id])}</td></tr>`).join('')}</tbody></table></div>`:'<p class="mute">Não tem nomeações nesta época.</p>'}</div>
   ${mine.length?`<div style="margin-top:18px">${secDocsPriv(isJuizDe)}</div>`:''}
   <div style="margin-top:18px"><h2>Pedidos ao júri</h2>${secJuriGest(isJuizDe)}</div>
   <div class="card" style="margin-top:18px"><h2>Atletas inscritos</h2><p class="note">Só para consulta. A data de nascimento completa só se vê com sessão iniciada.</p>${clsTabs(V.cls)}${tabAtletasLeitura(V.cls)}</div></div></section>`;
}
const DOCS_P={}; let docsLoading={};
async function loadDocs(stId){ if(docsLoading[stId]) return; docsLoading[stId]=true;
  try{ const r=JSON.parse(await gasCall('docsEtapa',stId,CAP.code||'')); DOCS_P[stId]=r.ok?r.docs:{err:r.code}; }
  catch(e){ DOCS_P[stId]={err:String(e&&e.message||e)}; } finally{ docsLoading[stId]=false; render(); } }
const fmtSize = b => b>1048576?(b/1048576).toFixed(1)+' MB':Math.max(1,Math.round(b/1024))+' KB';
function secDocsPriv(filt){
  const list=S.stages.filter(filt); if(!list.length) return '<div class="empty">Não tem etapas atribuídas.</div>';
  if(!list.some(s=>s.id===V.stage)) V.stage=list[0].id;
  const st=stage(V.stage), d=DOCS_P[st.id]; if(d===undefined) loadDocs(st.id);
  return `<div class="tabs" role="group" aria-label="Etapa">${list.map(s=>`<button class="tab" data-stage="${s.id}" aria-pressed="${s.id===V.stage}">${esc(s.name)}</button>`).join('')}</div>
   <div class="card"><h2>Documentos privados · ${esc(st.name)}</h2><p class="note">Só veem estes documentos a ARVS, o clube organizador e os juízes nomeados para esta etapa.</p>
   ${d===undefined?'<p class="mute">A carregar…</p>':d.err?`<div class="msg err">Não foi possível abrir a lista (${esc(d.err)}).</div>`:d.length?`<div class="scroll"><table><thead><tr><th>Documento</th><th>Tamanho</th><th>Carregado</th><th></th></tr></thead><tbody>${d.map(f=>`<tr><td><b>${esc(f.name)}</b></td><td>${fmtSize(f.size||0)}</td><td>${esc(fmtAt(f.at))}${f.by?' · '+esc(f.by):''}</td><td class="row" style="gap:6px"><button class="sm" data-act="docopen" data-id="${esc(f.id)}">Abrir</button>${f.del?`<button class="sm ghost" data-act="docdel" data-id="${esc(f.id)}">Apagar</button>`:''}</td></tr>`).join('')}</tbody></table></div>`:'<p class="mute">Ainda não há documentos nesta etapa.</p>'}
   <div class="row" style="margin-top:12px"><label class="f">Carregar documento (até 20 MB)<input type="file" id="docUp"></label></div></div>`;
}
async function docUpload(file){
  const st=stage(V.stage); if(!st||!file) return; if(file.size>20*1048576){ V.msg=['err','O ficheiro tem mais de 20 MB.']; render(); return; }
  V.msg=['warn','A carregar '+file.name+'…']; render();
  try{ const b64=u8b64(new Uint8Array(await file.arrayBuffer()));
    const r=JSON.parse(await gasCall('carregarDoc',st.id,file.name,file.type||'application/octet-stream',b64,CAP.code||''));
    V.msg=r.ok?['ok','Documento carregado.']:['err','Não foi possível carregar ('+r.code+').']; }
  catch(e){ V.msg=['err','Não foi possível carregar: '+String(e&&e.message||e)]; }
  delete DOCS_P[st.id]; render(); }
async function docOpen(id,btn){
  const st=stage(V.stage), w=window.open('','_blank'); const label=btn.textContent; btn.disabled=true; btn.textContent='A abrir…';
  try{ const r=JSON.parse(await gasCall('abrirDoc',st.id,id,CAP.code||'')); if(!r.ok) throw new Error(r.code);
    const bin=atob(r.b64), u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    const url=URL.createObjectURL(new Blob([u8],{type:r.mime||'application/octet-stream'}));
    if(w&&/^(application\/pdf|image\/|text\/)/.test(r.mime||'')) w.location=url;
    else { if(w) w.close(); const a=document.createElement('a'); a.href=url; a.download=r.name||'documento'; document.body.appendChild(a); a.click(); a.remove(); }
    setTimeout(()=>URL.revokeObjectURL(url),120000); }
  catch(e){ if(w) w.close(); V.msg=['err','Não foi possível abrir o documento ('+String(e&&e.message||e)+').']; render(); }
  finally{ btn.disabled=false; btn.textContent=label; } }
/* Utilizadores: só a ARVS vê e altera (lidos do servidor, nunca ficam nos dados públicos) */
let USERS=null, usersLoading=false;
async function loadUsers(){ if(usersLoading) return; usersLoading=true;
  try{ const r=JSON.parse(await gasCall('listarUtilizadores',CAP.code||''));
    USERS=r.ok?Object.keys(r.users).sort().map(k=>Object.assign({user:k},r.users[k])):{err:r.code}; }
  catch(e){ USERS={err:String(e&&e.message||e)}; } finally{ usersLoading=false; render(); } }
const genPass = () => { const a='abcdefghjkmnpqrstuvwxyz', n='23456789'; let p=''; for(let i=0;i<4;i++) p+=a[Math.floor(Math.random()*a.length)]; p+='-'; for(let i=0;i<4;i++) p+=n[Math.floor(Math.random()*n.length)]; return p; };
const userTipo = u => u.tipo||(u.clube==='ARVS'?'arvs':'clube');
function secUsers(){
  if(USERS===null){ loadUsers(); return '<p class="mute">A carregar utilizadores…</p>'; }
  if(USERS.err) return `<div class="msg err">Não foi possível ler os utilizadores (${esc(USERS.err)}).</div>`;
  const row=(u,i)=>{ const t=userTipo(u);
    return `<tr><td><input data-usr="${i}" data-f="user" value="${esc(u.user)}" style="width:11em" autocomplete="off"></td>
     <td><input data-usr="${i}" data-f="senha" value="${esc(u.senha)}" style="width:8em" autocomplete="off"> <button class="sm ghost" data-act="usrgen" data-i="${i}" title="Gerar nova palavra-passe">↻</button></td>
     <td><input data-usr="${i}" data-f="nome" value="${esc(u.nome)}" style="width:13em"></td>
     <td><select data-usr="${i}" data-f="tipo">${[['arvs','ARVS'],['clube','Clube'],['juiz','Juiz']].map(([k,l])=>`<option value="${k}" ${t===k?'selected':''}>${l}</option>`).join('')}</select></td>
     <td>${t==='clube'?`<select data-usr="${i}" data-f="clube">${S.clubs.filter(c=>c.code!=='ARVS').map(c=>`<option value="${c.code}" ${c.code===u.clube?'selected':''}>${esc(c.code)}</option>`).join('')}</select>`:t==='juiz'?`<input class="small" data-usr="${i}" data-f="ld" value="${esc(u.ld||'')}" placeholder="L.D." style="width:5em">`:'<span class="mute">tudo</span>'}</td>
     <td>${t==='juiz'?S.stages.map(st=>`<label class="row" style="gap:4px;display:inline-flex;margin:0 8px 4px 0">${esc(st.name)} <select data-usr="${i}" data-f="nom" data-st="${st.id}"><option value=""></option>${Object.keys(CARGOS).map(k=>`<option value="${k}" ${(u.nomeacoes||{})[st.id]===k?'selected':''} title="${esc(CARGOS[k])}">${k}</option>`).join('')}</select></label>`).join(''):''}</td>
     <td><button class="sm ghost" data-act="usrdel" data-i="${i}">Retirar</button></td></tr>`; };
  return `<div class="card"><h2>Utilizadores e palavras-passe</h2><p class="note">Só a ARVS vê esta lista. Cargos: ${Object.entries(CARGOS).map(([k,v])=>`<b>${k}</b> ${esc(v)}`).join(' · ')}. Ao mudar a palavra-passe ou retirar um utilizador, a sessão dele termina na ação seguinte.</p>
   <div class="scroll"><table><thead><tr><th>Utilizador</th><th>Palavra-passe</th><th>Nome</th><th>Tipo</th><th>Clube / L.D.</th><th>Nomeações</th><th></th></tr></thead><tbody>${USERS.map(row).join('')}</tbody></table></div>
   <div class="row" style="margin-top:12px"><button data-act="usradd">+ Novo utilizador</button><button class="pri" data-act="usrsave">Gravar utilizadores</button><button class="ghost" data-act="usrreload">Recarregar</button></div></div>`;
}
function readUsers(){ if(!Array.isArray(USERS)) return; document.querySelectorAll('[data-usr]').forEach(i=>{ const u=USERS[+i.dataset.usr]; if(!u) return; const f=i.dataset.f, v=i.value.trim();
  if(f==='nom'){ u.nomeacoes=u.nomeacoes||{}; if(v) u.nomeacoes[i.dataset.st]=v; else delete u.nomeacoes[i.dataset.st]; }
  else if(f==='tipo'){ u.tipo=v; if(v==='arvs') u.clube='ARVS'; else if(v==='juiz') u.clube='JURI'; else if(!u.clube||u.clube==='ARVS'||u.clube==='JURI') u.clube=(S.clubs.find(c=>c.code!=='ARVS')||{}).code||''; }
  else u[f]=v; }); }
async function saveUsers(){
  readUsers(); const map={}, seen={};
  for(const u of USERS){ const k=String(u.user||'').trim().toLowerCase(); if(!k){ V.msg=['err','Há um utilizador sem nome de utilizador.']; return render(); }
    if(seen[k]){ V.msg=['err','O utilizador "'+k+'" está repetido.']; return render(); } seen[k]=1;
    if(String(u.senha||'').length<4){ V.msg=['err','A palavra-passe de "'+k+'" tem de ter pelo menos 4 caracteres.']; return render(); }
    const t=userTipo(u), o={senha:u.senha,nome:u.nome||k,tipo:t,clube:t==='arvs'?'ARVS':t==='juiz'?'JURI':u.clube};
    if(t==='juiz'){ o.ld=u.ld||''; o.nomeacoes=u.nomeacoes||{}; } map[k]=o; }
  V.msg=['warn','A gravar utilizadores…']; render();
  try{ const r=JSON.parse(await gasCall('gravarUtilizadores',map,CAP.code||''));
    V.msg=r.ok?['ok','Utilizadores gravados.']:['err',r.code==='lockout'?'Tem de ficar pelo menos um utilizador ARVS (e o seu).':'Não foi possível gravar ('+r.code+').'];
    if(r.ok){ USERS=null; } }
  catch(e){ V.msg=['err','Não foi possível gravar: '+String(e&&e.message||e)]; }
  render(); }
/* ---------- eventos ---------- */
function lineOf(k){ return V.editor.lines.find(l=>l.k===k); }
document.addEventListener('click', async ev=>{
  const t=ev.target.closest('button,[data-gocls],[data-gostage]'); if(!t) return;
  if(t.dataset.gocls){ V.cls=t.dataset.gocls; return; }
  if(t.dataset.gostage){ V.stage=t.dataset.gostage; if(location.hash==='#etapas'){ ev.preventDefault(); render(); } return; }
  if(t.dataset.cls){ V.cls=t.dataset.cls; V.cat=''; render(); return; }
  if(t.dataset.cat!==undefined&&t.classList.contains('chip')){ V.cat=t.dataset.cat; render(); return; }
  if(t.dataset.rk){ V.rk=t.dataset.rk; render(); return; }
  if(t.dataset.stage){ V.stage=t.dataset.stage; render(); return; }
  if(t.dataset.hseason){ V.hseason=+t.dataset.hseason; V.hcls=null; render(); return; }
  if(t.dataset.hcls){ V.hcls=t.dataset.hcls; render(); return; }
  if(t.dataset.sec){ V.sec=t.dataset.sec; V.msg=null; V.editor=null; render(); return; }
  const a=t.dataset.act; if(!a) return; const E=V.editor;
  if(a==='pdf'){ makePdf(t); return; }
  if(a==='pdfzip'){ exportZip(t); return; }
  if(a==='adddoc'){ const u=$('#dUrl').value.trim(), ti=$('#dTitle').value.trim(); if(!ti||!okUrl(u)){ V.msg=['err','Indica o título e um link que comece por https://']; render(); return; }
    S.docs=S.docs||[]; S.docs.push({id:'d'+Date.now().toString(36),type:$('#dType').value,title:ti,stage:$('#dStage').value,url:u}); await save('Documento publicado: '+ti); return; }
  if(a==='gasentrar'){ const u=($('#gasUser')||{}).value||'', pw=($('#gasPass')||{}).value||''; if(u.trim()&&pw) await gasEntrar(u.trim(),pw); return; }
  if(a==='pdfdrive'){ publicarPdfsDrive(); return; }
  if(a==='saveslist'){ readStageList(); const st=nextStage(); await save(`Inscritos na etapa ${st?st.name:''} · ${cls(V.cls).name} (${CAP.me||V.club||''})`); return; }
  if(a==='docopen'){ docOpen(t.dataset.id,t); return; }
  if(a==='docdel'){ askConfirm('Apagar este documento da etapa?',async()=>{ const st=stage(V.stage); try{ const r=JSON.parse(await gasCall('apagarDoc',st.id,t.dataset.id,CAP.code||'')); V.msg=r.ok?['ok','Documento apagado.']:['err','Não foi possível apagar ('+r.code+').']; }catch(e){ V.msg=['err','Não foi possível apagar.']; } delete DOCS_P[st.id]; render(); }); return; }
  if(a==='usradd'){ readUsers(); USERS.push({user:'',senha:genPass(),nome:'',tipo:'juiz',clube:'JURI',nomeacoes:{}}); render(); return; }
  if(a==='usrdel'){ readUsers(); USERS.splice(+t.dataset.i,1); render(); return; }
  if(a==='usrgen'){ readUsers(); USERS[+t.dataset.i].senha=genPass(); render(); return; }
  if(a==='usrsave'){ saveUsers(); return; }
  if(a==='usrreload'){ USERS=null; V.msg=null; render(); return; }
  if(a==='gassair'){ if(V.editor?.lines?.length||draftPendente()||DIRTY){ avisoSair(); return; } await terminarSessao(); return; }
  if(a==='sairrasc'){ closeDlg(); guardarRascunho(); await terminarSessao(); return; }
  if(a==='pedform'){ V.pedForm=!V.pedForm; JURI.sent=null; JURI.ferr=null; render(); return; }
  if(a==='quadroreload'){ JURI.q=null; render(); return; }
  if(a==='pedenviar'){ await enviarPedido(); return; }
  if(a==='pedreload'){ await rascFlushAll(); JURI.full=null; render(); return; }
  if(a==='pedsave'){ await pedGravar(t.dataset.id); return; }
  if(a==='przsave'){ await prazoGravar(); return; }
  if(a==='apladd'){ aplSet(t.dataset.id,L=>L.push({race:'',e:'',code:'DSQ'})); render(); return; }
  if(a==='apldel'){ aplSet(t.dataset.id,L=>L.splice(+t.dataset.i,1)); render(); return; }
  if(a==='rascusar'){ JURI.use[t.dataset.id]=true; render(); return; }
  if(a==='rascdel'){ const id=t.dataset.id; try{ await gasCall('rascunho',CAP.code,'ped:'+id,null); }catch(e){} if(JURI.rasc) delete JURI.rasc['ped:'+id]; render(); return; }
  if(a==='sairmesmo'){ closeDlg(); await terminarSessao(); return; }
  if(a==='addnotice'){ const ti=$('#nTitle').value.trim(), tx=$('#nText').value.trim(), u=$('#nUrl').value.trim();
    if(!ti){ V.msg=['err','Escreva o título do aviso.']; render(); return; } if(u&&!okUrl(u)){ V.msg=['err','O link tem de começar por https://']; render(); return; }
    S.notices=S.notices||[]; S.notices.push({id:'n'+Date.now().toString(36),at:new Date().toISOString(),stage:$('#nStage').value,title:ti,text:tx,url:u}); await save('Aviso publicado: '+ti); return; }
  if(a==='rmnotice'){ S.notices=(S.notices||[]).filter(n=>n.id!==t.dataset.id); await save(); return; }
  if(a==='rmdoc'){ S.docs=(S.docs||[]).filter(d=>d.id!==t.dataset.id); await save(); return; }
  if(a==='wixfetch'){ await wixFetch(); return; }
  if(a==='regok'||a==='regno'||a==='regall'){ readRegInputs();
    const vis=regsVisible(), pick=a==='regall'?vis.filter(r=>!regProblems(r).length):vis.filter(r=>r.sid===t.dataset.id);
    if(!pick.length){ V.msg=['err','Não há inscrições completas para aceitar. Escolha a classe e o clube em falta.']; render(); return; }
    if(a!=='regno'){ const bad=pick.filter(r=>regProblems(r).length); if(bad.length){ V.msg=['err',`${bad[0].name||'Inscrição'}: ${regProblems(bad[0]).join(', ')}.`]; render(); return; }
      if(!isAdmin()&&pick.some(r=>r.club!==V.club)){ V.msg=['err','Só pode aceitar atletas do seu clube.']; render(); return; }
      pick.forEach(acceptReg); V.msg=['ok',`${pick.length} atleta(s) aceite(s).`]; await save(`Inscrições online: ${pick.length} atleta(s) inscrito(s)`); return; }
    askConfirm(`Recusar a inscrição de ${pick[0].name||'este atleta'}?`, async()=>{ pick.forEach(r=>r.status='rej'); await save(); }); return; }
  if(a==='savewix'){ const w=S.wix||{}; for(const k of ['indUrl','teamUrl']){ const v=$('#'+k).value.trim(); if(v&&!okUrl(v)){ V.msg=['err','Os links têm de começar por https://']; render(); return; } w[k]=v; } S.wix=w; await save(); return; }
  if(a==='savepdflink'){ const v=$('#pdfLink').value.trim(); if(v&&!/^https:\/\//.test(v)){ V.msg=['err','O link tem de começar por https://']; render(); return; } S.pdfLink=v; await save(); return; }
  if(a==='request'){ const club=$('#reqClub').value; S.pending=S.pending||{}; S.pending[CAP.me]={club,at:nowTxt()}; await save(); return; }
  if(a==='newrace'){ const n=racesOf(V.cls,V.stage).length+1; V.editor={id:uid(),stage:V.stage,cls:V.cls,n,lines:[],careful:false}; V.msg=null; render(); return; }
  if(a==='closeeditor'){ V.editor=null; V.msg=null; clearDraft(); render(); return; }
  if(a==='editrace'){ openEditor(S.races.find(r=>r.id===t.dataset.id)); V.msg=null; render(); return; }
  if(a==='delrace'){ const r=S.races.find(x=>x.id===t.dataset.id); askConfirm(`Apagar a regata R${r.n} de ${cls(r.cls).name}?`, async()=>{ S.races=S.races.filter(x=>x!==r); renumber(r.cls,r.stage); await save(`${cls(r.cls).name} · ${stage(r.stage).name} · regata R${r.n} apagada`); }); return; }
  if(a==='up'||a==='down'){ const L=E.lines, i=L.findIndex(l=>l.k===t.dataset.k), j=a==='up'?i-1:i+1; if(j>=0&&j<L.length){ [L[i],L[j]]=[L[j],L[i]]; } stash({race:editorToRace(E,true)}); render(); return; }
  if(a==='rmline'){ E.lines=E.lines.filter(l=>l.k!==t.dataset.k); render(); return; }
  if(a==='addline'){ const sail=$('#addSail').value.trim(); if(!sail) return; const m=S.entries[E.cls].filter(e=>normSail(e.sail)===normSail(sail));
    const fins=E.lines.filter(l=>!l.code||l.code==='SCP').length; E.lines.splice(fins,0,{k:uid(),sail,e:m.length===1?m[0].id:'',code:'',tie:false,doubt:m.length!==1}); render(); return; }
  if(a==='addcode'){ const e=entryById(E.cls,t.dataset.e); const l={k:uid(),sail:e.sail,e:e.id,code:t.dataset.code,tie:false};
    if(l.code) E.lines.push(l); else { const fins=E.lines.filter(x=>!x.code||x.code==='SCP').length; E.lines.splice(fins,0,l); } render(); return; }
  if(a==='saverace'){
    const bad=E.lines.filter(l=>!l.e); const dup=E.lines.map(l=>l.e).filter((x,i,arr)=>x&&arr.indexOf(x)!==i);
    if(dup.length){ V.msg=['err','Há um atleta repetido na lista. Corrija antes de publicar.']; render(); return; }
    const go=async()=>{ const r=editorToRace(E,false); const i=S.races.findIndex(x=>x.id===r.id);
      if(i>=0){ r.status=S.races[i].status==='confirmada'?'provisoria':r.status; S.races[i]=r; } else S.races.push(r);
      stash({race:r}); V.editor=null; await save(`${cls(r.cls).name} · ${stage(r.stage).name} · regata R${r.n} publicada (provisória)`); };
    if(bad.length) askConfirm(`${bad.length} linha(s) sem atleta (vela não inscrita) não vão contar. Publicar assim?`, go); else await go(); return; }
  if(a==='confirm'||a==='unconfirm'){ const st=stage(V.stage); S.races.forEach(r=>{ if(r.stage===st.id) r.status=a==='confirm'?'confirmada':'provisoria'; });
    await save(`${st.name}: classificações ${a==='confirm'?'confirmadas':'reabertas'}`); return; }
  if(a==='presall'||a==='presnone'){ document.querySelectorAll('[data-pres]').forEach(i=>{ if(!i.disabled) i.checked=a==='presall'; }); return; }
  if(a==='savepres'){ const st=stage(V.stage); S.present[st.id]=S.present[st.id]||{}; document.querySelectorAll('[data-pres]').forEach(i=>{ if(!i.disabled){ if(i.checked) S.present[st.id][i.dataset.pres]=true; else delete S.present[st.id][i.dataset.pres]; } });
    await save(`${st.name} · ${cls(V.cls).name}: presenças atualizadas`); return; }
  if(a==='addent'){ S.entries[V.cls].push({id:V.cls+'-n'+uid(),sail:'',name:'NOVO ATLETA',ld:'',club:isAdmin()?'':V.club,cats:[]}); render(); return; }
  if(a==='delent'){ const e=entryById(V.cls,t.dataset.id); const used=S.races.some(r=>r.results.some(x=>x.e===e.id));
    if(used){ V.msg=['err',`${e.name} já tem resultados e não pode ser retirado. Fale com a ARVS.`]; render(); return; }
    askConfirm(`Retirar ${e.name} dos inscritos?`, async()=>{ S.entries[V.cls]=S.entries[V.cls].filter(x=>x!==e); await save(`${cls(V.cls).name}: inscrito retirado`); }); return; }
  if(a==='saveents'){ readEntryInputs(); const ch=[]; S.entries[V.cls].forEach(e=>{ if('_nasc' in e){ ch.push({k:nascKey(e),d:e._nasc}); delete e._nasc; } });
    const ok=await save(`${cls(V.cls).name}: inscritos atualizados`); if(ok&&ch.length) await saveNasc(ch); return; }
  if(a==='approve'){ const p=S.pending[t.dataset.id]; S.users=S.users||{}; S.users[t.dataset.id]={club:p.club}; delete S.pending[t.dataset.id]; await save(); return; }
  if(a==='reject'){ delete S.pending[t.dataset.id]; await save(); return; }
  if(a==='rmuser'){ delete S.users[t.dataset.id]; await save(); return; }
  if(a==='saveadmin'){ document.querySelectorAll('[data-stg]').forEach(i=>{ const s=stage(i.dataset.stg); s[i.dataset.f]=i.type==='checkbox'?i.checked:i.value.trim(); });
    const pl=v=>v.split(',').map(x=>parseInt(x,10)).filter(x=>!isNaN(x)); const et=pl($('#rEt').value), rk=pl($('#rRk').value); if(et.length) S.rules.etapa=et; if(rk.length) S.rules.ranking=rk;
    await save('Calendário atualizado'); return; }
  if(a==='restore'){ const d=readDraft(); if(d?.race){ openEditor(d.race); V.sec='chegadas'; V.stage=d.race.stage; V.cls=d.race.cls; } render(); return; }
  if(a==='dropdraft'){ clearDraft(); render(); return; }
  if(a==='dlgok'){ const f=V.pendingConfirm; V.pendingConfirm=null; closeDlg(); if(f) await f(); return; }
  if(a==='dlgno'){ V.pendingConfirm=null; closeDlg(); return; }
});
document.addEventListener('change', ev=>{
  const t=ev.target;
  if(t.id==='photoIn'&&t.files?.[0]){ readPhoto(t.files[0]); return; }
  if(t.id==='docUp'&&t.files?.[0]){ docUpload(t.files[0]); return; }
  if(t.dataset.usr&&t.dataset.f==='tipo'){ readUsers(); render(); return; }
  if(t.id==='careful'&&V.editor){ V.editor.careful=t.checked; return; }
  if(t.dataset.line&&V.editor){ const l=lineOf(t.dataset.line); if(!l) return;
    if(t.dataset.f==='sail'){ l.sail=t.value.trim(); const m=S.entries[V.editor.cls].filter(e=>normSail(e.sail)===normSail(l.sail)); l.e=m.length===1?m[0].id:''; l.doubt=m.length!==1; }
    else if(t.dataset.f==='e'){ l.e=t.value; l.doubt=false; }
    else if(t.dataset.f==='code'){ l.code=t.value; delete l.jury; if(l.code&&l.code!=='SCP'){ l.tie=false; V.editor.lines=V.editor.lines.filter(x=>x!==l).concat([l]); } }
    else if(t.dataset.f==='tie'){ l.tie=t.checked; }
    stash({race:editorToRace(V.editor,true)}); render(); }
});
function readEntryInputs(){ document.querySelectorAll('[data-ent]').forEach(i=>{ const e=S.entries[V.cls].find(x=>x.id===i.dataset.ent); if(!e) return;
  if(i.dataset.f==='cat'){ if(i.disabled) return; e.cats=(e.cats||[]).filter(k=>k!==i.dataset.cat); if(i.checked) e.cats.push(i.dataset.cat); }
  else if(i.dataset.f==='birth'){ if(i.disabled) return; const y=birthYear(i.value); if(y&&y>1900) e.birth=y; else delete e.birth; }
  else if(i.dataset.f==='nasc'){ if(i.disabled||i.value===(i.dataset.orig||'')) return; const d=i.value, y=birthYear(d); if(d&&y>1900) e.birth=y; else if(!d) delete e.birth; e._nasc=d; }
  else if(!i.disabled){ e[i.dataset.f]=i.dataset.f==='name'?i.value.trim().toUpperCase():i.value.trim(); } }); }
function renumber(clsId,stageId){ racesOf(clsId,stageId).forEach((r,i)=>r.n=i+1); }
function askConfirm(txt,fn){ V.pendingConfirm=fn; const d=document.createElement('div'); d.className='dlg'; d.id='dlg';
  d.innerHTML=`<div class="card" role="dialog" aria-modal="true"><p>${esc(txt)}</p><div class="row"><button class="pri" data-act="dlgok">Sim</button><button data-act="dlgno">Cancelar</button></div></div>`; document.body.append(d); }
function closeDlg(){ $('#dlg')?.remove(); }

/* ---------- arranque ---------- */
function render(){
  const r=V.route; const v=r==='ranking'?viewRanking():r==='etapas'?viewEtapas():r==='historico'?viewHistorico():r==='documentos'?viewDocumentos():r==='clubes'?viewClubes():viewInicio();
  $('#root').innerHTML=header()+loginBox()+'<main>'+v+'</main>'+`<footer class="band"><div class="wrap">Associação Regional de Vela do Sul · Campeonato do Algarve ${esc(S.season)}. Classificações oficiais publicadas também em Sailwave. ${S.updated?'Atualizado: '+esc(new Date(S.updated).toLocaleString('pt-PT')):''}${gasFootLink()}</div></footer>`;
  const cz=document.getElementById('coast'); if(cz){ coastRO.disconnect(); coastRO.observe(cz); drawCoast(); }
}
function route(){ const h=(location.hash||'#inicio').slice(1); V.route=['inicio','ranking','etapas','historico','documentos','clubes'].includes(h)?h:'inicio'; render(); window.scrollTo(0,0); }
window.addEventListener('hashchange', route);
route();
try{ const sv=JSON.parse(sessionStorage.getItem('ca_view')||'null'); if(sv){ sessionStorage.removeItem('ca_view'); Object.assign(V,{sec:sv.sec,cls:sv.cls,stage:sv.stage}); V.backTo=sv.route; } }catch(e){}
if(window.GAS){ CAP.gas=true;
  CAP.downloads={save:async({filename,data})=>{ const u=URL.createObjectURL(data); const a=document.createElement('a'); a.href=u; a.download=filename; a.target='_blank'; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(u); a.remove(); },60000); }};
  document.addEventListener('keydown',ev=>{ if(ev.key==='Enter'&&ev.target&&(ev.target.id==='gasPass'||ev.target.id==='gasUser')){ ev.preventDefault(); const u=($('#gasUser')||{}).value||'', pw=($('#gasPass')||{}).value||''; if(u.trim()&&pw) gasEntrar(u.trim(),pw); } });
  try{ const r0=JSON.parse(sessionStorage.getItem('ca_ses')||'null'); if(r0&&r0.token) gasSessao(r0); }catch(e){}
  render();
}
(async()=>{ try{ if(!window.claude?.use) return; const d=await claude.use('downloads');
  if(d){ CAP.downloads=d; if(['ranking','etapas','historico'].includes(V.route)||(V.route==='clubes'&&V.sec==='admin')) render(); } }catch(e){} })();
(async()=>{
  try{
    if(!window.claude?.use) return;
    const user=await claude.use('user'); if(!user) return;
    CAP.user=user;
    const canEdit=await user.canEdit().catch(()=>false); if(!canEdit) return;
    CAP.me=await user.id().catch(()=>null);
    const owner=await user.isOwner().catch(()=>false); const u0=S.users?.[CAP.me];
    CAP.artifact=await claude.use('artifact'); CAP.assets=await claude.use('assets'); CAP.sample=await claude.use('sample');
    if(owner||u0?.admin){ try{ CAP.mcp=await claude.use('mcp'); }catch(e){ CAP.mcp=null; } }
    if(CAP.sample){ const lim=await CAP.sample.limits().catch(()=>null); if(!lim?.images) CAP.sample=null; }
    const u=S.users?.[CAP.me];
    if(owner||u?.admin){ V.role='admin'; V.club='ARVS'; }
    else if(u){ V.role='club'; V.club=u.club; }
    else V.role=S.pending?.[CAP.me]?'pending':'editor';
    if(V.role==='admin'){ const ids=[...Object.keys(S.pending||{}),...Object.keys(S.users||{})];
      if(ids.length){ const ps=await user.profiles(ids).catch(()=>({})); ids.forEach(id=>CAP.names[id]=ps?.[id]?.name||''); } }
    if(V.backTo==='clubes'||readDraft()?.race) V.route='clubes';
    render();
  }catch(e){ console.log('capabilities', e); }
})();
}
