// Owner-facing projection only. Keeps exact v1 IDs and leaves the observation/store untouched.
const closed=new Set(['done','failed','interrupted','cancelled']);
const lower=s=>String(s??'').trim().toLocaleLowerCase();
const byTime=(a,b)=>Date.parse(b)-Date.parse(a);
const fieldLabel={running:'Working',waiting:'Waiting',planned:'Planned',done:'Finished',failed:'Failed',interrupted:'Interrupted',cancelled:'Cancelled',stale:'Last known',unverified:'Execution not confirmed'};
const groupState={running:'working',waiting:'waiting',planned:'planned',stale:'last-known',unverified:'last-known'};
const homePriority=['working','stalled','waiting','planned','last-known','finished'];
export const fieldSections=[['stalled','Stalled'],['working','Working'],['waiting','Waiting'],['last-known','Status not confirmed'],['planned','Planned'],['finished','Finished']];
const count=(n,s)=>n+' '+s+(n===1?'':'s');
/**
 * @cc [owner:inbox-maintainers,label:product] inbox.home-scoped-fact
 * A closed record MUST separate the observation of execution from a recorded dependency and retain the original scope/time of its one primary fact. (2026-12-28, Folded Field Notes R10)
 */
export function createFieldIndex(vm,{owned,ended,workerTerminal,titleOf,firstSentence}) {
 const cache=new WeakMap();
 function record(p){
  if(cache.has(p))return cache.get(p);
  const state=vm.state(p),isEnded=ended(p),old=state==='stale',uncertain=state==='unverified',owner=vm.primary(p),own=owned(p);
  const eligible=own.filter(w=>!workerTerminal(w)&&(p.waitingOn!=='child'||w.role==='child')),live=eligible.filter(vm.executing),stuck=eligible.filter(vm.blocked);
  const prefer=items=>items.find(w=>w===owner)||[...items].sort((a,b)=>byTime(a.activity.observedAt,b.activity.observedAt)||String(a.identity||a.name).localeCompare(String(b.identity||b.name)))[0];
  const explicit=prefer(stuck.filter(w=>w.activity.evidence==='blocked')),unseen=prefer(stuck.filter(w=>w.activity.evidence==='no-observed-execution'));
  const step=p.milestones.find(m=>m.state==='blocked'),active=p.milestones.find(m=>m.state==='active'),plan=p.milestones.find(m=>m.state==='planned');
  const fresh=!vm.old(p.observedAt,25),recordedBlocker=!!(fresh&&!isEnded&&p.state==='stalled'&&step);
  const label=state==='stalled'?(explicit?'Blocked':unseen?'Execution not observed':'Stalled'):fieldLabel[state]||'Status not confirmed';
  const identities=new Set([titleOf(p),p.title,p.state,label,vm.health(p),...own.flatMap(w=>[w.name,w.model]).filter(Boolean)].map(t=>lower(t).replace(/[.!?]+$/,'')));
  const useful=value=>{
   // Only discard stand-alone structural boilerplate positively identified as metadata;
   // never strip a technical claim, its numbers, or text following a comma.
   const boilerplate=t=>{
    const normalized=lower(t).replace(/[.!?]+$/,'');if(identities.has(normalized))return true;
    const run=normalized.match(/^(?:(.*?)\s+)?run\s*#?\d+\s+(?:active|started|running|done|ended|completed|waiting|failed|stalled|planned|interrupted)(?: at \d\d?:\d\d(?::\d\d)?(?: (?:cet|cest|utc))?)?$/);
    if(run&&(!run[1]||identities.has(run[1])))return true;
    return /^(?:\d+\s*\/\s*\d+\s+native slots? (?:available|free)|(?:\d+|one|two|three|four|five|six) (?:execution )?(?:threads?|workers?) (?:are|is) active|(?:last )?(?:checked|observed|sampled) (?:at )?\d\d?:\d\d(?::\d\d)?(?: (?:cet|cest|utc))?)$/i.test(normalized);
   };
   let rest=String(value||'').trim();
   while(rest){const line=firstSentence(rest);if(!line)return '';if(!boilerplate(line))return line;rest=rest.slice(line.length).trim()}
   return '';
  };
  const base={kind:'record',text:useful(p.summary),time:p.observedAt,timeLabel:old?'Last checked':'Checked',scopeKind:'project',scopeId:p.id};
  const fromStep=(m,kind)=>{const body=m&&(useful(m.detail)||useful(m.title));return body?{kind,text:body,scopeKind:'step',scopeId:m.id,step:m,time:p.observedAt,timeLabel:fresh?'Record checked':'Record last checked'}:null};
  const fromWorker=(w,kind)=>{const a=w?.activity,body=useful(a?.detail);return body?{kind,text:body,scopeKind:'worker',scopeId:w.identity||null,worker:w,time:a.observedAt,timeLabel:kind==='unobserved'?'Evidence checked':'Observed'}:null};
  const actor=live.includes(owner)?owner:live[0];
  let fact=base;
  if(isEnded){const outcome=useful(p.end?.message);if(outcome)fact={...base,kind:'outcome',text:outcome,time:p.end?.at||p.observedAt,timeLabel:p.end?.at?'Ended':'Checked'}}
  else if(state==='running')fact=fromWorker(actor,'progress')||fromStep(active,'active-step')||base;
  else if(state==='stalled')fact=fromWorker(explicit||unseen,explicit?'blocker':'unobserved')||fromStep(step,'recorded-blocker')||base;
  else if((uncertain||old)&&recordedBlocker)fact=fromStep(step,'recorded-blocker')||base;
  else if(state==='waiting')fact=fromStep(step,'dependency')||base;
  else if(state==='planned')fact=fromStep(plan,'planned-step')||base;
  if(!fact.text||lower(fact.text)===lower(titleOf(p)))fact={...fact,text:!fact.text?'':null};
  // Credit belongs to the source we actually printed. Never attach a different
  // historical lead, or infer a worker identity from a free-text milestone owner.
  const sourceWorker=fact.worker,assignmentNames=fact.step?.owners||[];
  const who=sourceWorker?{name:sourceWorker.name,prefix:'By ',role:sourceWorker.role}
   :assignmentNames.length?{name:assignmentNames.join(', '),prefix:'Assigned to: ',role:null}
   :owner?{name:owner.name,prefix:isEnded||old||uncertain||workerTerminal(owner)?'Last recorded worker: ':'Recorded worker: ',role:owner.role}:null;
  const source=p.links[0]||null;
  const value={p,state,label,section:closed.has(state)?'finished':state==='stalled'?'stalled':groupState[state]||'last-known',recordedBlocker,fact,who,projectSource:source};
  cache.set(p,value);return value;
 }
 // Select by applicable evidence, not string order or the first historical lead.
 const order=(x,y)=>homePriority.indexOf(x.section)-homePriority.indexOf(y.section)||Number(y.recordedBlocker)-Number(x.recordedBlocker)||byTime(x.fact.time,y.fact.time)||x.p.id.localeCompare(y.p.id);
 /**
  * @cc [owner:inbox-maintainers,label:product] inbox.home-one-connected-family
  * A verified Thread component MUST have exactly one home, even when its members have different states; search and routes MUST keep individual identities. (2026-12-28, R10)
  */
 function families(rows=vm.snapshot.projects){
  const groups=new Map();
  for(const p of rows){
   const key=p.kind==='thread'?'thread:'+vm.family(p)[0]:'record:'+p.id;
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key).push(record(p));
  }
  return [...groups].map(([key,members])=>{
   members.sort(order);const head=members[0],section=head.section;
   return {key,head,members,section,terminal:members.filter(r=>closed.has(r.state)),active:members.filter(r=>r.state==='running')};
  }).sort((a,b)=>order(a.head,b.head)||a.key.localeCompare(b.key));
 }
 function sections(rows){
  const groups=families(rows);
  return fieldSections.map(([id,label])=>{
   const families=groups.filter(g=>g.section===id),members=families.flatMap(g=>g.members);
   const qualified=id==='finished'?members.length:members.filter(x=>x.section===id).length;
   const elsewhere=groups.filter(g=>g.section!==id).flatMap(g=>g.members.filter(x=>x.section===id).map(x=>({record:x,home:g.section})));
   return {id,label:id==='stalled'&&members.some(x=>x.label==='Blocked')?'Blocked or stalled':label,groups:families,members,qualified,elsewhere,countLabel:count(families.length,'group')};
  }).filter(s=>s.groups.length||s.id==='finished'&&s.elsewhere.length);
 }
 const attention={requests:vm.allAlerts.filter(x=>!x.a.terminal),handoffs:vm.allAlerts.filter(x=>x.a.terminal)};
 const handoffGroups=new Map();
 for(const x of attention.handoffs){const k=x.p.kind==='thread'?'thread:'+vm.family(x.p)[0]:'record:'+x.p.id;if(!handoffGroups.has(k))handoffGroups.set(k,[]);handoffGroups.get(k).push(x)}
 return {record,families,sections,requests:attention.requests,handoffs:attention.handoffs,handoffGroups:[...handoffGroups.values()]};
}
