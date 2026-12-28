/* Local presentation metadata only. The authoritative snapshot, task
   acknowledgement, and owner CAS never change when something is viewed.
   No private prose, identifiers, destination URLs or snapshot are persisted. */
const STORAGE='inbox.local-review.v1';
const VERSION=1,MAX_RETAINED=512;
const categories=['title','status','summary','steps','agents','relations','sources','requests'];
const labels={title:'Title',status:'Status',summary:'Latest evidence',steps:'Steps',agents:'Agent evidence',relations:'Related work',sources:'Source links',requests:'Requests and handoffs'};
const encoder=new TextEncoder();
const canonicalText=value=>typeof value==='string'?value.normalize('NFC').trim().replace(/\s+/gu,' ').replace(/\b((?:last\s+)?(?:checked|observed|sampled|snapshot)(?:\s+at)?)\s+\d{1,2}:\d{2}(?::\d{2})?(?:\s+(?:CET|CEST|UTC|GMT))?\b/gi,'$1 <check time>'):value??null;
const sorted=(items,key=x=>JSON.stringify(x))=>[...items].sort((a,b)=>key(a).localeCompare(key(b),'en'));
const links=items=>sorted((items||[]).map(l=>[canonicalText(l.label),l.url]),x=>JSON.stringify(x));
const requestGuidance=g=>g?[canonicalText(g.action),canonicalText(g.reason),canonicalText(g.afterward),canonicalText(g.place?.label),g.place?.url??null]:null;
function semanticFields(project,snapshot){
 // Source observation clock and elapsed age are not content. Array order and
 // harmless whitespace aren't updates. A mirrored reference carries its
 // canonical owner's activity: only membership belongs to this record.
 const currentStep=project.milestones.find(m=>m.state==='blocked')||project.milestones.find(m=>m.state==='active')||project.milestones.find(m=>m.state==='planned');
 const steps=sorted(project.milestones,m=>m.id).map(m=>({id:m.id,value:[m.state,m.id===currentStep?.id,canonicalText(m.title),canonicalText(m.detail),canonicalText(m.next),sorted(m.owners.map(canonicalText),String)]}));
 const workers=sorted(project.workers.filter(w=>w.assignment==='owner').map(w=>({id:w.identity||null,value:[w.identity||null,w.platform,canonicalText(w.machine),canonicalText(w.name),canonicalText(w.model),w.role,w.state,w.activity?[w.activity.evidence,w.activity.freshness,canonicalText(w.activity.detail),canonicalText(w.activity.next)]:null]})),w=>JSON.stringify(w.value));
 const relation=sorted(project.workers.filter(w=>w.assignment==='reference').map(w=>[w.identity||null,w.ownerProjectId,w.platform,w.role]));
 const requests=sorted(snapshot.attention.filter(a=>a.projectId===project.id&&!a.acknowledgedAt).map(a=>[a.id,a.kind,canonicalText(a.message),requestGuidance(a.guidance)]));
 const handoff=project.end?.handoff?[!!project.end.acknowledgedAt,requestGuidance(project.end.handoff)]:null;
 const sourceMembership=[...links(project.links).map(x=>['project',...x]),...project.milestones.flatMap(m=>links(m.links).map(x=>['step',m.id,...x])),...project.workers.filter(w=>w.assignment==='owner').flatMap(w=>links(w.activity?.links).map(x=>['agent',w.identity||w.role,...x]))];
 return {title:[canonicalText(project.title),project.kind],status:[project.state,project.waitingOn,project.run?.id??project.run?.startedAt??null],summary:[canonicalText(project.summary),canonicalText(project.end?.message)],steps,agents:workers,relations:relation,sources:sorted(sourceMembership),requests:[requests,handoff]};
}
const hex=bytes=>Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('');
function makeSalt(){try{return {value:hex(crypto.getRandomValues(new Uint8Array(16))),strong:true}}catch{return {value:`${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`.padEnd(32,'0').slice(0,32),strong:false}}}
const digestPattern=/^[a-f0-9]{64}$/;
const validPairs=a=>Array.isArray(a)&&a.length<=MAX_RETAINED&&a.every(x=>Array.isArray(x)&&x.length===2&&x.every(t=>typeof t==='string'&&digestPattern.test(t)));
function validSeen(v){return v===null||v&&typeof v==='object'&&categories.every(k=>k==='steps'||k==='agents'?validPairs(v[k]):typeof v[k]==='string'&&digestPattern.test(v[k]))}
// Never carry unknown fields from a previously stored/corrupted object.
const storedCategories=[...categories.filter(k=>k!=='steps'&&k!=='agents'),'steps','agents'];
const cleanSeen=v=>v===null?null:Object.fromEntries(storedCategories.map(k=>[k,v[k]]));
function readStorage(){
 try{const raw=localStorage.getItem(STORAGE);if(!raw)return null;const p=JSON.parse(raw);if(p?.version!==VERSION||typeof p.salt!=='string'||!/^[a-f0-9]{32}$/.test(p.salt)||!Array.isArray(p.records)||p.records.length>MAX_RETAINED)return null;
  const records=new Map();for(const item of p.records){if(!item||typeof item.id!=='string'||!digestPattern.test(item.id)||!validSeen(item.seen)||typeof item.opened!=='boolean'||!Number.isFinite(item.at)||!Number.isInteger(item.rev))continue;records.set(item.id,{seen:cleanSeen(item.seen),opened:item.opened,at:item.at,rev:item.rev})}return {salt:p.salt,initialized:!!p.initialized,records};
 }catch{return null}
}
const pairMap=items=>new Map(items);
function differences(previous,next){
 if(!previous)return {kind:'new',fields:categories,changedSteps:[],changedAgents:[],removedSteps:0,removedAgents:0};
 const fields=[],changed={steps:[],agents:[]},removed={steps:0,agents:0};
 for(const field of categories){
  if(field!=='steps'&&field!=='agents'){if(previous[field]!==next[field])fields.push(field);continue}
  const old=pairMap(previous[field]),current=pairMap(next[field]);for(const [id,digest] of current)if(old.get(id)!==digest)changed[field].push(id);
  for(const id of old.keys())if(!current.has(id))removed[field]++;
  if(changed[field].length||removed[field])fields.push(field);
 }
 return fields.length?{kind:'updated',fields,changedSteps:changed.steps,changedAgents:changed.agents,removedSteps:removed.steps,removedAgents:removed.agents}:null;
}
export function createReviewState(onChange){
 let salt=null,initialized=false,loaded=false,persistent=false,authorized=false,closed=false,generation=0,lastSignature='',lastSnapshot=null;
 let records=new Map(),current=new Map(),currentToken=null,useCrypto=cryptoReadyLater(),seededKey=false,needsBaseline=false;
 function cryptoReadyLater(){return typeof globalThis.crypto?.subtle?.digest==='function'}
 // SHA-256 when available. If a restrictive host denies Web Crypto/storage,
 // comparison still works for this instance without writing local data.
 const cryptoReady=()=>typeof globalThis.crypto?.subtle?.digest==='function';
 async function digest(domain,value){const input=`${salt}\n${domain}\n${JSON.stringify(value)}`;if(useCrypto)return hex(await crypto.subtle.digest('SHA-256',encoder.encode(input)));
  let h=2166136261,j=0x9e3779b9;for(let i=0;i<input.length;i++){h=Math.imul(h^input.charCodeAt(i),16777619);j=Math.imul(j+input.charCodeAt(i),2246822519)}return `${input.length}:${h>>>0}:${j>>>0}`;
 }
 function initialize(){if(loaded)return;loaded=true;const seed=makeSalt();salt=seed.value;useCrypto=cryptoReady();persistent=useCrypto&&seed.strong;if(!useCrypto)return;
  // A fresh device namespace requires secure randomness. An existing valid
  // namespace already has its salt and can still be compared/persisted.
  const saved=readStorage();if(saved){salt=saved.salt;initialized=saved.initialized;records=saved.records;seededKey=true;persistent=true}
  // Storage scope is this app origin. No probing or storage writes before a
  // successful owner read: denial is handled by clearPrivate().
  try{localStorage.getItem(STORAGE)}catch{persistent=false}
 }
 async function compute(p,snapshot){
  const source=semanticFields(p,snapshot),id=await digest('record-id',p.id);
  const fieldPairs=await Promise.all(categories.filter(k=>k!=='steps'&&k!=='agents').map(async k=>[k,await digest(k,source[k])]));
  const stepFacts=await Promise.all(source.steps.map(async m=>({key:await digest('step-id',[p.id,m.id]),digest:await digest('step-content',m.value),id:m.id})));
  // Source identities may be missing; compare a deterministic multiset of
  // anonymous observations, rather than inventing a worker identity. Only
  // verified IDs can be named as specific changed agents in the UI.
  const workerFacts=await Promise.all(source.agents.map(async(w,i)=>({key:await digest('agent-id',[p.id,w.id??['unverified',i]]),digest:await digest('agent-content',w.value),identity:w.id})));
  const fields={...Object.fromEntries(fieldPairs),steps:sorted(stepFacts.map(x=>[x.key,x.digest]),x=>x[0]),agents:sorted(workerFacts.map(x=>[x.key,x.digest]),x=>x[0])};
  return {id,fields,stepFacts,workerFacts};
 }
 // Another view removed the namespace, or a previously seeded key vanished
 // before its storage event arrived. A stale local action cannot recreate it.
 // Only a subsequent actual owner-authorized direct read may establish a
 // fresh *session-only* baseline. Keep persistence disabled until reopen.
 function requireAuthorizedBaseline(){
  generation++;persistent=false;seededKey=false;records.clear();current.clear();currentToken=null;initialized=false;lastSnapshot=null;lastSignature='';
  loaded=true;salt=makeSalt().value;useCrypto=cryptoReady();needsBaseline=true;
 }
 function persist(){
  if(!authorized||!persistent||!salt)return;
  try{const latest=readStorage();if(seededKey&&!latest){requireAuthorizedBaseline();return}if(latest&&latest.salt!==salt){
    // Two authorized first opens can both start hashing before a namespace
    // exists. Don't publish the losing salt; accept() may adopt the valid
    // winner and recompute this exact owner snapshot once. A previously
    // seeded namespace changing is instead a revocation boundary.
    if(!seededKey&&!needsBaseline)return latest;
    requireAuthorizedBaseline();return;
  }
   if(latest)for(const [id,item] of latest.records){const own=records.get(id);if(!own||item.rev>own.rev||item.rev===own.rev&&item.at>own.at)records.set(id,item)}
   const active=new Set([...current.values()].map(v=>v.id));const kept=[...records.entries()].sort((a,b)=>Number(active.has(b[0]))-Number(active.has(a[0]))||b[1].at-a[1].at).slice(0,MAX_RETAINED);records=new Map(kept);
   localStorage.setItem(STORAGE,JSON.stringify({version:VERSION,salt,initialized,records:kept.map(([id,item])=>({id,...item}))}));seededKey=true;
  }catch{persistent=false}
 }
 function status(id){const c=current.get(id);if(!authorized||needsBaseline||!c)return null;const entry=records.get(c.id);if(!entry||Number.isInteger(currentToken)&&entry.rev>currentToken)return null;const d=differences(entry.seen,c.fields);if(!d)return null;return {...d,origin:entry.opened?'viewed':'baseline',label:d.kind==='new'?'New here':'Updated',fieldLabels:d.fields.map(k=>labels[k]),steps:c.stepFacts.filter(x=>d.changedSteps.includes(x.key)).map(x=>x.id),agents:c.workerFacts.filter(x=>x.identity&&d.changedAgents.includes(x.key)).map(x=>x.identity)} }
 function changedCount(){let n=0;for(const id of current.keys())if(status(id))n++;return n}
 function notify(force=false){const signature=JSON.stringify([...current.keys()].map(id=>[id,status(id)]));if(force||signature!==lastSignature){lastSignature=signature;onChange?.()}}
 async function accept(snapshot,token,{direct=false}={}){
  if(closed||needsBaseline&&!direct)return;authorized=true;initialize();lastSnapshot=snapshot;const sequence=++generation;let calculated;
  try{calculated=await Promise.all(snapshot.projects.map(async p=>[p.id,await compute(p,snapshot)]))}catch{
   if(sequence!==generation||!authorized||closed)return;if(useCrypto){useCrypto=false;persistent=false;records.clear();initialized=false;try{calculated=await Promise.all(snapshot.projects.map(async p=>[p.id,await compute(p,snapshot)]))}catch{return}}else return;
  }
  if(sequence!==generation||!authorized||closed)return;const next=new Map(calculated);current=next;currentToken=token;
  for(const record of next.values()){if(!records.has(record.id))records.set(record.id,{seen:initialized?null:record.fields,opened:false,at:0,rev:initialized?-1:token})}
  initialized=true;needsBaseline=false;const collision=persist();
  if(collision){
   // Only the first successful, still-authorized accept may adopt a winner.
   // Discard all losing digest state, retain the winner's validated records,
   // and recompute without publishing intermediate state. Setting seededKey
   // prevents repeated adoption; removal/replacement during the next digest
   // invalidates its generation or fails closed inside persist().
   if(sequence!==generation||!authorized||closed||needsBaseline||seededKey)return;
   salt=collision.salt;records=collision.records;initialized=collision.initialized;seededKey=true;current.clear();currentToken=null;
   return accept(snapshot,token,{direct});
  }
  notify(true);
 }
 function mark(id){const c=current.get(id);if(!authorized||needsBaseline||!c||records.get(c.id)?.rev>currentToken)return false;records.set(c.id,{seen:c.fields,opened:true,at:Date.now(),rev:currentToken});persist();notify();return !needsBaseline}
  function clear({remove=true}={}){authorized=false;generation++;lastSnapshot=null;current.clear();currentToken=null;records.clear();lastSignature='';loaded=false;initialized=false;salt=null;persistent=false;seededKey=false;needsBaseline=false;if(remove)try{localStorage.removeItem(STORAGE)}catch{} }
 function storageChanged(event){
  if(closed||event.key!==STORAGE&&event.key!==null)return;
  if(event.newValue===null){requireAuthorizedBaseline();notify(true);return}
  if(!authorized||needsBaseline||!lastSnapshot)return;
  const latest=readStorage();if(!latest||latest.salt!==salt){if(seededKey){requireAuthorizedBaseline();notify(true)}return;}for(const [id,item] of latest.records){const own=records.get(id);if(!own||item.rev>own.rev||item.rev===own.rev&&item.at>own.at)records.set(id,item)}notify()
 }
 window.addEventListener('storage',storageChanged);
 return {accept,status,mark,changedCount,has:(id,token)=>current.has(id)&&(token===undefined||token===currentToken),isPersistent:()=>persistent,needsAuthorizedBaseline:()=>needsBaseline,clear,teardown(){closed=true;window.removeEventListener('storage',storageChanged);clear({remove:false})}};
}
