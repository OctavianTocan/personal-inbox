import SCHEMA from '../data/snapshot.schema.json';
// Date.parse alone silently normalizes impossible calendar dates and 24:00.
function strictDateTime(value){
 const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
 if(!m)return false;
 const [year,month,day,hour,minute,second]=m.slice(1,7).map(Number);
 if(year<1||month<1||month>12||hour>23||minute>59||second>59)return false;
 const leap=year%4===0&&(year%100!==0||year%400===0),days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(day<1||day>days[month-1])return false;
 if(m[7]!=='Z'){const zh=Number(m[9]),zm=Number(m[10]);if(zh>14||zm>59||zh===14&&zm!==0||m[7]==='-00:00')return false}
 return Number.isFinite(Date.parse(value))
}
function validate(value,schema,key='snapshot'){const fail=msg=>{throw Error(`${key}: ${msg}`)};const t=Array.isArray(value)?'array':value===null?'null':typeof value;const types=Array.isArray(schema.type)?schema.type:[schema.type];if(!types.includes(t)&&!(types.includes('integer')&&Number.isInteger(value)))fail('wrong type');if(value===null)return;if('const'in schema&&value!==schema.const)fail('wrong version');if(schema.enum&&!schema.enum.includes(value))fail('unknown option');if(t==='string'){if(value.length<(schema.minLength??0)||value.length>(schema.maxLength??5000)||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(value)||schema.pattern&&!new RegExp(schema.pattern).test(value))fail('invalid text');if(schema.format==='date-time'&&!strictDateTime(value))fail('include a valid calendar date, time and known timezone');if(schema.format==='uri'){let u;try{u=new URL(value)}catch{fail('invalid source link')}if(u.protocol!=='https:'||u.username||u.password||!u.hostname)fail('link must be HTTPS without credentials')}}
if(t==='number'&&(!Number.isFinite(value)||value<(schema.minimum??-Infinity)||value<=(schema.exclusiveMinimum??-Infinity)||value>(schema.maximum??Infinity)))fail('number out of range');if(t==='array'){if(value.length<(schema.minItems??0)||value.length>(schema.maxItems??Infinity))fail('list length out of range');value.forEach((v,i)=>validate(v,schema.items,`${key}[${i}]`));}
if(t==='object'){for(const name of schema.required||[])if(!Object.hasOwn(value,name))fail('missing '+name);for(const [k,v] of Object.entries(value)){if(!Object.hasOwn(schema.properties,k))fail('unexpected field '+k);validate(v,schema.properties[k],key+'.'+k)}}
}
function validSnapshot(s){validate(s,SCHEMA);if(s.native&&s.native.active>s.native.total)throw Error('Native active count exceeds total');if(s.system){if(s.system.metrics.some(m=>m.available>m.total))throw Error('Free capacity exceeds total');const requiredMetrics={cpu:'cores',ram:'GiB',swap:'GiB',disk:'GiB',temp:'GiB'};for(const [id,unit] of Object.entries(requiredMetrics)){const metric=s.system.metrics.find(m=>m.id===id);if(!metric||metric.unit!==unit)throw Error('Complete machine sample requires '+id+' in '+unit)}if(s.system.processes.length!==3)throw Error('Complete machine sample requires three individual RSS consumers');const z=s.system.zram;if(z.state==='present'?(z.physicalBackingMiB===null||z.logicalTotalMiB===null||z.logicalTotalMiB<=0):(z.physicalBackingMiB!==null||z.logicalTotalMiB!==null))throw Error('Zram physical backing and logical capacity must match observed presence');}for(let list of [s.projects,s.system?.metrics??[]])if(new Set(list.map(x=>x.id)).size!==list.length)throw Error('Duplicate ID');if(new Set(s.attention.map(a=>a.id)).size!==s.attention.length)throw Error('Duplicate attention ID');if(s.attention.some(a=>!s.projects.some(p=>p.id===a.projectId)))throw Error('Attention points to missing project');for(const p of s.projects){let terminal=['done','failed','interrupted','cancelled'].includes(p.state);if(terminal!==Boolean(p.end))throw Error('Terminal project must have an end record, and ongoing work must not');if(p.run){if(p.run.id===null&&p.run.startedAt===null)throw Error('Run identity and start cannot both be unknown in a run record');if(p.run.startedAt&&(Date.parse(p.run.startedAt)>Date.parse(p.observedAt)||p.end&&Date.parse(p.run.startedAt)>Date.parse(p.end.at)))throw Error('Run start is after observation or end');}if(p.end&&(Date.parse(p.end.at)>Date.parse(p.observedAt)||p.end.acknowledgedAt&&(Date.parse(p.end.acknowledgedAt)<Date.parse(p.end.at)||Date.parse(p.end.acknowledgedAt)>Date.parse(p.observedAt))))throw Error('Invalid handoff timestamp');if(terminal&&p.waitingOn!==null)throw Error('Terminal project cannot be waiting');if(terminal){if(p.workers.some(w=>w.assignment==='owner'&&!['done','failed','interrupted','cancelled','idle'].includes(w.state)))throw Error('An ended project cannot still have an executing or pending worker; track independently ongoing work as a separate active project')}for(const links of [p.links,...p.milestones.map(m=>m.links),...p.workers.filter(w=>w.activity).map(w=>w.activity.links)])if(new Set(links.map(l=>l.url)).size!==links.length)throw Error('Duplicate link destination within the same source group');const keys=p.workers.map(w=>workerKey(w));if(new Set(keys).size!==keys.length)throw Error('Duplicate worker identity or assignment');
for(const w of p.workers){const a=w.activity;if(!a)continue;if(Date.parse(a.observedAt)>Date.parse(p.observedAt))throw Error('Worker activity observed after project check');if(a.freshness==='last-known'&&!w.identity)throw Error('Last-known worker activity requires a verified stable source identity');if(a.freshness==='current'&&p.run?.startedAt&&Date.parse(a.observedAt)<Date.parse(p.run.startedAt))throw Error('Current worker activity predates the execution start');if(a.freshness==='current'&&Date.parse(p.observedAt)-Date.parse(a.observedAt)>25*60000)throw Error('Worker evidence is older than the project freshness window; keep exact evidence as last-known or obtain a new observation');if(!terminal&&a.freshness==='current'&&w.assignment==='owner'&&w.state==='running'&&['blocked','no-observed-execution','completed'].includes(a.evidence))throw Error('A running worker cannot be claimed from a blocker, lack of execution, or completed evidence; record its actual state');if(!terminal&&a.freshness==='current'&&w.assignment==='owner'&&['stalled','starting','planned'].includes(w.state)&&a.evidence==='progress')throw Error('Observed executing work conflicts with the worker state')}
if(p.waitingOn==='child'){const expected=aggregateChildState(p);if(p.state!==expected)throw Error('Child execution evidence requires project state '+expected+' while its lead waits');}else if(!terminal&&['running','stalled'].includes(p.state)){const expected=aggregateDirectEvidence(p);if(expected&&p.state!==expected)throw Error('Direct execution evidence requires project state '+expected+'; an occupied slot is not proof of running work');}if(new Set(p.milestones.map(m=>m.id)).size!==p.milestones.length)throw Error('Duplicate milestone ID');for(const m of p.milestones){if(new Set(m.owners).size!==m.owners.length)throw Error('Duplicate milestone owner');const live=['active','planned','blocked'].includes(m.state);if(terminal&&live)throw Error('An ended execution cannot have active, planned or currently blocked milestones; record the actual historical unfinished state');if(live&&!m.next)throw Error('Ongoing or queued milestone requires its next step or blocker');if(!live&&m.state!=='done'&&m.next)throw Error('Historical unfinished milestone cannot contain a live next action; track genuinely queued new work separately')}if(p.waitingOn==='user'&&!s.attention.some(a=>a.projectId===p.id&&!a.acknowledgedAt))throw Error('Waiting for the owner requires a verified outstanding question or approval');}validateWorkerOwnership(s.projects);for(const a of s.attention){if(Date.parse(a.raisedAt)>Date.parse(s.observedAt)||a.acknowledgedAt&&(Date.parse(a.acknowledgedAt)<Date.parse(a.raisedAt)||Date.parse(a.acknowledgedAt)>Date.parse(s.observedAt)))throw Error('Invalid attention timestamp');}if(s.system){if(s.system.processes.some((p,i)=>i>0&&s.system.processes[i-1].rssMiB<p.rssMiB))throw Error('Rank resident memory from highest to lowest');const ids=s.system.processes.map(p=>p.processId).filter(x=>x!==null);if(new Set(ids).size!==ids.length)throw Error('Duplicate process instance ID');const samples=s.system.rssSample;if(new Set(samples.map(x=>x.processId)).size!==samples.length)throw Error('Duplicate compact RSS process identity');for(const top of s.system.processes)if(top.processId&&!samples.some(x=>x.processId===top.processId&&x.name===top.name&&x.rssMiB===top.rssMiB))throw Error('Compact RSS observation must include identified top-three process');const boundary=s.system.processes[2].rssMiB;for(const sample of samples)if(sample.rssMiB>boundary&&!ids.includes(sample.processId))throw Error('Top three RSS list omits a higher measured process');}let latest=Date.parse(s.observedAt);if(latest>Date.now()+5*60000||[s.native,s.system,...s.projects].filter(Boolean).some(p=>Date.parse(p.observedAt)>latest))throw Error('Check timestamps against observedAt');return s}
// Source observations have independent clocks. Retaining a sample in a new revision may
// not change it, assign a new value at the same timestamp, or regress its timestamp.
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
function retainedSource(name,before,after){let earlier=Date.parse(before.observedAt),latest=Date.parse(after.observedAt);if(latest<earlier)throw Error(name+' observation is older than its stored sample');if(latest===earlier&&!same(before,after))throw Error(name+' data changed without a new observation')}
// Comparisons are bound to the previous observed machine sample, not the
// previous UI refresh, ranking or caller's asserted historical values.
function verifyComparisons(before,after){
 if(before.machine===after.machine&&Date.parse(before.observedAt)===Date.parse(after.observedAt))return;
 // A partial collection must not displace a complete last-known sample. The updater
 // may retain the prior machine object and submit unrelated project changes.
 if(before.machine===after.machine){
  if(before.metrics.some(m=>!after.metrics.some(n=>n.id===m.id)))throw Error('Machine sample dropped a previously monitored volume or resource');
  if(Object.keys(before.health).some(k=>before.health[k]!==null&&after.health[k]===null))throw Error('Machine sample dropped a previously observed health measurement; retain the complete last known sample');
  if(before.zram.state!=='unknown'&&after.zram.state==='unknown')throw Error('Zram state missing from new sample');
 }
 const matching=before.machine===after.machine;
 for(const m of after.metrics){const old=matching?before.metrics.find(x=>x.id===m.id&&x.unit===m.unit&&x.total===m.total):undefined;const expected=old&&old.available>0?old.available:null;if(m.previousAvailable!==expected)throw Error('Previous available value for '+m.id+' does not match the stored comparable sample');}
 const previousZram=matching&&before.zram.state==='present'&&after.zram.state!=='unknown'&&before.zram.physicalBackingMiB>0?before.zram.physicalBackingMiB:null;if(after.zram.previousPhysicalBackingMiB!==previousZram)throw Error('Previous zram backing does not match stored comparable sample');
 if(matching&&before.rssSample.length&&!after.rssSample.length)throw Error('New machine sample omitted verified compact RSS observations');
 for(const proc of after.processes){const old=matching&&proc.processId?before.rssSample.find(x=>x.processId===proc.processId&&x.name===proc.name):undefined;const expected=old&&old.rssMiB>0?old.rssMiB:null;if(proc.previousRssMiB!==expected)throw Error('Previous RSS does not match the stored process instance');}
}
// Keep minimal, private run watermarks even after an acknowledged/aged project vanishes
// from the active snapshot. They are never exposed via the reader or UI.
const dateEqual=(a,b)=>a===null&&b===null||a!==null&&b!==null&&Date.parse(a)===Date.parse(b);
const watermark=p=>({kind:p.kind,state:p.state,observedAt:p.observedAt,run:p.run,end:p.end?{at:p.end.at,acknowledgedAt:p.end.acknowledgedAt}:null});
const storedLifecycle=(snapshot,stored={})=>({...Object.fromEntries(snapshot.projects.map(p=>[p.id,watermark(p)])),...stored});
function preserveRunIdentity(old,p){if(!old.run)return;if(!p.run||old.run.id!==null&&p.run.id!==old.run.id||old.run.startedAt!==null&&!dateEqual(p.run.startedAt,old.run.startedAt))throw Error('Known run identity/start cannot be removed or changed in the same execution')}
function checkLifecycle(old,p){
 if(!old)return;
 if(old.kind!==p.kind)throw Error('Project kind cannot change for an existing identity');
 if(Date.parse(p.observedAt)<Date.parse(old.observedAt))throw Error('Project lifecycle observation regressed');
 if(old.end){
  if(p.end&&dateEqual(old.end.at,p.end.at)){
   preserveRunIdentity(old,p);
   if(p.state!==old.state)throw Error('Terminal outcome cannot change for the same execution');
   if(old.end.acknowledgedAt&&!dateEqual(old.end.acknowledgedAt,p.end.acknowledgedAt))throw Error('Acknowledged handoff cannot be reopened or have its acknowledgement changed');
   return;
  }
  if(!p.run?.startedAt||Date.parse(p.run.startedAt)<=Date.parse(old.end.at)||old.run?.id&&p.run.id===old.run.id)throw Error('A distinct execution with a verified start after the previous end is required to reopen a terminal project');
  return;
 }
 if(old.run){
  const conflictingId=old.run.id!==null&&p.run?.id!==old.run.id,conflictingTime=old.run.startedAt!==null&&!dateEqual(old.run.startedAt,p.run?.startedAt??null);
  if(conflictingId||conflictingTime){
   const after=old.run.startedAt??old.observedAt;
   if(!p.run?.startedAt||Date.parse(p.run.startedAt)<=Date.parse(after)||old.run.id&&p.run.id===old.run.id)throw Error('A distinct verified run is required; existing run identity cannot regress');
  }else preserveRunIdentity(old,p);
 }
}
// The parent waiting on a child is productive only with current evidence of an
// executing child. A genuine known blocker matters when no child is progressing.
function aggregateDirectEvidence(p){const current=p.workers.filter(w=>w.assignment==='owner'&&w.activity?.freshness==='current'&&!['done','failed','interrupted','cancelled','idle'].includes(w.state));if(current.some(w=>w.state==='running'&&w.activity.evidence==='progress'))return 'running';if(current.some(w=>['blocked','no-observed-execution'].includes(w.activity.evidence)))return 'stalled';return null}
function aggregateChildState(p){const children=p.workers.filter(w=>w.role==='child'&&w.assignment==='owner'),current=children.filter(w=>w.activity?.freshness==='current');if(current.some(w=>w.state==='running'&&w.activity.evidence==='progress'))return 'running';if(current.some(w=>['blocked','no-observed-execution'].includes(w.activity.evidence)&&!['done','failed','interrupted','cancelled'].includes(w.state)))return 'stalled';return 'waiting'}
// Every known stable worker has one canonical owning assignment per snapshot.
// Cross-project references are exact read-only mirrors and never add capacity.
function validateWorkerOwnership(projects){
 const owners=new Map(),refs=[];
 for(const p of projects)for(const w of p.workers){
  if(w.assignment==='owner'){
   if(w.ownerProjectId!==p.id)throw Error('Owned worker must belong to its own project');
   if(w.identity){if(owners.has(w.identity))throw Error('Stable worker identity has multiple project owners');owners.set(w.identity,w)}
  }else{
   if(!w.identity||w.ownerProjectId===p.id||!['contributor','unknown'].includes(w.role))throw Error('Worker reference requires a known distinct owning project and a non-executing reference role');refs.push(w)
  }
 }
 for(const ref of refs){const owner=owners.get(ref.identity);if(!owner||owner.ownerProjectId!==ref.ownerProjectId)throw Error('Worker reference has no matching canonical owner');for(const k of ['name','platform','model','machine','state','activity'])if(!same(ref[k],owner[k]))throw Error('Worker reference conflicts with its canonical owner')}
}
const workerKey=w=>w.identity?'id:'+w.identity:'assignment:'+JSON.stringify([w.platform,w.machine,w.name,w.role]);
const assignmentOf=w=>JSON.stringify([w.platform,w.machine,w.name,w.role]);
const activityValue=a=>{if(!a)return null;const {freshness,...rest}=a;return canonical(rest)};
async function fingerprint(a){if(!a)return null;const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(activityValue(a))));return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')}
async function initialWorkerMarks(p){const result={};for(const w of (p?.workers||[]).filter(w=>w.assignment==='owner')){result[workerKey(w)]={identity:w.identity,assignment:assignmentOf(w),observedAt:w.activity?.observedAt??null,digest:await fingerprint(w.activity)}}return result}
function genuinelyNewRun(old,p){const start=p.run?.startedAt;if(!old||!start)return false;const prior=old.end?.at??old.run?.startedAt??old.observedAt;return Date.parse(start)>Date.parse(prior)&&(!old.run?.id||p.run.id!==old.run.id)}
async function workerMarks(p,old,previous,globalMarks){
 const historical=new Map(Object.entries(old?.workers??await initialWorkerMarks(previous))),freshRun=genuinelyNewRun(old,p);
 for(const w of p.workers.filter(w=>w.assignment==='owner')){
  const key=workerKey(w),assignment=assignmentOf(w);let mark=historical.get(key);const shared=w.identity?globalMarks.get(key):null;if(shared?.observedAt&&(!mark?.observedAt||Date.parse(shared.observedAt)>Date.parse(mark.observedAt)))mark=shared;
  if(!w.identity&&[...historical.values()].some(x=>x.identity&&x.assignment===assignment)&&!freshRun)throw Error('Known worker identity cannot become unknown in the same execution');
  if(w.identity&&!mark&&!freshRun)mark=[...historical.values()].find(x=>!x.identity&&x.assignment===assignment);
  if(freshRun&&!w.identity)mark=null;
  const a=w.activity,digest=await fingerprint(a);
  if(a?.freshness==='last-known'){
   if(!w.identity||!mark?.observedAt||Date.parse(a.observedAt)!==Date.parse(mark.observedAt)||digest!==mark.digest)throw Error('Last-known worker evidence must exactly match a prior verified observation for that stable identity');
  }else if(mark?.observedAt){
   if(!a)throw Error('Known worker evidence cannot disappear; keep the exact sample as last-known or record new actual observation');
   const now=Date.parse(a.observedAt),prior=Date.parse(mark.observedAt);
   if(now<prior||now===prior&&digest!==mark.digest)throw Error('Worker activity regressed or changed at the same observation time');
  }
  historical.set(key,{identity:w.identity,assignment,observedAt:a?.observedAt??null,digest});
 }
 return Object.fromEntries(historical);
}
async function nextLifecycle(previous,next,stored){
 const old=storedLifecycle(previous,stored),map=new Map(Object.entries(old)),global=new Map();
 for(const [id,p] of map){for(const [key,m] of Object.entries(p.workers??await initialWorkerMarks(previous.projects.find(x=>x.id===id)))){if(!m.identity||!m.observedAt)continue;const prior=global.get(key);if(!prior||Date.parse(m.observedAt)>Date.parse(prior.observedAt))global.set(key,m);else if(Date.parse(m.observedAt)===Date.parse(prior.observedAt)&&m.digest!==prior.digest)throw Error('Historical worker identity has conflicting evidence')}}
 for(const p of next.projects){const earlier=map.get(p.id);checkLifecycle(earlier,p);map.set(p.id,{...watermark(p),workers:await workerMarks(p,earlier,previous.projects.find(x=>x.id===p.id),global)})}
 return Object.fromEntries(map);
}
const requestMark=a=>({projectId:a.projectId,kind:a.kind,raisedAt:a.raisedAt,acknowledgedAt:a.acknowledgedAt});
function nextRequestMarks(previous,next,stored){
 const marks=new Map(Object.entries({...Object.fromEntries(previous.attention.map(a=>[a.id,requestMark(a)])),...stored}));
 for(const a of next.attention){const old=marks.get(a.id);if(old){if(old.projectId!==a.projectId||old.kind!==a.kind||!dateEqual(old.raisedAt,a.raisedAt))throw Error('Attention ID cannot be reused for a different request');if(old.acknowledgedAt&&!dateEqual(old.acknowledgedAt,a.acknowledgedAt))throw Error('Acknowledged attention cannot be reopened; use a distinct ID for a genuine new request')}marks.set(a.id,requestMark(a))}
 return Object.fromEntries(marks);
}
function monotonic(previous,next){
 if(previous.system&&!next.system)throw Error('Retain the last verified machine reading.');
 if(previous.native&&!next.native)throw Error('Retain the last verified native capacity reading.');
 if(previous.system&&next.system){
  if(previous.system.machine===next.system.machine)retainedSource('Machine',previous.system,next.system);
  else if(Date.parse(next.system.observedAt)<=Date.parse(previous.system.observedAt))throw Error('New machine requires a later observation');
  verifyComparisons(previous.system,next.system);
 }
 if(previous.native&&next.native)retainedSource('Native capacity',previous.native,next.native);
 for(const p of next.projects){const old=previous.projects.find(x=>x.id===p.id);if(old)retainedSource('Project '+p.id,old,p)}
 for(const a of next.attention){const old=previous.attention.find(x=>x.id===a.id);if(!old)continue;if(Date.parse(a.raisedAt)!==Date.parse(old.raisedAt)||a.projectId!==old.projectId||a.kind!==old.kind)throw Error('Attention ID cannot be reused');if(old.acknowledgedAt&&(!a.acknowledgedAt||Date.parse(a.acknowledgedAt)<Date.parse(old.acknowledgedAt)))throw Error('Acknowledged attention cannot be reopened; use a distinct ID')}
}
export {SCHEMA,validSnapshot,same as sameCanonicalSnapshot};
export async function readState(env){
 const row=await env.DB.prepare('SELECT revision,payload,lifecycle_payload,requests_payload FROM snapshots WHERE id=1').first();
 return row?{revision:row.revision,snapshot:JSON.parse(row.payload),lifecycle:JSON.parse(row.lifecycle_payload),requests:JSON.parse(row.requests_payload)}:{revision:0,snapshot:null,lifecycle:{},requests:{}};
}
export async function readPublic(env){const {revision,snapshot}=await readState(env);return {revision,snapshot}}
export async function writeSnapshot(env,{expectedRevision:n,snapshot}){
 if(!Number.isSafeInteger(n)||n<0)throw Error('expectedRevision must be a nonnegative integer');
 if(new TextEncoder().encode(JSON.stringify(snapshot)).length>190000)throw Error('Snapshot exceeds 190kB');
 validSnapshot(snapshot);const payload=JSON.stringify(snapshot),prev=await readState(env);
 if(prev.snapshot&&same(snapshot,prev.snapshot))return {revision:prev.revision,observedAt:prev.snapshot.observedAt,unchanged:true};
 if(n!==prev.revision)throw Error('Revision conflict: read again');
 let lifecycle,requests;
 if(prev.snapshot){
  if(Date.parse(snapshot.observedAt)<=Date.parse(prev.snapshot.observedAt))throw Error('New snapshot must be later than the previous one');
  monotonic(prev.snapshot,snapshot);lifecycle=await nextLifecycle(prev.snapshot,snapshot,prev.lifecycle);requests=nextRequestMarks(prev.snapshot,snapshot,prev.requests)
 }else{
  // First authenticated write seeds only the authorized current snapshot. Never import
  // the old Site database, previous payloads, or a stale bundled fixture.
  lifecycle=await nextLifecycle(snapshot,snapshot,{});requests=nextRequestMarks(snapshot,snapshot,{});
 }
 const q=n===0?env.DB.prepare('INSERT OR IGNORE INTO snapshots (id,revision,captured_at,payload,previous_payload,lifecycle_payload,requests_payload) VALUES(1,1,?,?,?,?,?)').bind(snapshot.observedAt,payload,null,JSON.stringify(lifecycle),JSON.stringify(requests)):env.DB.prepare('UPDATE snapshots SET revision=revision+1,captured_at=?,previous_payload=payload,payload=?,lifecycle_payload=?,requests_payload=? WHERE id=1 AND revision=?').bind(snapshot.observedAt,payload,JSON.stringify(lifecycle),JSON.stringify(requests),n);
 const x=await q.run();if(x.meta.changes!==1)throw Error('Revision conflict: read again');
 return {revision:n+1,observedAt:snapshot.observedAt,projects:snapshot.projects.length}
}
