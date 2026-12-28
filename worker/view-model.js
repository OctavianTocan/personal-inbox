import {createFieldIndex} from './field-index.js';
import {encodeWorkerToken} from "./worker-route.js";
import {createSearchProjection} from "./search-model.js";
/* The view is a projection of the owner-only v1 snapshot. It never writes,
   invents source group names, promotes old observations or classifies a worker
   by a coincidental name. Display order is urgency, not stored priority. */
export const terminalStates=new Set(['done','failed','interrupted','cancelled']);
export const milestoneLabels={done:'Completed',active:'In progress',planned:'Planned',blocked:'Blocked',interrupted:'Interrupted',cancelled:'Cancelled','not-completed':'Not completed','blocked-at-end':'Blocked at end'};
export const milestoneIcon={done:'CHECK',active:'BOLT',planned:'SCHEDULE',blocked:'WARNING',interrupted:'CLOSE',cancelled:'CLOSE','not-completed':'SCHEDULE','blocked-at-end':'WARNING'};
export const stateLabels={running:'Working',stalled:'Stalled',waiting:'Waiting',planned:'Planned',done:'Finished',failed:'Failed',interrupted:'Interrupted',cancelled:'Cancelled',stale:'Last known',unverified:'Unverified',idle:'Idle',starting:'Starting'};
export const human=s=>String(s??'').replace(/\s*·\s*/g,', ');
export const platformLabel=p=>({Native:'Native',Thread:'Thread',Codex:'Codex',Dot:'Dot',Unknown:'Platform unverified'})[p]||'Platform unverified';
export const roleLabel=w=>({lead:'Lead',child:'Child worker',contributor:'Contributor',unknown:'Role unverified'})[w.role]||'Role unverified';
export function titleOf(p){return String(p.title??'').replace(/\s*·\s*/g,': ');}
export function cleanAction(s){const c=String(s??'').replace(/^\s*(?:You need to)\s+/i,'').replace(/[.!]$/,'').trim();return c?c[0].toUpperCase()+c.slice(1):''}
export const ended=p=>terminalStates.has(p.state);
export const owned=p=>p.workers.filter(w=>w.assignment==='owner');
export const workerTerminal=w=>terminalStates.has(w.state)||w.state==='idle';
export const projectHref=p=>`#/project/${encodeURIComponent(p.id)}`;
export const workerHref=(p,w)=>{const token=encodeWorkerToken(w?.identity);return token?`${projectHref(p)}/agent/${token}`:projectHref(p)};
export const stepHref=(p,m)=>`${projectHref(p)}/step/${encodeURIComponent(m.id)}`;
export const taskHref=(p,a)=>`#/task/${encodeURIComponent(p.id)}/${encodeURIComponent(a.key)}`;
export const validLink=l=>!!l?.url;
export const evidenceLabel=a=>({progress:'Work observed',blocked:'Blocker observed','no-observed-execution':'Execution not observed',inaccessible:'Cannot read activity',unknown:'Activity not confirmed',completed:'Outcome recorded'})[a?.evidence]||'Not checked';
// These Intl objects are expensive to construct. Keep the exact formatter
// options and reuse them across ephemeral view models; never cache snapshot text.
const timeOptions={hour:'2-digit',minute:'2-digit',timeZoneName:'short'};
const clockFormat=new Intl.DateTimeFormat('en-GB',timeOptions);
const fullClockFormat=new Intl.DateTimeFormat('en-GB',{...timeOptions,day:'numeric',month:'short'});
const calendarFormat=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long'});
const dayFormat=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit'});
export const timeFormat=(iso,day=false)=>(day?fullClockFormat:clockFormat).format(new Date(iso));
export const dateFormat=iso=>calendarFormat.format(new Date(iso));
const dayOf=iso=>dayFormat.format(new Date(iso));
export const timeAt=(iso,now,full=false)=>timeFormat(iso,full||dayOf(iso)!==dayOf(now));
export const numeric=(n,dec=1)=>Number(n).toLocaleString('en-GB',{maximumFractionDigits:dec});
// A real excerpt ends at the original sentence boundary; if a field has no
// boundary, retain it as-is. The exact full source remains in details.
const sentenceSegmenter=(()=>{try{return new Intl.Segmenter('en',{granularity:'sentence'})}catch{return null}})();
export function firstSentence(value){
  const text=String(value??'').trim();if(!text)return '';
  try {const seg=sentenceSegmenter?.segment(text);return seg?seg[Symbol.iterator]().next().value.segment.trim():text} catch{return text}
}
const norm=s=>String(s??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
export function uniqueProse(...values){const seen=new Set();return values.filter(value=>{const key=norm(value);if(!key||seen.has(key))return false;seen.add(key);return true})}
export function createViewModel(snapshot,now=Date.now()){
  const byId=new Map(snapshot.projects.map(p=>[p.id,p]));const referenceNow=Math.max(now,Date.parse(snapshot.observedAt));
  const old=(iso,minutes)=>!iso||referenceNow-Date.parse(iso)>minutes*60000;
  const current=w=>!!w.activity&&w.activity.freshness==='current'&&!old(w.activity.observedAt,25)&&!['inaccessible','unknown'].includes(w.activity.evidence);
  const executing=w=>w.state==='running'&&current(w)&&w.activity.evidence==='progress';
  const blocked=w=>!workerTerminal(w)&&current(w)&&['blocked','no-observed-execution'].includes(w.activity.evidence);
  const requestsByProject=new Map();for(const a of snapshot.attention){if(!a.acknowledgedAt){if(!requestsByProject.has(a.projectId))requestsByProject.set(a.projectId,[]);requestsByProject.get(a.projectId).push(a)}}
  const pendingRequests=p=>requestsByProject.get(p.id)||[];
  const pendingEnd=p=>Boolean(ended(p)&&p.end?.handoff&&!p.end.acknowledgedAt);
  const alerts=p=>{
    const requests=pendingRequests(p).map(a=>({key:`request:${a.id}`,kind:a.kind,type:a.kind==='approval'?'Approval':'Question',at:a.raisedAt,message:a.message,guidance:a.guidance,terminal:false}));
    if(pendingEnd(p))requests.push({key:`handoff:${p.id}:${p.end.at}`,kind:'handoff',type:`${stateLabels[p.state]} handoff`,at:p.end.at,message:p.end.message,guidance:p.end.handoff,terminal:true});return requests;
  };
  const needs=p=>pendingEnd(p)||pendingRequests(p).length>0;
  function workerState(p,w){
    if(workerTerminal(w))return w.state;const owner=w.assignment==='reference'?byId.get(w.ownerProjectId)||p:p;
    if(old(owner.observedAt,25)||w.activity?.freshness==='last-known'||(w.activity&&old(w.activity.observedAt,25)))return 'stale';
    if(!w.activity||w.activity.evidence==='inaccessible'||w.state==='running'&&!executing(w)||w.state==='stalled'&&!blocked(w))return ['planned','starting'].includes(w.state)&&!w.activity?w.state:'unverified';
    return w.state;
  }
  const stateCache=new WeakMap();
  function state(p){if(!stateCache.has(p))stateCache.set(p,computeState(p));return stateCache.get(p)}
  function computeState(p){
    if(ended(p))return p.state;if(old(p.observedAt,25))return 'stale';
    const applies=p.waitingOn==='child'?owned(p).filter(w=>w.role==='child'):owned(p).filter(w=>!workerTerminal(w));
    if(['running','stalled'].includes(p.state)&&!applies.some(p.state==='running'?executing:blocked)){
      if(applies.some(w=>w.activity&&(w.activity.freshness==='last-known'||old(w.activity.observedAt,25))))return 'stale';return 'unverified';
    }
    return p.state;
  }
  function health(p){
    const sv=state(p);if(sv==='stale')return `Last known: ${stateLabels[p.state]?.toLowerCase()??'status unavailable'}`;
    if(sv==='unverified')return `Unverified: last recorded as ${stateLabels[p.state]?.toLowerCase()??'unknown'}`;
    if(ended(p))return pendingEnd(p)?`${stateLabels[p.state]}, handoff ready`:stateLabels[p.state];
    if(p.waitingOn==='user')return 'Waiting for you';if(p.waitingOn==='external')return 'Waiting for an external reply';
    if(p.waitingOn==='child'){
      const children=owned(p).filter(w=>w.role==='child');const running=children.filter(executing),stuck=children.filter(w=>blocked(w)&&w.activity.evidence==='blocked'),unseen=children.filter(w=>blocked(w)&&w.activity.evidence==='no-observed-execution');
      const missing=unseen.length===1?(unseen[0].state==='starting'?'Child starting; execution not observed':'No child execution observed'):unseen.length?`Execution not observed for ${unseen.length} children`:'';
      const stopped=stuck.length===1?'Child blocked':stuck.length?`${stuck.length} children blocked`:'';
      if(running.length>0)return [running.length===1?'Child working, lead waiting':`${running.length} children working, lead waiting`,stopped,missing].filter(Boolean).join('; ');
      if(stopped||missing)return [stopped,missing].filter(Boolean).join('; ');
      if(children.some(w=>w.state==='starting'))return 'Waiting for child to start';return 'Waiting for child';
    }
    if(sv==='stalled'){
      const currentOwners=owned(p).filter(w=>!workerTerminal(w)&&blocked(w)),explicit=currentOwners.filter(w=>w.activity.evidence==='blocked'),unseen=currentOwners.filter(w=>w.activity.evidence==='no-observed-execution');
      if(explicit.length&&unseen.length)return 'Blocker observed; execution not observed for '+(unseen.length===1?'1 assignment':`${unseen.length} assignments`);
      if(explicit.length)return explicit.length===1?'Blocked':`${explicit.length} blockers observed`;
      if(unseen.length)return unseen.length===1?'No execution observed':`Execution not observed for ${unseen.length} assignments`;
    }
    if(sv==='running')return 'Working';return stateLabels[sv]||stateLabels[p.state];
  }
  // Search matches describe the matched scope, not the enclosing record's
  // state. An ended agent can match inside working project; a stale step's
  // stored active flag is not present execution. Reuse the same evidence
  // classification as the detail view and retain only actual scope timestamps.
  function workerMatchScope(p,w){
    const effective=workerState(p,w),recorded=stateLabels[w.state]||human(w.state),evidence=w.activity?.evidence;
    let label=stateLabels[effective]||human(effective);
    if(effective==='stale')label=`Last known: ${recorded.toLowerCase()}${evidence==='no-observed-execution'?'; execution not observed':''}`;
    else if(effective==='unverified')label=evidence==='no-observed-execution'?`Execution not observed; last recorded as ${recorded.toLowerCase()}`:`Unverified: last recorded as ${recorded.toLowerCase()}`;
    else if(effective==='stalled'&&evidence==='blocked')label='Blocked';
    else if(!workerTerminal(w)&&evidence==='no-observed-execution')label=w.state==='starting'?'Starting; execution not observed':w.state==='waiting'?'Waiting; execution not observed':'Execution not observed';
    else if(effective==='starting'&&!w.activity)label='Starting; execution not observed';
    return {scopeState:effective,scopeRecordedState:w.state,scopeStatus:label,scopeHistorical:workerTerminal(w)||['stale','unverified'].includes(effective),scopeObservedAt:w.activity?.observedAt??null,scopeTimeLabel:['stale','unverified'].includes(effective)||workerTerminal(w)?'Last observed':'Observed',scopeEvidence:evidence?evidenceLabel(w.activity):null};
  }
  function stepMatchScope(p,m){
    const prior=ended(p)||['stale','unverified'].includes(state(p)),open=['active','planned','blocked'].includes(m.state),recorded=milestoneLabels[m.state]||human(m.state);
    return {scopeState:prior&&open?'stale':m.state,scopeRecordedState:m.state,scopeStatus:prior&&open?`Last recorded as ${recorded.toLowerCase()}`:recorded,scopeHistorical:prior||!open,scopeObservedAt:null,scopeTimeLabel:null,scopeEvidence:null};
  }
  function taskMatchScope(a){return {scopeState:'pending',scopeRecordedState:null,scopeStatus:a.terminal?'Handoff ready':a.kind==='approval'?'Approval needed':'Question waiting for you',scopeHistorical:!!a.terminal,scopeObservedAt:a.at,scopeTimeLabel:a.terminal?'Ended':'Raised',scopeEvidence:null}}
  function projectMatchScope(p){return {scopeState:state(p),scopeRecordedState:p.state,scopeStatus:health(p),scopeHistorical:ended(p)||['stale','unverified'].includes(state(p)),scopeObservedAt:p.end?.at??p.observedAt,scopeTimeLabel:p.end?.at?'Ended':'Checked',scopeEvidence:null}}
  // One snapshot-local graph of actual verified owner/reference assignments.
  // Direct mixed-kind neighbors remain distinct from thread-only components:
  // a project referencing two unrelated threads does not join those threads.
  const directGraph=new Map(snapshot.projects.map(p=>[p.id,new Map()]));
  const ownerIdentities=new Map(snapshot.projects.map(p=>[p.id,new Set(owned(p).map(w=>w.identity).filter(Boolean))]));
  const edges=new Map(snapshot.projects.filter(p=>p.kind==='thread').map(p=>[p.id,new Set()]));
  const edge=(from,to,direction,identity)=>{const map=directGraph.get(from.id);if(!map.has(to.id))map.set(to.id,{r:to,outgoing:new Set(),incoming:new Set()});map.get(to.id)[direction].add(identity)};
  for(const p of snapshot.projects)for(const w of p.workers){if(w.assignment!=='reference'||!w.identity||w.ownerProjectId===p.id||!ownerIdentities.get(w.ownerProjectId)?.has(w.identity))continue;const owner=byId.get(w.ownerProjectId);edge(p,owner,'outgoing',w.identity);edge(owner,p,'incoming',w.identity);if(edges.has(p.id)&&edges.has(owner.id)){edges.get(p.id).add(owner.id);edges.get(owner.id).add(p.id)}}
  const components=new Map();for(const id of edges.keys()){
    if(components.has(id))continue;const group=[],queue=[id],seen=new Set(queue);while(queue.length){const k=queue.shift();group.push(k);for(const n of edges.get(k)){if(!seen.has(n)){seen.add(n);queue.push(n)}}}group.sort();for(const k of group)components.set(k,group);
  }
  const related=p=>[...(edges.get(p.id)||[])].map(id=>byId.get(id)).filter(Boolean);
  const family=p=>components.get(p.id)||[p.id];
  function primary(p){
    const workers=owned(p),lead=workers.find(w=>w.role==='lead'),effective=state(p);
    const recordedLeads=workers.filter(w=>w.role==='lead'&&w.activity&&w.activity.evidence!=='inaccessible'&&w.activity.evidence!=='unknown'&&(!p.run?.startedAt||Date.parse(w.activity.observedAt)>=Date.parse(p.run.startedAt)));
    const lastLead=()=>[...recordedLeads].sort((a,b)=>Number(b.activity.evidence==='completed')-Number(a.activity.evidence==='completed')||Date.parse(b.activity.observedAt)-Date.parse(a.activity.observedAt))[0]||lead||null;
    if(ended(p))return lastLead()||workers[0]||null;
    const step=p.milestones.find(m=>m.state==='blocked')||p.milestones.find(m=>m.state==='active')||p.milestones.find(m=>m.state==='planned');
    // The closed card represents the actual present execution, not whichever
    // historical lead happens to occur first in the snapshot. An exact
    // recorded next-step owner is useful only inside the eligible set.
    const choose=items=>items.find(w=>step?.owners.includes(w.name))||items.find(w=>w.role==='lead')||items[0]||null;
    const live=workers.filter(w=>!workerTerminal(w)),prior=['stale','unverified'].includes(effective),scope=p.waitingOn==='child'?live.filter(w=>w.role==='child'):live;
    if(!prior){
      if(effective==='stalled'||p.waitingOn==='child'){
        const blockers=scope.filter(blocked),explicit=blockers.filter(w=>w.activity?.evidence==='blocked');
        if(effective==='stalled'){const actor=choose(explicit)||choose(blockers);if(actor)return actor}
        if(p.waitingOn==='child'){const actor=choose(scope.filter(executing))||choose(explicit)||choose(blockers)||choose(scope);if(actor)return actor}
      }
      const actor=choose(live.filter(executing));if(actor)return actor;
    }
    return choose(live)||lastLead()||choose(workers)||null;
  }
  const rank=p=>pendingRequests(p).length?0:state(p)==='stalled'?1:state(p)==='running'?2:state(p)==='waiting'?3:state(p)==='planned'?4:['stale','unverified'].includes(state(p))?5:6;
  const recent=(a,b)=>Date.parse(b.end?.at??b.observedAt)-Date.parse(a.end?.at??a.observedAt);
  const sort=(a,b)=>rank(a)-rank(b)||recent(a,b)||titleOf(a).localeCompare(titleOf(b))||a.id.localeCompare(b.id);
  const directCache=new Map();
  function relatedRecords(p){if(!directCache.has(p.id)){const records=[...(directGraph.get(p.id)?.values()||[])].map(({r,outgoing,incoming})=>{const out=outgoing.size,inc=incoming.size,agents=n=>`${n} ${n===1?'agent':'agents'}`;return {r,outgoing:out,incoming:inc,relation:out&&inc?'Both records reference agents from each other':out?`${agents(out)} referenced here, assigned there`:`References ${agents(inc)} assigned here`}}).sort((a,b)=>a.r.kind===b.r.kind?sort(a.r,b.r):a.r.kind==='thread'?-1:1);directCache.set(p.id,records)}return directCache.get(p.id);}
  function relatedCaption(p,groupIds,scopeIds){const rows=relatedRecords(p).filter(({r})=>!groupIds?.has(r.id));if(!rows.length)return null;const count=rows.length,allThreads=rows.every(({r})=>r.kind==='thread'),allProjects=rows.every(({r})=>r.kind==='project'),noun=allThreads?'thread':allProjects?'project':'record',label=`${count} linked ${noun}${count===1?'':'s'}`,outside=rows.filter(({r})=>scopeIds&&!scopeIds.has(r.id)).length;return {rows,count,noun,label,outside};}
  // A verified actual blocker is not a waiting/planned record. Keep the
  // state partition disjoint across Home, search filters, counts and related
  // captions. The Stalled shelf simply does not exist when none is verified.
  const shelves=[
    {id:'stalled',label:'Stalled',match:p=>state(p)==='stalled'},
    {id:'working',label:'Working',match:p=>state(p)==='running'},
    {id:'waiting',label:'Waiting',match:p=>state(p)==='waiting'},
    {id:'planned',label:'Planned',match:p=>state(p)==='planned'},
    {id:'last-known',label:'Last known',match:p=>['stale','unverified'].includes(state(p))},
    {id:'finished',label:'Finished',match:ended},
  ];
  const shelfFor=p=>shelves.find(s=>s.match(p));
  function grouped(rows){
    const map=new Map();for(const p of rows.sort(sort)){const group=p.kind==='thread'?`threads:${family(p)[0]}`:`project:${p.id}`;if(!map.has(group))map.set(group,[]);map.get(group).push(p)}
    return [...map.entries()].map(([key,items])=>({key,items,related:items.length>1&&items[0].kind==='thread'}));
  }
  // An open owner decision outranks a finished handoff. Preserve oldest
  // unresolved requests first; terminal outcomes are evidence of recent work,
  // not aging blockers. Sorting is display-only, never an acknowledgment.
  const alertOrder=(a,b)=>Number(a.terminal)-Number(b.terminal)||(a.terminal?Date.parse(b.at)-Date.parse(a.at):Date.parse(a.at)-Date.parse(b.at))||a.key.localeCompare(b.key);
  const allAlerts=snapshot.projects.flatMap(p=>alerts(p).map(a=>({p,a}))).sort((x,y)=>alertOrder(x.a,y.a)||x.p.id.localeCompare(y.p.id));
  const stepsCache=new WeakMap(),nextCache=new WeakMap();
  const currentSteps=p=>{if(!stepsCache.has(p))stepsCache.set(p,p.milestones.filter(m=>['blocked','active','planned'].includes(m.state)));return stepsCache.get(p)};
  const nextStep=p=>{if(!nextCache.has(p)){const steps=currentSteps(p);nextCache.set(p,steps.find(m=>m.state==='blocked')||steps.find(m=>m.state==='active')||steps.find(m=>m.state==='planned')||null)}return nextCache.get(p)};
  const assigned=snapshot.projects.filter(p=>!ended(p)&&!needs(p)&&['running','stalled','waiting','planned'].includes(state(p))).sort(sort).map(p=>({p,m:nextStep(p)})).filter(x=>x.m);
  const stepRank={blocked:0,active:1,planned:2};
  // Every current recorded open step is reachable in the task queue. One
  // representative next step remains the glanceable entry, not the total.
  const openWork=snapshot.projects.filter(p=>!ended(p)&&['running','stalled','waiting','planned'].includes(state(p))).map(p=>({p,steps:[...currentSteps(p)].sort((a,b)=>stepRank[a.state]-stepRank[b.state])})).filter(x=>x.steps.length).sort((a,b)=>stepRank[a.steps[0].state]-stepRank[b.steps[0].state]||sort(a.p,b.p));
  const previewCache=new WeakMap();
  function compactPreview(p,enlarged=false){let modes=previewCache.get(p);if(!modes)previewCache.set(p,modes=new Map());if(!modes.has(enlarged))modes.set(enlarged,computeExcerpt(p,enlarged));return modes.get(enlarged)}
  const excerpt=(p,enlarged=false)=>compactPreview(p,enlarged).text;
  function computeExcerpt(p,enlarged=false){
    // The closed card already names the actual worker, state and observation
    // time. Prefer the first complete source sentence that adds evidence;
    // never paraphrase it, fabricate an outcome, or strip a meaningful test
    // run just because it contains a status word. Full source stays in detail.
    const identities=[p.title,titleOf(p),...owned(p).map(w=>w.name)].map(norm).filter(Boolean),runPrefixes=[...identities,...owned(p).map(w=>norm(w.model)).filter(Boolean)];
    const states=[health(p),stateLabels[p.state],stateLabels[state(p)]].map(norm).filter(Boolean);
    const metadataOnly=value=>{
      const text=String(value??'').trim(),key=norm(text);if(!key)return true;
      if(states.includes(key)||identities.includes(key))return true;
      const withoutTime=norm(text.replace(/\s+(?:at|since)\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+(?:CET|CEST|UTC|GMT))?[.!?]?$/i,''));
      if(withoutTime!==key&&states.includes(withoutTime))return true;
      if(/^(?:last\s+)?(?:checked|observed|sampled|started|ended|finished)(?:\s+at)?\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+(?:CET|CEST|UTC|GMT))?[.!?]?$/i.test(text))return true;
      const run=text.match(/^(.*?)\brun\s*#?\d+\s+(active|started|running|working|finished|completed|ended|interrupted|cancelled|stalled|waiting|planned|failed)(?:\s+at\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+(?:CET|CEST|UTC|GMT))?)?[.!?]?$/i);
      if(!run)return false;const prefix=norm(run[1]),word=run[2].toLowerCase(),same=({running:['active','started','running','working'],stalled:['stalled'],waiting:['waiting'],planned:['planned'],done:['finished','completed','ended'],failed:['failed','ended'],interrupted:['interrupted','ended'],cancelled:['cancelled','ended']}[p.state]||[]).includes(word);
      return same&&(!prefix||runPrefixes.includes(prefix));
    };
    const useful=value=>{const text=typeof value==='string'?value.trim():'';if(!text)return [];let sentences;try{sentences=sentenceSegmenter?[...sentenceSegmenter.segment(text)].map(x=>x.segment.trim()):[text]}catch{sentences=[text]}
      const output=[];for(const sentence of sentences){if(metadataOnly(sentence))continue;
        // A semicolon or colon can be an actual evidence boundary after an
        // otherwise purely repeated run/status prefix. Keep the remaining
        // clause verbatim; never strip arbitrary content or cut a word.
        const split=sentence.match(/^([^;:]+(?:\s+at\s+\d{1,2}:\d{2}(?:\s+(?:CET|CEST|UTC|GMT))?)?)[;:]\s+(.+)$/s);
        output.push(split&&metadataOnly(split[1])&&!metadataOnly(split[2])?split[2].trim():sentence);
      }return output;};
    const worker=primary(p),observed=worker&&worker.assignment==='owner'&&!workerTerminal(worker)&&!old(p.observedAt,25)&&current(worker)&&worker.activity.detail;
    const sources=ended(p)?[...useful(p.end?.message),...useful(p.summary)]:[...useful(p.summary),...useful(observed)],sentences=uniqueProse(...sources),first=sentences[0]||'';
    const next=nextStep(p),effective=state(p),distinctNext=next?.title&&!norm(first).includes(norm(next.title));
    // At effective large text, avoid turning a single long sentence into an
    // entire screen of closed prose when a real separate next action exists.
    // Prefer a complete shorter recorded sentence; if none exists, make the
    // full evidence disclosure explicit. A blocker/outcome/last-known record
    // keeps its actual principal evidence rather than hiding the reason.
    if(enlarged&&['running','waiting','planned'].includes(effective)&&distinctNext&&first.length>96){
      const concise=sentences.slice(1).find(x=>x.length<=96&&!norm(x).includes(norm(next.title)));
      if(concise)return {text:concise,deferred:false};
      return {text:'',deferred:true};
    }
    return {text:first,deferred:false};
  }
  const search=createSearchProjection(snapshot,{byId,titleOf,projectHref,workerHref,stepHref,taskHref,stateLabels,milestoneLabels,platformLabel,roleLabel,health,state,workerState,workerMatchScope,stepMatchScope,taskMatchScope,projectMatchScope,needs,alerts,shelfFor,sort});
  const searchRows=search.rows,searchMatches=search.matches;
  const sourceLinks=p=>{const seen=new Set();return [...p.links,...owned(p).flatMap(w=>w.activity?.links||[]),...p.milestones.flatMap(m=>m.links||[])].filter(l=>{if(!validLink(l)||seen.has(l.url))return false;seen.add(l.url);return true})};
  const principal=p=>p.links[0]||null;
  const completed=p=>p.milestones.filter(m=>m.state==='done').length;
  const temporalKey=()=>[dayOf(referenceNow),old(snapshot.observedAt,25),old(snapshot.system?.observedAt,75),old(snapshot.native?.observedAt,25),...snapshot.projects.flatMap(p=>[state(p),pendingEnd(p),...p.workers.map(w=>workerState(p,w))])].join(':');
  const vm={hasCapacity:Boolean(snapshot.system||snapshot.native),snapshot,now:referenceNow,byId,old,current,executing,blocked,workerState,state,health,needs,pendingEnd,alerts,allAlerts,alertOrder,related,relatedRecords,relatedCaption,family,grouped,primary,sort,shelves,shelfFor,assigned,openWork,currentSteps,nextStep,excerpt,compactPreview,searchRows,searchMatches,sourceLinks,principal,completed,temporalKey};
  vm.field=createFieldIndex(vm,{owned,ended,workerTerminal,titleOf,firstSentence});return vm;
}
