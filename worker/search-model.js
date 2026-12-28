/* Private search projection: all data is already authorized. No persistent index.
   Every returned match is anchored to one actual source scope; model and computer
   must belong to the same worker. Header terms may disambiguate any owned scope.
   Related references point to their canonical owner and never pretend to execute
   the same agent in two records. Empty-query ordering remains the Inbox's urgency. */
const fold=v=>String(v??'').normalize('NFKD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1').normalize('NFC').toLowerCase();
const normalize=v=>fold(v).trim().replace(/\s+/gu,' ');
const graphemeSegmenter=(()=>{try{return new Intl.Segmenter('en',{granularity:'grapheme'})}catch{return null}})();
// Preserve the exact path/query/fragment/custom URI components. Only the
// scheme and hostname/authority (recorded links forbid credentials) compare
// case-insensitively. Do not parse/rewrite URI paths or percent escapes.
const uriText=v=>String(v??'').replace(/^([a-z][a-z0-9+.-]*:\/\/)([^/?#]*)/iu,(_,scheme,authority)=>scheme.toLowerCase()+authority.toLowerCase());
const uriQuery=v=>/^[a-z][a-z0-9+.-]*:\/\/[^\s]+$/iu.test(String(v??'').trim())?uriText(String(v).trim()):null;
const uriTerms=value=>[...new Set(String(value??'').trim().split(/\s+/u).map(uriQuery).filter(Boolean))];
export const hasExplicitUriQuery=value=>uriTerms(value).length>0;
const uriOnlyQuery=value=>{const parts=String(value??'').trim().split(/\s+/u).filter(Boolean);return parts.length>0&&parts.every(uriQuery)};
const field=(label,value,extra={})=>({label,value:String(value??''),text:normalize(value),...extra});
const fields=arr=>arr.filter(f=>f.text);
const termsOf=q=>[...new Set(normalize(q).split(' ').filter(Boolean))];
const urlFields=list=>(list||[]).flatMap(l=>{const source={sourceUrl:l.url,sourceLabel:l.label};return fields([field('Source label',l.label,source),field('Source URL',l.url,source)])});
const contains=(f,q)=>f.text.includes(q);
const all=(fs,terms)=>terms.every(t=>fs.some(f=>contains(f,t)));
const count=(f,terms)=>terms.filter(t=>contains(f,t)).length;
// Keys describe recorded scope identity, never result rank, excerpt or label.
// A missing worker identity remains explicitly unverified; the fallback is
// precisely the assignment tuple already used by the authoritative store.
const scopeKey=(kind,owner,...ids)=>[kind,owner,...ids].map(x=>encodeURIComponent(String(x))).join(':');
const workerScopeKey=(kind,owner,w)=>scopeKey(kind,owner,w.identity?'identity':'unverified-assignment',w.identity??JSON.stringify([w.platform,w.machine,w.name,w.role]));
const identityField=f=>['Model','Computer','Platform'].includes(f.label);
const agentScope=m=>m.kind==='worker'||m.kind==='reference';
// Relevance is still first. For equally relevant actual agent scopes, prefer
// observed blockers/no execution, current work, pending work, last-known,
// then historical outcomes. Opaque route identities are only the final tie.
function agentPriority(m){
 if(['stale','unverified'].includes(m.scopeState))return 4;
 if(m.scopeHistorical)return 5;
 if(m.scopeState==='stalled'||m.scopeEvidence==='Blocker observed'||m.scopeEvidence==='Execution not observed')return 0;
 if(m.scopeState==='running')return 1;
 if(['starting','waiting'].includes(m.scopeState))return 2;
 if(m.scopeState==='planned')return 3;
 return 4;
}
function equalAgentPriority(a,b,observed=true){
 if(!agentScope(a)||!agentScope(b))return 0;
 // A strict tie tuple: actual equally relevant source matches first, then
 // non-source agent urgency. Do not mix pairwise href fallbacks across groups.
 const sourcePriority=Number(Boolean(b.sourceMatchesCount))-Number(Boolean(a.sourceMatchesCount));if(sourcePriority)return sourcePriority;if(a.sourceMatchesCount)return 0;
 const priority=agentPriority(a)-agentPriority(b);if(priority||!observed)return priority;
 const at=a.scopeObservedAt?Date.parse(a.scopeObservedAt):0,bt=b.scopeObservedAt?Date.parse(b.scopeObservedAt):0;
 return (Number.isFinite(bt)?bt:0)-(Number.isFinite(at)?at:0);
}
const phraseIn=(query,value)=>(' '+query+' ').includes(' '+value+' ');
const statusWords=new Set(['working','running','active','finished','done','completed','stalled','blocked','waiting','starting','planned','stale','last-known','unverified','failed','interrupted','cancelled','canceled','idle']);
const stateForWord={working:'running',running:'running',active:'running',finished:'done',done:'done',completed:'done',stalled:'stalled',blocked:'stalled',waiting:'waiting',starting:'starting',planned:'planned',stale:'stale','last-known':'stale',last:'stale',known:'stale',unverified:'unverified',failed:'failed',interrupted:'interrupted',cancelled:'cancelled',canceled:'cancelled',idle:'idle'};
const scopeStateForWord=word=>stateForWord[word],stateSearchText=new Map([...new Set(Object.values(stateForWord))].map(state=>[state,[state,...[...statusWords].filter(word=>word!=='blocked'&&scopeStateForWord(word)===state)].join(' ')]));
// Search natural synonyms without changing the displayed actual evidence.
const effectiveStateField=info=>({label:'Agent effective state',value:info.scopeStatus,text:(stateSearchText.get(info.scopeState)||info.scopeState)+(info.scopeState==='stalled'&&info.scopeEvidence==='Blocker observed'?' blocked':'')});
// A pure model/name/computer + state query describes the matched agent,
// not an unrelated enclosing record state. Ordinary prose/title searches,
// exact identity phrases containing a state word, and explicit source URLs
// retain their existing literal search meaning. Record filters stay separate.
function scopeStatusQualifier(scope,own,header,terms,phrase){
 if(!agentScope(scope))return true;
 const lastKnownPair=phraseIn(phrase,'last known');if(!lastKnownPair&&!terms.some(t=>statusWords.has(t)))return true;
 if(own.some(f=>f.label==='Source label'&&f.text===phrase))return true;
 const ids=own.filter(f=>identityField(f)||f.label==='Agent'),titles=header.filter(f=>f.label==='Title'||f.label==='Type');
 const nonStateWords=terms.filter(t=>!statusWords.has(t)&&!(lastKnownPair&&['last','known'].includes(t)));
 const partOfIdentity=t=>ids.some(f=>contains(f,t)&&(phraseIn(phrase,f.text)||f.text.includes(phrase)||(nonStateWords.length&&nonStateWords.every(x=>contains(f,x)||titles.some(g=>contains(g,x))))))||titles.some(f=>f.label==='Title'&&phraseIn(phrase,f.text)&&contains(f,t));
 const explicit=terms.filter(t=>statusWords.has(t)&&!partOfIdentity(t));
 if(phraseIn(phrase,'last known')&&!partOfIdentity('last')&&!partOfIdentity('known'))explicit.push('last','known');
 if(!explicit.length)return true;
 const other=terms.filter(t=>!explicit.includes(t));
 if(!other.length||!other.some(t=>ids.some(f=>contains(f,t)))||!all([...ids,...titles],other))return true;
 const isPrior=t=>['stale','last-known','last','known','unverified'].includes(t),priorTerms=explicit.filter(isPrior),effective=scope.info.scopeState,recorded=scope.info.scopeRecordedState;
 if(priorTerms.length&&!priorTerms.every(t=>scopeStateForWord(t)===effective))return false;
 return explicit.filter(t=>!isPrior(t)).every(t=>scopeStateForWord(t)===(priorTerms.length?recorded:effective)&&(t!=='blocked'||scope.info.scopeEvidence==='Blocker observed'));
}
// Do not match every HTTPS hostname merely because someone types a letter or
// a model's decimal version. URL fields participate only for a URL/path-like
// query; their human-readable source labels remain searchable normally.
const urlIntent=q=>q.includes('://')||/(?:^|\s)(?:[a-z0-9-]+(?:[./][a-z][a-z0-9-]*)+|\/[a-z0-9-]+)(?:\S*)?(?:$|\s)/iu.test(q);
function snippet(f,terms,max=170){
 const original=f.value.trim().replace(/\s+/gu,' ');if([...original].length<=max)return original;
 const units=graphemeSegmenter?[...graphemeSegmenter.segment(original)].map(x=>x.segment):[...original];
 const offsets=[];let normalized='';for(let i=0;i<units.length;i++){const part=fold(units[i]);for(let j=0;j<part.length;j++)offsets.push(i);normalized+=part;}
 const positions=terms.map(t=>normalized.indexOf(t)).filter(n=>n>=0);let start=positions.length?Math.max(0,offsets[Math.min(...positions)]-45):0;start=Math.min(start,Math.max(0,units.length-max));let end=Math.min(units.length,start+max);
 if(start){const limit=Math.max(0,start-16);while(start>limit&&!/\s/u.test(units[start-1]))start--;}
 if(end<units.length){const limit=Math.max(start+80,end-16);while(end>limit&&!/\s/u.test(units[end]))end--;}
 return (start?'…':'')+units.slice(start,end).join('').trim()+(end<units.length?'…':'');
}
// A single address prefix may discover multiple actual destinations. A normal
// qualifier must describe the same scope or the same source, not a sibling
// destination that merely shares the prefix. Exact/multiple URIs use their
// established same-scope semantics instead.
function qualifySinglePrefixSources(scope,header,terms,phrase,needle,uriFields){
 const uriToken=normalize(needle),qualifiers=terms.filter(t=>t!==uriToken),qualifierPhrase=phrase.split(' ').filter(t=>t!==uriToken).join(' ');
 const context=[...scope.fields.filter(f=>!f.sourceUrl),...(scope.kind==='project'?[]:header)],uncovered=qualifiers.filter(t=>!all(context,[t]));
 const selected=new Set(uriFields.map(f=>f.sourceUrl)),groups=new Map();
 for(const f of scope.fields)if(f.sourceUrl&&selected.has(f.sourceUrl)){if(!groups.has(f.sourceUrl))groups.set(f.sourceUrl,[]);groups.get(f.sourceUrl).push(f)}
 const accepted=new Set(),labels=[],labelTerms=qualifiers.filter(t=>!all(header,[t]));
 // A qualifier fulfilled entirely by the actual record header remains record
 // context, even when an incidental source has the same title/state label.
 if(!labelTerms.length)return uriFields;
 for(const [url,fs] of groups){
   if(!all(fs,uncovered))continue;accepted.add(url);
   for(const f of fs)if(f.label==='Source label'&&all([...context,f],qualifiers)){
     const exact=f.text===qualifierPhrase,complete=labelTerms.length>0&&all([f],labelTerms),phrase=phraseIn(qualifierPhrase,f.text);
     if(exact||complete||phrase)labels.push({url,text:f.text,exact,complete,phrase});
   }
 }
 // An exact label beats an overlapping shorter label. Reordered qualifier
 // words still identify the same label, excluding real header context terms.
 // If context contains two separate labels, retain both; only suppress a
 // label that is a strict word-boundary substring of a more specific match.
 const strongest=labels.some(x=>x.exact)?labels.filter(x=>x.exact):labels.some(x=>x.complete)?labels.filter(x=>x.complete):labels;
 const specific=strongest.filter(x=>!strongest.some(y=>y.text!==x.text&&phraseIn(y.text,x.text))),labelMatches=new Set(specific.map(x=>x.url));
 return uriFields.filter(f=>(labelMatches.size?labelMatches:accepted).has(f.sourceUrl));
}
function candidate(scope,header,terms,phrase,agentFields,allowUrls,uriNeedles,uriOnly,exactNeedles){
 // A record's title/status may qualify a particular step/agent, but never
 // combine a model from one agent with the machine of another.
 let uriFields=[];
 if(uriNeedles.length){
   // An exact recorded URI is authoritative across the entire authorized
   // snapshot, not merely within one scope. Do not return an extension in
   // another record for a pasted exact address. Each explicit token must
   // still resolve within this very scope. Only an address absent as an
   // exact source may discover actual prefixes. Scheme/hostname alone fold.
   const sourceFields=scope.fields.filter(f=>f.label==='Source URL');
   for(const needle of uriNeedles){const candidates=sourceFields.filter(f=>uriText(f.value).startsWith(needle)),exact=candidates.filter(f=>uriText(f.value)===needle);if(!candidates.length||exactNeedles.has(needle)&&!exact.length)return null;uriFields.push(...(exact.length?exact:candidates));}
   if(uriNeedles.length===1&&!uriOnly&&!exactNeedles.has(uriNeedles[0])){uriFields=qualifySinglePrefixSources(scope,header,terms,phrase,uriNeedles[0],uriFields);if(!uriFields.length)return null;}
 }
 const uriUrls=new Set(uriFields.map(f=>f.sourceUrl));
 const own=scope.fields.filter(f=>uriNeedles.length?(f.sourceUrl?uriUrls.has(f.sourceUrl):!uriOnly):f.label!=='Source URL'||allowUrls),shared=uriOnly||scope.kind==='project'?[]:header,eligible=[...own,...shared];
 const agentScope=scope.kind==='worker'||scope.kind==='reference';
 // A qualifier may not borrow machine/model identity from another worker.
 // A complete recorded identity phrase is especially strong evidence of the
 // intended model/computer; a loose token in prose remains a prose match.
 const exactOwnSource=agentScope&&(own.some(f=>f.label==='Source label'&&f.text===phrase)||(uriNeedles.length&&all(own.filter(f=>f.sourceUrl),terms)));
 if(agentScope&&!exactOwnSource){const ownIdentity=own.filter(identityField);
   if(agentFields.some(f=>f.text.includes(' ')&&phraseIn(phrase,f.text)&&!ownIdentity.some(x=>x.text.includes(f.text))))return null;
   if(terms.some(t=>agentFields.some(f=>contains(f,t))&&!own.some(f=>contains(f,t))))return null;
 }
 if(!all(eligible,terms)||!terms.some(t=>own.some(f=>contains(f,t))))return null;
 if(!uriNeedles.length&&!scopeStatusQualifier(scope,own,header,terms,phrase))return null;
 const matched=own.filter(f=>count(f,terms));const single=matched.find(f=>f.text===phrase),exact=matched.find(f=>f.text.includes(phrase));
 const headerNeeded=!all(own,terms);
 const exactUriMatch=uriNeedles.length>0&&uriNeedles.every(n=>uriFields.some(f=>uriText(f.value)===n));
 let quality=uriNeedles.length?(exactUriMatch?(uriOnly?0:2):3):single?0:exact?1:headerNeeded?3:2;
 // Exact visible project title wins even over conceptually nested title matches.
 const type=scope.kind==='project'?0:scope.kind==='task'?1:scope.kind==='step'?2:scope.kind==='worker'?3:4;
 const best=(uriFields[0]||single||exact||[...matched].sort((a,b)=>count(b,terms)-count(a,terms)||a.value.length-b.value.length)[0]);
 // A recorded assignee name in a step is context, not the actual agent.
 // Prefer an exact visible agent name over that incidental duplicate field.
 const rank=(scope.kind==='reference'?100:0)+quality*10+type+(best.label==='Assigned to'?5:0);
 let label=best.label,combined=null;
 if(!uriNeedles.length&&scope.worker&&matched.some(f=>f.label==='Model')&&matched.some(f=>f.label==='Computer')&&all([...own.filter(identityField),...shared],terms)){combined=[scope.worker.model,scope.worker.machine].filter(Boolean).join(' on ');label='Model and computer';}
 // One matched scope can contain multiple authoritative links with the same
 // human label or matching URI prefix. Never imply that arbitrary first URL
 // was the only match. Exact full URI wins over its prefix extensions.
 let matchingSources=[];
 if(uriNeedles.length){const unique=new Map();for(const f of uriFields)if(!unique.has(f.sourceUrl))unique.set(f.sourceUrl,{url:f.sourceUrl,label:f.sourceLabel||'Open source',key:scopeKey('source',scope.ownerId,f.sourceUrl)});matchingSources=[...unique.values()]}
 else if(best.sourceUrl){
   const sourceFields=own.filter(f=>f.sourceUrl),byUrl=new Map();for(const f of sourceFields){if(!byUrl.has(f.sourceUrl))byUrl.set(f.sourceUrl,[]);byUrl.get(f.sourceUrl).push(f)}
   const sourceQualifiers=scope.kind==='project'?header:shared;
   matchingSources=[...byUrl].filter(([,fs])=>all([...fs,...sourceQualifiers],terms)&&terms.some(t=>fs.some(f=>contains(f,t)))).map(([url,fs])=>({url,label:fs[0].sourceLabel||'Open source',key:scopeKey('source',scope.ownerId,url)}));
 }
 const uniqueSource=matchingSources.length===1?matchingSources[0]:null;
 return {key:scope.key,kind:scope.kind,rank,label,best,combined,...scope.info,...(uriNeedles.length?{uriMatchMode:exactUriMatch?'exact':'prefix'}:{}),matchingSources,sourceMatchesCount:matchingSources.length,sourceUrl:uniqueSource?.url??null,sourceLabel:uniqueSource?.label??null,sourceKey:uniqueSource?.key??null,scopeLabel:scope.label,href:scope.href,projectId:scope.ownerId,workerId:scope.worker?.identity||null,workerIdentityVerified:scope.worker?!!scope.worker.identity:null,stepId:scope.stepId??null,taskKey:scope.taskKey??null,related:scope.kind==='reference',headerNeeded,matchFields:matched.map(f=>f.label)};
}
// Only actual structured recorded destinations participate. An acknowledged
// request or settled handoff may not have a pending search scope, but its
// exact address must still prevent an unrelated prefix from taking its place.
function recordedSourceUris(snapshot){
 const uris=new Set(),add=link=>{if(link?.url)uris.add(uriText(link.url))};
 for(const p of snapshot.projects){for(const l of p.links)add(l);for(const m of p.milestones)for(const l of m.links)add(l);for(const w of p.workers)for(const l of w.activity?.links||[])add(l);add(p.end?.handoff?.place)}
 for(const a of snapshot.attention)add(a.guidance?.place);return uris;
}
export function createSearchProjection(snapshot,api){
 let index,knownUris,lastQuery=null,lastMatches=[];
 const build=()=>snapshot.projects.map(p=>{
   const href=api.projectHref(p),status=api.health(p),header=fields([field('Title',api.titleOf(p)),field('Status',status),field('Record state',api.stateLabels[api.state(p)]||status),field('Type',p.kind==='thread'?'Thread':'Project')]);
   const scopes=[{kind:'project',key:scopeKey('project',p.id),info:api.projectMatchScope(p),ownerId:p.id,label:api.titleOf(p),href,fields:fields([...header,field('Latest evidence',p.summary),field('Recorded outcome',p.end?.message),...urlFields(p.links)])}];
   for(const m of p.milestones){const info=api.stepMatchScope(p,m);scopes.push({kind:'step',key:scopeKey('step',p.id,m.id),info,ownerId:p.id,stepId:m.id,label:m.title,href:api.stepHref(p,m),fields:fields([field('Step title',m.title),field('Step detail',m.detail),field('Next step',m.next),field('Step state',info.scopeStatus),field('Assigned to',m.owners.join(', ')),...urlFields(m.links)])});}
   for(const w of p.workers){const related=w.assignment==='reference',owner=related?api.byId.get(w.ownerProjectId):p;if(!owner)continue;const canonical=related?owner.workers.find(a=>a.assignment==='owner'&&a.identity&&a.identity===w.identity):w;if(!canonical)continue;const v=canonical,ownerHref=api.workerHref(owner,v);
     const kind=related?'reference':'worker',info=api.workerMatchScope(owner,v);scopes.push({kind,key:workerScopeKey(kind,owner.id,v),info,ownerId:owner.id,label:related?`${v.name} in ${api.titleOf(owner)}`:v.name,href:ownerHref,worker:v,fields:fields([field('Agent',v.name),field('Model',v.model),field('Computer',v.machine),field('Platform',api.platformLabel(v.platform)),field('Role',api.roleLabel(v)),field('Agent status',info.scopeStatus),effectiveStateField(info),field('Agent observation',info.scopeEvidence),field('Agent evidence',v.activity?.detail),field('Agent next step',v.activity?.next),...urlFields(v.activity?.links)])});}
   for(const a of api.alerts(p)){const info=api.taskMatchScope(a);scopes.push({kind:'task',key:scopeKey('task',p.id,a.key),info,ownerId:p.id,taskKey:a.key,label:a.guidance?.action||a.message,href:api.taskHref(p,a),fields:fields([field('Owner request',a.guidance?.action||a.message),field('Request reason',a.guidance?.reason),field('After response',a.guidance?.afterward),field('Request type',a.type),field('Request status',info.scopeStatus),...urlFields([a.guidance?.place].filter(Boolean))])});}
   const agentFields=scopes.filter(s=>s.kind==='worker'||s.kind==='reference').flatMap(s=>s.fields.filter(identityField));return {p,header,scopes,agentFields};
 });
 function matches(query,filter='all'){
   const terms=termsOf(query),phrase=normalize(query),allowUrls=urlIntent(phrase),uriNeedles=uriTerms(query),uriOnly=uriOnlyQuery(query),cacheKey=JSON.stringify([phrase,uriNeedles]);const passes=p=>filter==='all'||(filter==='attention'?api.needs(p):filter===api.state(p)||filter===api.shelfFor(p)?.id);
   if(!terms.length)return snapshot.projects.filter(passes).sort(api.sort).map(p=>({p,match:null,alternatives:[],rank:0}));
   if(!index)index=build();
   if(lastQuery!==cacheKey){
     // Ordinary text search does not need a global URL index. Build it once
     // for explicit-address queries from the current authorized scope fields.
     if(uriNeedles.length&&!knownUris)knownUris=recordedSourceUris(snapshot);
     const exactNeedles=uriNeedles.length?new Set(uriNeedles.filter(n=>knownUris.has(n))):null;
     const materialize=({best,combined,...match})=>({...match,excerpt:combined??snippet(best,terms)});
     lastMatches=index.map(e=>{const found=e.scopes.map(s=>candidate(s,e.header,terms,phrase,e.agentFields,allowUrls,uriNeedles,uriOnly,exactNeedles)).filter(Boolean).sort((a,b)=>a.rank-b.rank||equalAgentPriority(a,b)||a.href.localeCompare(b.href));if(!found.length)return null;
       // Retain actual ranked descriptors, but materialize excerpts only when
       // visible. The first four alternatives are unchanged. Extra pages are
       // selected by stable source-scope identity, not array index or label.
       const cache=new Map(),toMatch=m=>{if(!cache.has(m.key))cache.set(m.key,materialize(m));return cache.get(m.key)},tail=found.slice(1);
       const resultPage=(shown,hidden)=>({alternatives:shown.map(toMatch),visibleKeys:shown.map(m=>m.key),nextKeys:hidden.slice(0,8).map(m=>m.key),remaining:hidden.length,total:tail.length});
       const page=(revealed,{scope=null,source=null}={})=>{
         // Untouched records retain the original four-scope render cost.
         if(!revealed?.size&&!scope&&!source)return resultPage(tail.slice(0,4),tail.slice(4));
         const included=new Set(),covered=source?new Set((found[0].matchingSources||[]).map(l=>l.url)):null;
         const include=m=>{included.add(m.key);if(covered)for(const l of m.matchingSources||[])covered.add(l.url)};
         for(let i=0;i<tail.length;i++){const m=tail[i];if(i<4||revealed?.has(m.key)||scope?.(m))include(m)}
         // A focused source URL may occur in multiple matching scopes. Its
         // single exact visible source link survives via one authoritative
         // occurrence, not by eagerly revealing every duplicate scope.
         if(source)for(const m of tail)if(!included.has(m.key)&&(m.matchingSources||[]).some(l=>source(l)&&!covered.has(l.url)))include(m);
         const shown=[],hidden=[];for(const m of tail)(included.has(m.key)?shown:hidden).push(m);
         return resultPage(shown,hidden);
       };
       const initial=page();return {p:e.p,match:toMatch(found[0]),alternatives:initial.alternatives,additionalMatches:initial.remaining,alternativePage:page,matchingScopeKeys:found.map(m=>m.related?m.key.replace(/^reference:/,'worker:'):m.key),rank:found[0].rank};}).filter(Boolean).sort((a,b)=>a.rank-b.rank||equalAgentPriority(a.match,b.match,false)||api.sort(a.p,b.p));
     lastQuery=cacheKey;
   }
   return lastMatches.filter(e=>passes(e.p));
 }

 return {matches,rows:(q,filter)=>matches(q,filter).map(e=>e.p)};
}
