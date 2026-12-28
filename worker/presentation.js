import {validSnapshot,sameCanonicalSnapshot} from './store.js';
import {fieldRequests,fieldIndex} from './field-home.js';
import {decodeWorkerToken} from "./worker-route.js";
import {mountReader} from './reader.js';
import {mountPhoneFocus} from './phone-focus.js';
import {decodeFocusSounds} from './phone-focus-sounds.js';
import {hasExplicitUriQuery} from './search-model.js';
import {mountMotion} from './motion.js';
import {patchHTML} from './reconcile.js';
import {createReviewState} from './review-state.js';
import {createViewModel,ended,owned,workerTerminal,titleOf,human,cleanAction,platformLabel,projectHref,workerHref,stepHref,taskHref,stateLabels,milestoneLabels,firstSentence,dateFormat,timeAt,uniqueProse} from './view-model.js';
import {html,ico,keyAttr,preserveAttr,disclosureAttr,proseAttr,prose,timeTag,sourceLink,routeLink,mark} from './ui.js';
import {projectDetail,taskDetail,computerDetail,quickCapacity} from './detail-view.js';

const FOLDED_BUILD_ID=typeof __INBOX_RUNTIME_STAMP__==='string'?__INBOX_RUNTIME_STAMP__:'unbuilt';
const filters=[['all','All work'],['attention','Needs your review'],['changed','New or updated'],['stalled','Stalled'],['working','Working'],['waiting','Waiting'],['planned','Planned'],['last-known','Last known'],['unverified','Unverified'],['finished','Finished'],['failed','Failed'],['interrupted','Interrupted'],['cancelled','Cancelled']];
const filterLabel=id=>filters.find(f=>f[0]===id)?.[1]||'All work';
const validFilter=id=>filters.some(f=>f[0]===id)?id:'all';
const safeDecode=s=>{try{return decodeURIComponent(s||'')}catch{return ''}};
function routeOf(hash){const parts=String(hash||'#/home').replace(/^#\/?/,'').split('/'),[kind,id,branch,sub]=parts;if(kind==='project'&&id)return {kind,id:safeDecode(id),step:branch==='step'?safeDecode(sub):null,agentRequested:branch==='agent',agentToken:branch==='agent'&&parts.length===4?sub:null,agent:branch==='agent'&&parts.length===4?decodeWorkerToken(sub):null};if(kind==='task'&&id&&branch)return {kind,id:safeDecode(id),key:safeDecode(branch)};if(kind==='computer')return {kind};if(kind==='projects')return {kind,filter:validFilter(safeDecode(id))};return {kind:'home'}}
const detailRoute=r=>['project','task','computer'].includes(r.kind);
const hashOf=r=>r.kind==='home'?'#/home':r.kind==='projects'?`#/projects/${r.filter}`:r.kind==='computer'?'#/computer':r.kind==='task'?`#/task/${encodeURIComponent(r.id)}/${encodeURIComponent(r.key)}`:`#/project/${encodeURIComponent(r.id)}${r.agentRequested?`/agent/${encodeURIComponent(r.agentToken||'')}`:r.step?`/step/${encodeURIComponent(r.step)}`:''}`;
/* The previous route, not the current screen or a guessed title, owns the
   Back caption. Never expose an unavailable identifier as a display name. */
function backContext(vm,r,searching=false){
 if(r.kind==='home')return {title:'Inbox',compact:'Inbox',name:'Back to Inbox'};
 if(r.kind==='projects'){
  const title=r.filter==='all'?(searching?'Search results':'All work'):r.filter==='changed'?'Changed':filterLabel(r.filter),compact=r.filter==='all'&&searching?'Search':r.filter==='attention'?'For you':title;
  const scope=r.filter==='changed'?(searching?'Changed work search results, new or updated':'Changed work, new or updated'):r.filter==='all'&&searching?'Search results':r.filter==='attention'?(searching?'For you search results, needs your review':'For you, needs your review'):title+(searching&&r.filter!=='all'?' search results':'');
  return {title,compact,name:'Back to '+scope};
 }
 if(r.kind==='computer')return {title:'Capacity',compact:'Capacity',name:'Back to Capacity'};
 const p=vm?.byId.get(r.id),record=p?titleOf(p):null;
 if(r.kind==='task'){
  const task=p&&vm.alerts(p).find(a=>a.key===r.key),title=task?taskTitle(task):'Task details';
  return {title,compact:'Task',name:'Back to task: '+title+(record?' in '+record:'')};
 }
 if(r.agentRequested){
  const worker=p&&r.agent&&owned(p).find(w=>w.identity===r.agent),title=worker?human(worker.name):'Agent details';
  return {title,compact:'Agent',name:'Back to agent: '+title+(record?' in '+record:'')};
 }
 if(r.step){
  const step=p&&p.milestones.find(m=>m.id===r.step),title=step?.title||'Step details';
  return {title,compact:'Step',name:'Back to step: '+title+(record?' in '+record:'')};
 }
 const compact=p?.kind==='thread'?'Thread':p?'Project':'Work',title=record||'Previous work';
 return {title,compact,name:'Back to '+compact.toLowerCase()+': '+title};
}

const backCaption=label=>label.title===label.compact?`<span>${html(label.title)}</span>`:`<span><span class="back-caption-full">${html(label.title)}</span><span class="back-caption-compact">${html(label.compact)}</span></span>`;
const meta=s=>`<span class="meta">${html(s)}</span>`;
const titleText=(name,sub='')=>`<div class="heading"><h1>${html(name)}</h1>${sub?`<p class="meta">${html(sub)}</p>`:''}</div>`;
const empty=(title,body,action='',cls='')=>`<div class="empty-state${cls?' '+html(cls):''}"><span class="empty-sign" aria-hidden="true">${ico('INVENTORY_2')}</span><h2>${html(title)}</h2><p>${html(body)}</p>${action}</div>`;
const shortText=x=>String(x??'').trim();
const labelDate=(vm,iso,qualifier)=>`<span class="time-label">${html(qualifier)} ${timeTag(iso,vm)}</span>`;

function primaryModel(vm,p){const w=vm.primary(p),model=!ended(p)?String(w?.model??'').trim():'';return model?`${w.role==='lead'?'Lead model':'Worker model'}: ${model}`:''}
function primaryText(vm,p,sharedMachine=null,{omitName=false}={}){
 const w=vm.primary(p);if(!w)return 'No worker recorded';const name=human(w.name),machine=human(w.machine),state=vm.state(p),prior=['stale','unverified'].includes(state),historical=!ended(p)&&(prior||workerTerminal(w));
 const active=!ended(p)&&!prior?owned(p).filter(vm.executing):[],primaryActive=active.includes(w),count=active.length;
 const identity=historical?(workerTerminal(w)&&w.role==='lead'?`Last recorded lead: ${name}`:`Last recorded: ${name}`):name;
 const platform=w.platform==='Unknown'?'Platform unverified':platformLabel(w.platform),showMachine=machine&&machine!==sharedMachine,where=platform+(showMachine?' on '+machine:'');
 const model=primaryModel(vm,p),total=primaryActive&&count>1?`${countLabel(count,'active worker')} total`:count&&!primaryActive?countLabel(count,'other active worker'):'';
 let base=omitName&&!historical?where:identity+(w.platform==='Dot'&&name.toLowerCase().includes('dot')?(showMachine?' on '+machine:''):(w.platform==='Unknown'?', platform unverified'+(showMachine?' on '+machine:''):' via '+where));
 if(omitName&&!historical&&model)base=model+'; '+base;
 else if(model)base+=', '+model.charAt(0).toLowerCase()+model.slice(1);
 return base+(total?', '+total:'');
}
function countLabel(n,singular,plural=singular+'s'){return `${n} ${n===1?singular:plural}`}
function isUrgent(vm,p){return ['stalled','stale','unverified','failed'].includes(vm.state(p))||vm.health(p)==='Waiting for you'||vm.alerts(p).some(a=>!a.terminal)}
function rowLabel(vm,p){const s=vm.state(p),health=vm.health(p),request=vm.alerts(p).some(a=>!a.terminal);if((s==='running'&&health==='Working')||(s==='waiting'&&health==='Waiting')||(s==='planned'&&health==='Planned'))return request?'Request for you':'';if(ended(p)&&s==='done'&&!vm.pendingEnd(p))return request?'Request for you':'';return health+(request&&health!=='Waiting for you'?', request for you':'')}
function taskTitle(a){return cleanAction(a.guidance?.action)||a.type}
function lazyContents(vm,key,projectId,factory,force=false){return vm.lazyContents?vm.lazyContents(key,projectId,factory,force):factory()}
function compactTaskTitle(a){const title=taskTitle(a);const m=a.terminal&&title.match(/^(Review|Read|Check)\s+.+(?:'s|’s)\s+(?:finished|completed|ended|interrupted|failed|cancelled)\s+handoff$/i);return m?`${m[1]} handoff`:title}
function taskContext(p,a){return a.terminal?`${a.type} from ${titleOf(p)}`:`${a.type} in ${titleOf(p)}`}

/* Compact task queue. The distinction between a request, a terminal handoff
 * and a step already assigned to an agent is a real semantic distinction. */
function noticeRow(vm,p,a,{showEvidence=false}={}){
  const key=`task:${p.id}:${a.key}`,title=showEvidence?taskTitle(a):compactTaskTitle(a),context=title!==taskTitle(a)?titleOf(p):taskContext(p,a);
  const reason=firstSentence(a.guidance?.reason||a.message),compactContext=a.terminal&&p.state==='done'&&context!==titleOf(p)?titleOf(p):null;
  return `<details class="attention-row task-record ${a.terminal?'handoff-record':'request-record'}" ${disclosureAttr(key)} data-inspector-desktop data-route="${html(taskHref(p,a))}"><summary ${keyAttr(key+':summary')}><span class="task-icon">${ico(a.terminal?'CHECKLIST':'FLAG')}</span><span class="task-copy"><strong class="task-title">${html(title)}</strong><span class="task-meta-line"><small class="task-context">${compactContext?`<span class="task-context-full">${html(context)}</span><span class="task-context-compact" aria-hidden="true">${html(compactContext)}</span>`:html(context)}</small><small class="row-time"><span class="visually-hidden${compactContext?' task-time-qualifier':''}">${html(a.terminal?'Ended':'Raised')} </span>${timeTag(a.at,vm)}</small></span>${reason?`<span class="task-evidence evidence-preview${showEvidence?'':' enlarged-evidence'}" ${proseAttr(reason)}>${html(reason)}</span>`:''}</span><span class="row-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span></summary><div class="task-detail inline-detail" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${lazyContents(vm,key,p.id,()=>taskDetail(vm,p,a,{context:key,compact:true,displayTitle:title}))}</div></details>`;
}
function assignedKey(p,m){return `assigned:${p.id}:${m.id}`}
function assignedRow(vm,p,m,{nested=false}={}){
 const key=assignedKey(p,m),owner=m.owners.length?'Assigned to '+m.owners.map(human).join(', '):'Owner not recorded',status=milestoneLabels[m.state];
 return `<a class="task-item assigned-record${nested?' nested-assigned':''}" ${preserveAttr(key)} ${keyAttr(key)} href="${html(stepHref(p,m))}"><span class="task-icon">${ico(m.state==='blocked'?'HOURGLASS_EMPTY':m.state==='planned'?'SCHEDULE':'CHECKLIST')}</span><span class="task-copy"><strong>${html(m.title)}</strong><small>${html(status)}${nested?'':` in ${html(titleOf(p))}`}</small><small>${html(owner)}</small>${nested?`<span class="visually-hidden">${html('In '+titleOf(p))}</span>`:''}</span><span class="row-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span></a>`;
}
function taskStepCounts(steps){return [['blocked','blocked'],['active','in progress'],['planned','planned']].map(([state,label])=>{const n=steps.filter(m=>m.state===state).length;return n?`${n} ${label}`:''}).filter(Boolean).join(', ')}
function taskStepsRequired(vm,p,steps){return steps.some(m=>vm.requiredDetailKeys?.includes(assignedKey(p,m)))}
function taskGroupRequired(vm,p,steps){const key=`task-work:${p.id}`;return taskStepsRequired(vm,p,steps)||vm.requiredDetailKeys?.some(k=>k===key||k===key+':summary'||k.startsWith(key+':page:'))}
function taskStepPages(vm,p,steps,key,offset=0){
 const page=steps.slice(0,8),tail=steps.slice(8),nextKey=key+':page:'+offset;
 const title=tail.length>8?`Show 8 of ${countLabel(tail.length,'more step')}`:`Show ${countLabel(tail.length,'more step')}`;
 return page.map(m=>assignedRow(vm,p,m,{nested:true})).join('')+(tail.length?lazyMore(vm,nextKey,title,()=>taskStepPages(vm,p,tail,key,offset+8),{force:taskStepsRequired(vm,p,tail),cls:'group-more task-step-page'}):'');
}
function taskWorkGroup(vm,p,steps){
 const key=`task-work:${p.id}`,force=taskGroupRequired(vm,p,steps);
 if(steps.length===1&&!vm.lazyHas?.(key)&&!vm.requiredDetailKeys?.includes(key)&&!vm.requiredDetailKeys?.includes(key+':summary'))return assignedRow(vm,p,steps[0]);
 const counts=taskStepCounts(steps),name=titleOf(p),waiting=vm.state(p)==='waiting'?vm.health(p):'';
 return `<details class="group-more task-work-group" ${disclosureAttr(key)} data-project-id="${html(p.id)}"><summary ${keyAttr(key+':summary')}><span class="task-icon">${ico(p.kind==='thread'?'TERMINAL':p.icon)}</span><span class="task-group-copy"><strong>${html(name)}</strong><span class="visually-hidden">${html(countLabel(steps.length,'open step')+'. ')}</span><small>${html(counts)}</small>${waiting?`<small>${html(waiting)}</small>`:''}</span>${ico('CHEVRON_RIGHT')}</summary><div class="more-body task-work-body" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${lazyContents(vm,key,p.id,()=>taskStepPages(vm,p,steps,key),force)}</div></details>`;
}
function taskRecordPages(vm,groups,offset=0){
 const page=groups.slice(0,16),tail=groups.slice(16),key=`task-records:page:${offset}`,count=tail.reduce((n,g)=>n+g.steps.length,0);
 const title=tail.length>16?`Show 16 of ${countLabel(tail.length,'more record')} (${countLabel(count,'open step')})`:`Show ${countLabel(tail.length,'more record')} (${countLabel(count,'open step')})`;
 return page.map(({p,steps})=>taskWorkGroup(vm,p,steps)).join('')+(tail.length?lazyMore(vm,key,title,()=>taskRecordPages(vm,tail,offset+16),{force:tail.some(({p,steps})=>taskGroupRequired(vm,p,steps)),cls:'group-more task-record-page'}):'');
}
function more(key,label,body,cls='group-more'){return `<details class="${cls}" ${disclosureAttr(key)}><summary ${keyAttr(key+':summary')}><span>${html(label)}</span>${ico('CHEVRON_RIGHT')}</summary><div class="more-body">${body}</div></details>`}
function lazyMore(vm,key,label,factory,{force=false,cls='group-more'}={}){return `<details class="${cls}" ${disclosureAttr(key)}><summary ${keyAttr(key+':summary')}><span>${html(label)}</span>${ico('CHEVRON_RIGHT')}</summary><div class="more-body" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${lazyContents(vm,key,null,factory,force)}</div></details>`}
function tasksMarkup(vm,{wide=false}={}){
  const asks=vm.allAlerts.filter(x=>!x.a.terminal),handoffs=vm.allAlerts.filter(x=>x.a.terminal),owner=[...asks,...handoffs],work=vm.openWork,stepCount=work.reduce((sum,g)=>sum+g.steps.length,0);
  // One owner item on phone, three on desktop. Work steps are not owner
  // requests, and a representative next step never implies the whole queue.
  const limit=wide?3:1,visible=owner.slice(0,limit),rest=owner.slice(limit);
  const title=asks.length?countLabel(asks.length,'request')+(handoffs.length?`, ${countLabel(handoffs.length,'handoff')}`:''):handoffs.length?countLabel(handoffs.length,'handoff')+' to review':stepCount?countLabel(stepCount,'open step'):'';
  const taskCount=compact=>owner.length?`${asks.length?`<span class="task-request-count">${html(countLabel(asks.length,'request'))}</span>`:''}${asks.length&&handoffs.length?', ':''}${handoffs.length?`<span class="task-handoff-count">${html(countLabel(handoffs.length,'handoff')+(!asks.length&&!compact?' to review':''))}</span>`:''}`:html(title);
  const assignedVisible=owner.length?[]:work.slice(0,limit).map(({p,steps})=>({p,m:steps[0]})),visibleKeys=new Set(assignedVisible.map(({p,m})=>assignedKey(p,m))),workRest=work.map(({p,steps})=>({p,steps:steps.filter(m=>!visibleKeys.has(assignedKey(p,m)))})).filter(g=>g.steps.length),remainingSteps=workRest.reduce((sum,g)=>sum+g.steps.length,0);
  const restAsks=rest.filter(x=>!x.a.terminal),restHandoffs=rest.filter(x=>x.a.terminal);
  const remainingLabel=[restAsks.length?countLabel(restAsks.length,'request'):'',restHandoffs.length?countLabel(restHandoffs.length,'handoff'):'',remainingSteps?countLabel(remainingSteps,'open step'):''].filter(Boolean).join(', ');
  const hidden=rest.length+remainingSteps,remainingRows=rows=>rows.map(({p,a})=>noticeRow(vm,p,a,{showEvidence:wide})).join(''),hiddenBody=()=>(restAsks.length?'<h3 class="kind-label">Other requests</h3>'+remainingRows(restAsks):'')+(restHandoffs.length?'<h3 class="kind-label">Handoffs to review</h3>'+remainingRows(restHandoffs):'')+(remainingSteps?'<h3 class="kind-label">Open work steps</h3>'+taskRecordPages(vm,workRest):'');
  const force=workRest.some(({p,steps})=>taskGroupRequired(vm,p,steps));
  return `<section class="task-section" id="inbox-tasks" tabindex="-1" aria-labelledby="inbox-tasks-title" ${preserveAttr('home:tasks')}><div class="section-heading"><h2 id="inbox-tasks-title">Tasks</h2>${title?`<span class="section-count task-count"><span class="task-count-full">${taskCount(false)}</span><span class="task-count-large" aria-hidden="true">${taskCount(true)}</span></span>`:''}</div>${!owner.length&&!stepCount?'<p class="quiet-empty">No current requests or open work steps.</p>':''}<div class="task-list">${visible.map(({p,a})=>noticeRow(vm,p,a,{showEvidence:wide})).join('')}${assignedVisible.map(({p,m})=>assignedRow(vm,p,m)).join('')}${hidden?`<details class="group-more task-more" ${disclosureAttr('tasks:more')}><summary ${keyAttr('tasks:more:summary')}><span class="queue-line"><span>More tasks<span class="queue-total"> (${hidden})</span></span><small class="queue-context">${html(remainingLabel)}</small></span>${ico('CHEVRON_RIGHT')}</summary><div class="more-body" data-lazy-body="tasks:more" ${preserveAttr('tasks:more:body')}>${lazyContents(vm,'tasks:more',null,hiddenBody,force)}</div></details>`:''}</div></section>`;
}
function reviewRows(vm,query,filter){const rows=vm.searchRows(query,filter==='changed'?'all':filter);return filter==='changed'?rows.filter(p=>vm.review?.status(p.id)||vm.reviewRetained?.(p.id)):rows}
function filterCount(vm,query,filter){const rows=reviewRows(vm,query,filter);return filter==='changed'?rows.filter(p=>vm.review?.status(p.id)).length:rows.length}
function changeNotice(vm,p,context,{peek=false}={}){
 const pending=vm.review?.status(p.id),opened=vm.reviewVisit?.(p.id),change=pending||opened;
 if(!change)return '';const isOpenUpdate=!!pending&&vm.reviewIsOpen?.(p.id),label=change.kind==='new'?'New here':change.origin==='viewed'?'Changed since your last view':'Changed since opening Inbox';
 const categories=change.kind==='new'?'':change.fieldLabels.join(', '),steps=(change.steps||[]).map(id=>p.milestones.find(m=>m.id===id)).filter(Boolean),agents=(change.agents||[]).map(id=>owned(p).find(w=>w.identity===id)).filter(Boolean);
 const otherAgent=(change.changedAgents?.length||0)>agents.length,removedSteps=change.removedSteps||0,removedAgents=change.removedAgents||0;
 const stepLink=(m,single=false)=>`<a class="change-step-link change-destination" ${keyAttr(context+(single?':change-step':':change-step:'+m.id))} href="${html(stepHref(p,m))}"><span>${html(single?'View updated step':m.title)}${single?`<small>${html(m.title)}</small>`:''}</span>${ico('CHEVRON_RIGHT')}</a>`;
 const agentLink=w=>`<a class="change-agent-link change-destination" ${keyAttr(context+':change-agent:'+w.identity)} href="${html(workerHref(p,w))}"><span>${html(human(w.name))}<small>${html(platformLabel(w.platform)+(w.machine?' on '+human(w.machine):''))}</small></span>${ico('CHEVRON_RIGHT')}</a>`;
 const stepBody=steps.map(m=>stepLink(m,steps.length===1)).join('')+(removedSteps?`<p class="change-removed">${countLabel(removedSteps,'step removed','steps removed')}</p>`:'');
 const agentBody=agents.map(agentLink).join('')+(removedAgents?`<p class="change-removed">${countLabel(removedAgents,'agent assignment removed','agent assignments removed')}</p>`:'')+(otherAgent?'<p class="change-removed">Other agent evidence changed; identity not verified.</p>':'');
 const single=steps.length===1&&!agents.length&&!removedSteps&&!removedAgents&&!otherAgent;
 const countParts=[steps.length?countLabel(steps.length,'step','steps'):'',agents.length?countLabel(agents.length,'agent','agents'):''].filter(Boolean),removed=removedSteps+removedAgents;
 const specific=stepBody||agentBody,visualCount=[countParts.length?countParts.join(', ')+' updated':'',removed?countLabel(removed,'removed','removed'):''].filter(Boolean).join('; ');
 const accessibleCount=[steps.length?countLabel(steps.length,'step updated','steps updated'):'',agents.length?countLabel(agents.length,'agent assignment updated','agent assignments updated'):'',removedSteps?countLabel(removedSteps,'step removed','steps removed'):'',removedAgents?countLabel(removedAgents,'agent assignment removed','agent assignments removed'):'',otherAgent?'other agent evidence changed':''].filter(Boolean).join(', ');
 const categoryText=categories?`<p class="change-labels change-labels-large">${html(categories)}</p>`:'';
 const fold=(title,body,plain=false)=>`<details class="change-review-fold${plain?' change-category-only':''}" ${disclosureAttr(context+':change-areas')}><summary ${keyAttr(context+':change-areas:summary')} aria-label="${html(plain?title:['Review changes',visualCount,accessibleCount].filter(Boolean).join(': '))}"><span>${plain?html(title):`<span class="change-count-detail">${html(visualCount||'Review changes')}</span><span class="change-count-short" aria-hidden="true">Review changes</span>`}</span>${ico('CHEVRON_RIGHT')}</summary><div class="change-review-body">${body}</div></details>`;
 const actions=single?stepBody:specific?fold('Review changes',categoryText+`${stepBody?'<h4>Steps</h4>'+stepBody:''}${agentBody?'<h4>Agent evidence</h4>'+agentBody:''}`):categories?fold(countLabel(change.fields.length,'area updated','areas updated'),categoryText,true):'';
 return `<section class="change-notice changed-action-notice${single?' change-single':''}" ${preserveAttr(context+':change-notice')}><div><strong>${html(peek?'Changed areas':label)}</strong>${categories?`<p class="change-labels change-labels-normal">${html(categories)}</p>`:''}${actions}</div>${isOpenUpdate&&context.startsWith('inspector:')?`<button class="mark-latest-viewed" data-review-id="${html(p.id)}" ${keyAttr(context+':mark-latest')}>Mark current updates viewed</button>`:''}</section>`;
}
function changedStrip(vm){const n=vm.review?.changedCount()||0;return n?`<a class="changed-strip" href="#/projects/changed" ${preserveAttr('changed:count')} ${keyAttr('changed:count')}><span aria-label="${n} new or updated records"><span class="changed-count-normal">${n} new or updated</span><span class="changed-count-small">${n} changes</span></span>${ico('CHEVRON_RIGHT')}</a>`:''}
function workRow(vm,p,{groupMachine=null,groupIds=null,scopeIds=null}={}){
 const key=`work:${p.id}`,state=vm.state(p),time=ended(p)&&p.end?.at?p.end.at:p.observedAt,qualifier=ended(p)&&p.end?.at?'Ended':'Checked';
 const change=vm.review?.status(p.id),preview=vm.compactPreview(p,vm.mobileFocus),content=preview.text,caution=['stale','unverified'].includes(state),special=rowLabel(vm,p),primary=primaryText(vm,p,groupMachine),relation=vm.relatedCaption(p,groupIds,scopeIds),relationStates=relation?[...new Set(relation.rows.map(({r})=>vm.shelfFor(r)?.label.toLowerCase()||'another state'))].join(' and '):null;
 const next=(!ended(p)&&!caution)?vm.nextStep(p):null,showNext=next&&next.title&&(!content||!content.toLowerCase().includes(next.title.toLowerCase())),worker=vm.primary(p),nameInNext=showNext&&worker&&next.title.toLowerCase().startsWith(String(worker.name).toLowerCase()+' '),mobilePrimary=nameInNext?primaryText(vm,p,groupMachine,{omitName:true}):primary;
 const closedContent=`<span class="closed-mark">${mark(p)}</span><span class="work-name"><span class="work-title-line"><strong>${html(titleOf(p))}</strong><small class="row-time">${change?`<span class="record-change-marker" aria-label="${html(change.kind==='new'?'New to this Inbox':change.origin==='viewed'?'Changed since your last view':'Changed since opening Inbox')}">${html(change.label)}</span>`:''}<span class="visually-hidden">${html(qualifier)} </span>${timeTag(time,vm)}</small></span>${special?`<span class="row-health${isUrgent(vm,p)?' attention-text':''}">${html(special)}</span>`:''}${content?`<span class="row-excerpt evidence-preview" ${proseAttr(content)}>${html(content)}</span>`:preview.deferred?'<span class="row-excerpt-deferred">Recorded evidence in details</span>':''}${showNext?`<small class="next-preview"><span class="next-prefix">${html(next.state==='blocked'?'Blocked step':next.state==='active'?'Now':'Next')}: </span><span class="next-text" ${proseAttr(next.title)}>${html(next.title)}</span></small>`:''}<span class="work-bottom"><small class="agent-caption${mobilePrimary!==primary?' has-compact':''}"><span class="caption-full">${html(primary)}</span>${mobilePrimary!==primary?`<span class="caption-compact">${html(mobilePrimary)}</span>`:''}</small>${relation?`<small class="relation-caption" aria-label="${html(relation.label+' in '+relationStates+(relation.outside?'; '+relation.outside+' outside this view':''))}"><span class="relation-full">${html(relation.label)}${relation.outside?` <span class="relation-outside">(${relation.outside} outside this view)</span>`:''}</span><span class="relation-compact">${html(relation.label)}${relation.outside===relation.count?' elsewhere':''}</span></small>`:''}</span></span><span class="row-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span>`;
 if(vm.mobileFocus)return `<a class="work-entry work-summary mobile-focus-link ${html(state)}" data-project-id="${html(p.id)}"${change?` data-change-state="${html(change.kind)}"`:''} ${preserveAttr(key)} ${keyAttr(key+':summary')} href="${html(projectHref(p))}">${closedContent}</a>`;
 return `<details class="work-entry ${html(state)}" ${disclosureAttr(key)} data-project-id="${html(p.id)}"${change?` data-change-state="${html(change.kind)}"`:''} data-inspector-desktop data-route="${html(projectHref(p))}"><summary class="work-summary" ${keyAttr(key+':summary')}>${closedContent}</summary><div class="open-entry inline-detail" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${lazyContents(vm,key,p.id,()=>projectDetail(vm,p,{context:key,compact:true,changeMarkup:changeNotice(vm,p,key)}))}</div></details>`;
}
function recordClusters(vm,rows,context,scopeIds){
 const clusters=vm.grouped([...rows]);return clusters.map(g=>{
  if(!g.related)return workRow(vm,g.items[0],{scopeIds});
  // Only actual direct/reference relationships create these adjacent siblings.
  // The label makes no assertion about the real Thread group name or priority.
  const groupIds=new Set(g.items.map(p=>p.id)),machines=[...new Set(g.items.map(p=>vm.primary(p)?.machine).filter(Boolean))],sharedMachine=machines.length===1&&g.items.every(p=>vm.primary(p)?.machine===machines[0])?machines[0]:null;
  return `<div class="thread-cluster" ${preserveAttr(`${context}:cluster:${g.key}`)}><div class="cluster-label"><span>${ico('STACKS')}${countLabel(g.items.length,'related thread')}${sharedMachine?' on '+html(human(sharedMachine)):''}</span></div><div class="cluster-rows">${g.items.length<=4?g.items.map(p=>workRow(vm,p,{groupMachine:sharedMachine,groupIds,scopeIds})).join(''):g.items.slice(0,3).map(p=>workRow(vm,p,{groupMachine:sharedMachine,groupIds,scopeIds})).join('')+pagedRelatedFamily(vm,g.items.slice(3),`${context}:cluster:${g.key}`,{groupMachine:sharedMachine,groupIds,scopeIds})}</div></div>`;
 }).join('');
}
/* Keep genuine large families connected without forcing a long initial work list.
   The complete family and view scope stay available to every paged row's
   relation caption, and exact selected records can materialize their path. */
function pagedRelatedFamily(vm,items,context,rowOptions,offset=0){
 const size=8,page=items.slice(0,size),tail=items.slice(size),key=context+':more:'+offset;
 const title=tail.length?`Show ${page.length} of ${countLabel(items.length,'more related thread')}`:`Show ${countLabel(items.length,'more related thread')}`;
 return lazyMore(vm,key,title,()=>page.map(p=>workRow(vm,p,rowOptions)).join('')+(tail.length?pagedRelatedFamily(vm,tail,context,rowOptions,offset+size):''),{force:items.some(p=>vm.requiredRecords?.has(p.id)),cls:'group-more cluster-more'});
}
/* Keep one actual related cluster intact. A very large overflow is a
   sequence of native More disclosures with explicit remaining counts; the
   next body is built only when deliberately opened (or required by an exact
   selected route), rather than blocking a spring on eighty new summaries. */
function pagedWorkOverflow(vm,groups,context,label,scopeIds,offset=0){
 const size=16,page=groups.slice(0,size),tail=groups.slice(size),visible=page.flatMap(g=>g.items),all=groups.flatMap(g=>g.items),noun=label==='Threads'?'thread':'project',key=offset===0?context+':more':context+':more:'+offset;
 const title=tail.length?`Show ${visible.length} of ${countLabel(all.length,'more '+noun)}`:`Show ${countLabel(all.length,'more '+noun)}`;
 return lazyMore(vm,key,title,()=>recordClusters(vm,visible,context+':rest:'+offset,scopeIds)+(tail.length?pagedWorkOverflow(vm,tail,context,label,scopeIds,offset+size):''),{force:all.some(p=>vm.requiredRecords?.has(p.id)),cls:'group-more paged-overflow'});
}
function shelfBody(vm,rows,shelf,scopeIds){
 const threads=rows.filter(p=>p.kind==='thread'),projects=rows.filter(p=>p.kind!=='thread');
 return [ ['Threads',threads],['Projects',projects] ].filter(([,a])=>a.length).map(([label,a])=>{
  const groups=vm.grouped([...a]),cap=shelf.id==='stalled'?3:shelf.id==='working'?8:shelf.id==='waiting'?4:shelf.id==='planned'?3:6;let visible=groups.slice(0,cap).flatMap(g=>g.items),rest=groups.slice(cap);
  return `<div class="shelf-kind" ${preserveAttr(`shelf:${shelf.id}:${label}`)}>${label==='Projects'&&threads.length&&projects.length?`<h3 class="kind-label">Projects</h3>`:''}${recordClusters(vm,visible,`shelf:${shelf.id}:${label}`,scopeIds)}${rest.length?pagedWorkOverflow(vm,rest,`shelf:${shelf.id}:${label}`,label,scopeIds):''}</div>`;
 }).join('');
}
function workList(vm,rows,searching=false){
 if(!rows.length)return empty(searching?'No matches':'No work recorded',searching?'Try a different name, model, computer or state.':'Work will appear when the next verified snapshot includes it.',searching?'<button class="text-action" id="clear-search-results">Clear search and filters</button>':'');
 const scopeIds=new Set(rows.map(p=>p.id)),groups=vm.shelves.map(s=>({...s,rows:rows.filter(s.match).sort(vm.sort)})).filter(s=>s.rows.length),hasCurrent=groups.some(s=>['stalled','working','waiting','planned'].includes(s.id)),hasExecuting=groups.some(s=>['stalled','working','waiting'].includes(s.id));
 return groups.map(s=>{const open=searching||['stalled','working','waiting'].includes(s.id)||!hasExecuting&&s.id==='planned'||!hasCurrent&&s.id==='last-known',threads=s.rows.filter(p=>p.kind==='thread').length,projects=s.rows.length-threads,mix=threads&&projects?`${countLabel(threads,'thread')}, ${countLabel(projects,'project')}`:'';return `<details class="lane shelf ${html(s.id)}" ${disclosureAttr('shelf:'+s.id)} ${open?'open':''}><summary ${keyAttr(`shelf:${s.id}:summary`)}><h2>${html(s.label)}</h2><span class="shelf-count">${s.rows.length}</span>${mix?`<span class="shelf-type-count">${html(mix)}</span>`:''}${ico('CHEVRON_RIGHT')}</summary><div class="shelf-body" data-lazy-body="${html('shelf:'+s.id)}" ${preserveAttr('shelf:'+s.id+':body')}>${lazyContents(vm,'shelf:'+s.id,null,()=>(s.id==='last-known'?'<p class="shelf-explanation">No recent execution evidence.</p>':'')+shelfBody(vm,s.rows,s,scopeIds),open||s.rows.some(p=>vm.requiredRecords?.has(p.id)))}</div></details>`}).join('');
}
/* Typed search answers make the matching evidence and actual destination
   visible before opening. Empty search keeps the state-first shelves; a
   specific query is relevance-first, with canonical reference matches
   separated rather than suggesting the same worker executes twice. */
function matchedSearchRows(vm,query,filter){return vm.searchMatches(query,filter==='changed'?'all':filter).filter(({p})=>filter!=='changed'||vm.review?.status(p.id)||vm.reviewRetained?.(p.id))}
function matchAction(match){return match.kind==='step'?'Open step':match.kind==='task'?'Open task':match.kind==='reference'?'Open assigned agent':match.kind==='worker'?(match.workerIdentityVerified?'Open agent':'Open agent’s record'):'Open record'}
function matchDescription(vm,p,match){
 const owner=vm.byId.get(match.projectId);
 if(match.related)return `Referenced here; assigned in ${owner?titleOf(owner):match.scopeLabel}`;
 if(match.kind==='worker')return match.label==='Agent'?'Agent name':`${match.label} for ${match.scopeLabel}`;
 if(match.kind==='step')return match.label==='Step title'?'Step':`${match.label} in ${match.scopeLabel}`;
 if(match.kind==='task')return match.label==='Owner request'?'Owner request':`${match.label} in ${match.scopeLabel}`;
 return match.label==='Title'?'Matching record title':match.label;
}
/* Match identity is an actual source scope, never a relevance rank or
   position. A CAS may promote a secondary match to primary; the focused
   exact step/worker/task must remain that target, or safely lose focus. */
function matchScopeKey(p,match){return `search:${p.id}:scope:${match.key??[match.kind,match.projectId,match.workerId,match.stepId,match.taskKey].map(x=>encodeURIComponent(x??'')).join(':')}`}
function matchText(vm,p,match,primary=false){
 const description=matchDescription(vm,p,match),label=match.uriMatchMode==='prefix'?(description.startsWith('Source URL')?description.replace(/^Source URL/,'Address prefix match'):`Address prefix match. ${description}`):description.replace(/^Source URL(?= in |$)/,'Source'),repeatsTitle=match.kind==='project'&&match.label==='Title'&&match.excerpt===titleOf(p),excerpt=match.label==='Source URL'&&(match.sourceUrl||match.sourceMatchesCount)?'':match.excerpt,scopeRole=match.kind==='step'?'Step':match.kind==='task'?'Task':'Agent',scopeTime=match.kind!=='project'&&match.scopeObservedAt&&(match.kind==='task'||match.scopeObservedAt!==(ended(p)&&p.end?.at?p.end.at:p.observedAt))?`<span class="match-scope-time">${html(match.scopeTimeLabel||'Observed')} ${timeTag(match.scopeObservedAt,vm)}</span>`:'',scopeStatus=match.kind!=='project'&&match.scopeStatus,foldLabel=scopeStatus&&['Step','Agent name','Owner request'].includes(label),repeatsState=scopeStatus&&String(excerpt).trim().toLowerCase()===String(scopeStatus).trim().toLowerCase();
 // The primary row already shows its actual matching record title and
 // chevron. Preserve provenance/action in the link's accessible name without
 // adding two repetitive visual lines. Alternative detail rows keep labels.
 if(primary&&repeatsTitle)return `<span class="match-provenance visually-hidden">${html(label)}</span><span class="match-destination visually-hidden">${html(matchAction(match))}</span>`;
 return `${!foldLabel?`<span class="match-provenance">${html(label)}</span>`:''}${scopeStatus?`<span class="${foldLabel?'match-provenance':'match-scope-status'}">${html(scopeRole)}: ${html(scopeStatus)}</span>`:''}${scopeTime}${!repeatsTitle&&!repeatsState&&excerpt?`<span class="match-excerpt" ${proseAttr(excerpt)}>${html(excerpt)}</span>`:''}<span class="match-destination">${html(matchAction(match))}</span>`;
}
function matchingSource(match,scopeKey,recordKey,seen,foldToken,paging){
 const actual=match.matchingSources?.length?match.matchingSources:match.sourceUrl?[{url:match.sourceUrl,label:match.sourceLabel||'Open matching source'}]:[];
 const sources=actual.filter(l=>!seen.has(l.url));for(const l of sources)seen.add(l.url);
 if(!sources.length)return actual.length?'<p class="meta match-source-shared">Matching source shown above.</p>':'';
 const key=l=>recordKey+':source:'+l.url;
 const prefix=match.uriMatchMode==='prefix';
 if(sources.length===1&&!prefix)return sourceLink({url:sources[0].url,label:'Source: '+sources[0].label},key(sources[0]));
 const choice=(l,single=false)=>`<div class="match-source-choice${single?' match-source-prefix':''}"><a class="source-link" ${keyAttr(key(l))} href="${html(l.url)}" target="_blank" rel="noopener noreferrer" aria-label="${html('Source: '+l.label+', address '+l.url)}">${html('Source: '+l.label)}</a><small class="match-source-address">${html(prefix?l.url:l.url.replace(/^[a-z][a-z0-9+.-]*:\/\//i,''))}</small></div>`;
 if(sources.length===1)return choice(sources[0],true);
 const choices=sources.map(l=>choice(l)).join('');
 const foldKey=scopeKey+':sources:'+foldToken;
 return `<details class="group-more match-source-choices" ${disclosureAttr(foldKey)}${paging?.folds?.get(foldKey)?' open':''}><summary ${keyAttr(foldKey+':summary')}><span>${countLabel(sources.length,'matching source')}</span>${ico('CHEVRON_RIGHT')}</summary><div class="match-source-list">${choices}</div></details>`;
}

function matchPage(result,paging){
 const {p,match,alternatives,additionalMatches=0,alternativePage}=result,key=`search:${p.id}`,revealed=paging?.revealed?.get(p.id),required=paging?.required;
 const requiredHere=[...required||[]],scopePrefix=key+':scope:',sourcePrefix=key+':source:',keep={scope:requiredHere.some(k=>k.startsWith(scopePrefix))?m=>required.has(matchScopeKey(p,m)):null,source:requiredHere.some(k=>k.startsWith(sourcePrefix))?l=>required.has(sourcePrefix+l.url):null};
 return alternativePage?alternativePage(revealed,keep):{alternatives,remaining:additionalMatches,total:alternatives.length+additionalMatches,visibleKeys:alternatives.map(m=>m.key),nextKeys:[]};
}
function matchResult(vm,result,foldToken,paging){
 const {p,match}=result,{alternatives,remaining,total,nextKeys}=matchPage(result,paging);
 const key=`search:${p.id}`,scopeKey=matchScopeKey(p,match),seenSources=new Set(),state=vm.state(p),time=ended(p)&&p.end?.at?p.end.at:p.observedAt,qualifier=ended(p)&&p.end?.at?'Ended':'Checked',change=vm.review?.status(p.id);
 return `<article class="match-result ${html(state)}" ${preserveAttr(key)} data-search-id="${html(p.id)}"><a class="match-primary" ${keyAttr(scopeKey)} data-search-route href="${html(match.href)}"><span class="closed-mark">${mark(p)}</span><span class="match-copy"><span class="work-title-line"><strong>${html(titleOf(p))}</strong><small class="row-time"><span class="visually-hidden">${html(qualifier)} </span>${timeTag(time,vm)}</small></span><span class="match-state${isUrgent(vm,p)?' attention-text':''}">${match.kind!=='project'?'Record: ':''}${html(vm.health(p))}${change?` <span class="record-change-marker">${html(change.label)}</span>`:''}</span>${matchText(vm,p,match,true)}</span><span class="row-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span></a>${matchingSource(match,scopeKey,key,seenSources,foldToken,paging)}${alternatives.length?`<details class="group-more match-alternatives" ${disclosureAttr(key+':alternatives:'+foldToken)}${paging?.folds?.get(key+':alternatives:'+foldToken)?' open':''}><summary ${keyAttr(key+':alternatives:'+foldToken+':summary')}><span>${countLabel(total,'other matching detail')}</span>${ico('CHEVRON_RIGHT')}</summary><div class="match-alternative-list">${alternatives.map(a=>{const altKey=matchScopeKey(p,a);return `<div class="match-alternative" ${preserveAttr(altKey+':wrapper')}><a ${keyAttr(altKey)} data-search-route href="${html(a.href)}">${matchText(vm,p,a)}${ico('CHEVRON_RIGHT')}</a>${matchingSource(a,altKey,key,seenSources,foldToken,paging)}</div>`}).join('')}${remaining?`<button type="button" class="text-action match-more" ${keyAttr(key+':more:'+foldToken)} data-match-more="${html(p.id)}" aria-label="${html('Show '+countLabel(nextKeys.length,'more matching detail')+' in '+titleOf(p))}">Show ${countLabel(nextKeys.length,'more matching detail')}</button>`:''}${paging?.revealed?.has(p.id)?`<p class="meta match-reveal-count">Showing ${alternatives.length} of ${total} other matching details.</p>`:''}</div></details>`:''}</article>`;
}
const matchRecordLimit=group=>group==='direct'?16:8;
function matchRecordPage(rows,paging,group){
 const limit=matchRecordLimit(group),shown=[],hidden=[],required=[...paging?.required||[]];
 for(let i=0;i<rows.length;i++){const e=rows[i],id=e.p.id,key=`search:${id}`,pinned=paging?.requiredRecords?.has(id)||required.some(k=>k===key||['scope','source','alternatives','more'].some(kind=>k.startsWith(key+':'+kind+':')));(i<limit||paging?.records?.has(id)||pinned?shown:hidden).push(e)}
 return {shown,hidden,next: hidden.slice(0,limit)};
}
function matchGroupMarkup(vm,rows,group,foldToken,paging){
 if(!rows.length)return '';const related=group==='references',label=related?'Related matches':'Direct matches',name=related?'related':'direct',{shown,hidden,next}=matchRecordPage(rows,paging,group),footer=hidden.length?`<div class="match-record-footer" ${preserveAttr('search:group:'+group+':records')}><p class="meta match-record-progress">Showing ${shown.length} of ${rows.length} ${name} matches.</p><button type="button" class="text-action match-record-more" ${keyAttr('search:group:'+group+':more:'+foldToken)} data-match-record-more="${group}" aria-label="${html('Show '+countLabel(next.length,'more '+name+' matching record'))}">Show ${countLabel(next.length,'more record')}</button></div>`:'';
 return `<section class="match-group${related?' related-matches':''}" ${preserveAttr('search:group:'+group)} data-match-group="${group}"><div class="section-heading"><h2>${label}</h2><span class="section-count">${rows.length}</span></div>${related?'<p class="meta match-group-description">These records reference an assignment owned elsewhere.</p>':''}${shown.map(e=>matchResult(vm,e,foldToken,paging)).join('')}${footer}</section>`;
}
function queryResults(vm,matches,foldToken,paging,query,filter){
 if(!matches.length){
   // Only offer the broader view when the same actual query has matching
   // records there. Do not clear the query or invent a result in this filter.
   const outside=filter!=='all'&&filter!=='changed'?matchedSearchRows(vm,query,'all').length:0;
   if(outside)return empty('No matches in '+filterLabel(filter),`${countLabel(outside,'record')} in All work.`, `<button type="button" class="text-action" id="show-all-search-matches" ${keyAttr('search:show-all-matches')}>Show all matches</button>`,'search-empty');
   const address=hasExplicitUriQuery(query);
   return empty(address?'No matching address':'No matches',address?'Try a shorter address or source label.':'Try another title, step, source, person, model or computer.','<button class="text-action" id="clear-search-results">Clear search and filters</button>','search-empty');
 }
 const direct=matches.filter(e=>!e.match.related),related=matches.filter(e=>e.match.related);
 return `<div class="query-results">${matchGroupMarkup(vm,direct,'direct',foldToken,paging)}${matchGroupMarkup(vm,related,'references',foldToken,paging)}</div>`;
}
function changedEmpty(vm){
 const remaining=vm.review?.changedCount()||0;
 if(remaining)return empty('No changes match this search',`${countLabel(remaining,'new or updated record')} ${remaining===1?'is':'are'} outside this search.`, '<button class="text-action" id="clear-changed-query">Show all changes</button>');
 return empty('No new or updated work',`You’ve viewed the recorded changes ${vm.review?.isPersistent()?'on this device':'in this session'}. Owner requests can still be outstanding.`,routeLink('#/home','Back to Inbox','changed:empty:back'));
}
function searchMarkup(vm,query,filter,foldToken=0,paging=null,wide=false){
 const matches=query.trim()?matchedSearchRows(vm,query,filter):null,rows=matches?matches.map(e=>e.p):reviewRows(vm,query,filter),compact=vm.compactChanges&&filter==='changed'&&!vm.changedSearchOpen&&!query.trim(),changedCount=rows.filter(p=>vm.review?.status(p.id)).length,openCount=rows.length-changedCount;
 const distinctScopes=new Set();let matchedContexts=0;for(const e of matches||[]){matchedContexts+=e.matchingScopeKeys?.length??1;for(const key of e.matchingScopeKeys||[e.match.key])distinctScopes.add(key)}
 const scope=vm.review?.isPersistent()?'On this device':'In this session',scopeShort=vm.review?.isPersistent()?'Here only':'This session',openLabel=openCount?`, ${openCount} open`:'',detailCount=distinctScopes.size,count=filter==='changed'?`${changedCount} new or updated${openLabel}`:countLabel(rows.length,'record')+(matches?.length&&(detailCount!==rows.length||matchedContexts!==rows.length)?', '+countLabel(detailCount,'matching detail'):'');
 const compactCount=filter==='changed'?`${countLabel(changedCount,'change')}${openLabel}`:`${filterLabel(filter)} (${rows.length})`;
 return `<section class="search-section${compact?' compact-changed-context':''}" ${preserveAttr('work:search-controls')}>${compact?'':`<div class="search-top"><label class="search-field">${ico('SEARCH')}<span class="visually-hidden">Search work, steps, sources, people, models and computers</span><input id="query" ${keyAttr('query')} type="search" value="${html(query)}" placeholder="Search work" autocomplete="off" autocapitalize="none" spellcheck="false"></label><button class="filter-trigger" aria-haspopup="dialog" aria-label="Filter work: ${html(filterLabel(filter))}" id="status-filter" ${keyAttr('filter')}>${ico('TUNE')}<span>${html(filterLabel(filter))}</span></button></div>`}<p class="search-count" role="status">${compact?`<span class="visually-hidden">${changedCount} new or updated records</span><span class="compact-change-visible" aria-hidden="true">${countLabel(changedCount,'change')}</span>${openLabel}`:`<span class="search-count-full">${html(count)}</span><span class="search-count-small" aria-hidden="true">${html(compactCount)}</span>`}${filter==='changed'?`<span class="review-scope"><span class="scope-full">${scope}<span class="visually-hidden"> only</span></span><span class="scope-small" aria-hidden="true">${scopeShort}</span></span>`:''}</p></section><div id="work-results" ${preserveAttr('work:results')}>${filter==='changed'&&!rows.length?changedEmpty(vm):matches?queryResults(vm,matches,foldToken,paging,query,filter):!rows.length?empty('No work in this filter','Choose another filter to see other saved work.'):('<div class="field-home field-filtered">'+fieldIndex(vm,{...fieldHelpers(wide),context:'filter:'+filter,filtered:true,change:filter==='changed'&&!wide?p=>changeNotice(vm,p,'filtered:'+p.id,{peek:true}):null},rows)+'</div>')}</div>`;
}
function briefMarkup(vm,compact=false){
 const s=vm.snapshot,body=s.workTake;
 const counts=vm.shelves.map(g=>[g.label,s.projects.filter(g.match).length]).filter(([,n])=>n);
 return `<section class="brief-section" ${preserveAttr('overview:brief')}><div class="section-heading"><h2>${compact?'Overview':'Latest briefing'}</h2><span class="section-count">${timeTag(s.observedAt,vm)}</span></div>${body?prose(body,'brief-prose','overview:take'):`<p class="brief-prose">${counts.length?html(counts.map(([label,n])=>n+' '+label.toLowerCase()).join(', '))+'.':'No work has been recorded yet.'}</p>`}${vm.old(s.observedAt,25)?'<p class="attention-text meta">This is a last-known snapshot, not live activity.</p>':''}<footer class="field-build field-meta">Inbox · Field Notes · build ${html(FOLDED_BUILD_ID)}</footer></section>`;
}
function stateGlanceMarkup(vm,wide=false){const key='home:state-glance',counts=vm.shelves.map(s=>({id:s.id,label:s.label,count:vm.snapshot.projects.filter(s.match).length})).filter(s=>s.count);if(!counts.length)return wide?'':quickCapacity(vm,{context:'home:capacity'});const compact=!!vm.capacityGlanceCompact;const sys=vm.snapshot.system,n=vm.snapshot.native,capacity=Boolean(sys||n);return `<details class="cap-state-glance" ${disclosureAttr(key)} data-compact="${compact}"${compact?'':' open'}><summary ${keyAttr(key+':toggle')} aria-label="${wide||!capacity?'Work states':'Work states and capacity'}"><span class="cap-glance-normal-label">${wide||!capacity?'Work states':'Work states and capacity'}</span><span class="cap-glance-large-label">Work states</span>${ico('CHEVRON_RIGHT')}</summary><nav class="cap-state-links" aria-label="${wide||!capacity?'Work states':'Work states and capacity'}">${counts.map(s=>`<a data-state-index-link href="#/projects/${html(s.id)}" ${keyAttr(key+':'+s.id)}><span>${html(s.label)}</span> <b>${s.count}</b></a>`).join('')}${!wide&&capacity?`<a class="dv-capacity-link cap-index-capacity" href="#/computer" ${keyAttr('home:capacity:capacity:open')}><span>Capacity</span><span class="visually-hidden">. ${sys?timeTag(sys.observedAt,vm):''} ${n?timeTag(n.observedAt,vm):''}</span>${ico('CHEVRON_RIGHT')}</a>`:''}</nav></details>`;}
function fieldHelpers(wide){return {wide,fold:lazyMore,lazy:lazyContents}}
function assignedWork(vm){const items=vm.openWork,n=items.reduce((sum,g)=>sum+g.steps.length,0);return n?lazyMore(vm,'field:assigned','Assigned work · '+countLabel(n,'open step'),()=>taskRecordPages(vm,items),{force:items.some(({p,steps})=>taskGroupRequired(vm,p,steps))}):''}
function fieldResources(vm){if(!vm.hasCapacity)return '';return routeLink('#/computer','Machine resources','home:capacity:capacity:open','field-link')}
function homeMarkup(vm,wide=false){const helpers=fieldHelpers(wide);return `<div class="field-home" ${preserveAttr('home:field')}>${fieldRequests(vm,helpers)}${changedStrip(vm)}<div id="work-results" ${preserveAttr('work:results')}>${fieldIndex(vm,helpers)}</div><footer class="field-foot">${assignedWork(vm)}${fieldResources(vm)}${lazyMore(vm,'home:brief','Latest briefing',()=>briefMarkup(vm,true),{cls:'group-more brief-more'})}</footer></div>`}
function overviewMarkup(vm){return `<div class="inspector-overview field-overview" ${preserveAttr('overview:root')}><p class="field-overline">Inbox</p><h2>Work notes</h2><p class="field-quiet">Choose a project or thread to read its evidence, steps and sources.</p>${briefMarkup(vm)}${quickCapacity(vm,{context:'overview:capacity'})}</div>`}
function errorPanel(title,body,button=true){return `<div class="initial-state" ${preserveAttr('no-data')}><h1>${html(title)}</h1><p>${html(body)}</p>${button?'<button class="text-action retry" id="retry-snapshot">Try again</button>':''}</div>`}

export function mountDashboard(app){
 const $=s=>document.querySelector(s),workspace=$('.workspace'),toolbar=$('.toolbar'),main=$('#content'),list=$('#list-pane'),inspector=$('#inspector-pane'),inspectorShell=$('#inspector-shell'),inspectorNav=$('#inspector-nav'),dock=$('#dock'),searchAction=$('#search-action'),fresh=$('#fresh');
 const listBody=$('#list-body'),inspectorBody=$('#inspector-body'),bottomDock=$('#inbox-bottom-dock'),bottomShell=$('#inbox-dock-shell');
 const dockItems=[['home','Inbox','#/home','HOME','HOME_FILLED'],['find','Search','#/projects/all','SEARCH','SEARCH'],['changes','Changes','#/projects/changed','VIEW_AGENDA','VIEW_AGENDA_FILLED']];
 bottomShell.innerHTML='<span class="inbox-dock-mark" aria-hidden="true"></span>'+dockItems.map(([id,label,href,line,full])=>`<a href="${href}" data-dock-destination="${id}" ${keyAttr('dock:'+id)} aria-label="${label}"><span class="inbox-dock-glyph" aria-hidden="true"><span class="dock-line">${ico(line)}</span><span class="dock-full">${ico(full)}</span><span class="dock-top">${ico('ARROW_BACK')}</span></span><span class="dock-word">${label}</span></a>`).join('');
 const dockLinks=[...bottomShell.querySelectorAll('a')],dockMark=bottomShell.firstElementChild;
 let dockMeasureFrame=0,dockLabelTimer=0,dockActiveLast=null,dockAwayLast=false,dockTouch=null,dockSuppress=null;
 function measureDock(){cancelAnimationFrame(dockMeasureFrame);dockMeasureFrame=requestAnimationFrame(()=>{if(bottomDock.hidden||closed)return;const active=dockLinks.find(a=>a.hasAttribute('aria-current'));if(!active)return;const b=active.getBoundingClientRect(),shell=bottomShell.getBoundingClientRect();dockMark.style.transform=`translateX(${b.left-shell.left}px)`;dockMark.style.width=`${b.width}px`;dockMark.style.height=`${b.height}px`;dockMark.style.top=`${b.top-shell.top}px`;dockMark.dataset.ready='true'})}
 const dockObserver=typeof ResizeObserver==='function'?new ResizeObserver(measureDock):null;dockObserver?.observe(bottomShell);
 function dockCategory(){const lr=listRoute();return lr.kind==='home'?'home':lr.filter==='changed'?'changes':'find'}
 // The exact Strata name window is 1500ms. Current-page Top uses the
 // same glyph/click semantics, but its label also yields to the user's idle request.
 function nameDock(){clearTimeout(dockLabelTimer);if(bottomDock.hidden)return;bottomShell.dataset.named='';measureDock();dockLabelTimer=setTimeout(()=>{bottomShell.removeAttribute('data-named');measureDock()},1500)}
 function dockScrollState(){if(bottomDock.hidden||!snapshot)return;const r=getRoute(),pane=detailRoute(r)?inspector:list,current=dockCategory(),away=!detailRoute(r)&&pane.scrollTop>120;const changed=current!==dockActiveLast||away!==dockAwayLast;dockActiveLast=current;dockAwayLast=away;for(const a of dockLinks){const [id,label]=dockItems.find(item=>item[0]===a.dataset.dockDestination),top=away&&id===current;const word=a.querySelector('.dock-word');if(word.textContent!==(top?'Top':label))word.textContent=top?'Top':label;a.toggleAttribute('data-dock-top',top);a.setAttribute('aria-label',top?'Back to top of '+label:label)}if(changed)nameDock()}
 function activateDock(a){if(!snapshot||closed||bottomDock.hidden)return;nameDock();const r=getRoute(),href=a.getAttribute('href'),pane=detailRoute(r)?inspector:list;if(!detailRoute(r)&&a.dataset.dockDestination===dockCategory()&&(location.hash||'#/home')===href){if(pane.scrollTop>1)pane.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});else if(a.dataset.dockDestination==='find')focusSearch();return}navigate(href)}
 // A native touch may not synthesize click after the host's gesture handling.
 // Recognize a completed, same-target tap inside this dock only; never redirect
 // a drag or intercept the browser/host outside this isolated hit region.
 function dockPointer(e){const a=e.target.closest?.('a[data-dock-destination]');if(e.type==='pointerdown'){dockSuppress=null;dockTouch=e.isTrusted&&e.pointerType==='touch'&&e.isPrimary&&a?{id:e.pointerId,x:e.clientX,y:e.clientY,a,box:a.getBoundingClientRect(),at:performance.now(),cancel:false}:null;return}const t=dockTouch;if(!t||t.id!==e.pointerId)return;if(e.type==='pointercancel'||Math.hypot(e.clientX-t.x,e.clientY-t.y)>10)t.cancel=true;if(e.type==='pointerup'){dockTouch=null;const b=t.box,inside=e.clientX>=b.left-1&&e.clientX<=b.right+1&&e.clientY>=b.top-1&&e.clientY<=b.bottom+1,ok=!t.cancel&&inside&&t.a.isConnected&&performance.now()-t.at<=450;dockSuppress={a:t.a,at:performance.now()};if(ok){e.preventDefault();activateDock(t.a)}}}
 function dockClick(e){const a=e.target.closest?.('a[data-dock-destination]');if(!a)return;e.preventDefault();e.stopPropagation();if(e.detail!==0&&dockSuppress?.a===a&&performance.now()-dockSuppress.at<700){dockSuppress=null;return}dockSuppress=null;activateDock(a)}
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])bottomShell.addEventListener(type,dockPointer,{passive:type!=='pointerup'});bottomShell.addEventListener('click',dockClick);
 /** A persistent, independent navigation row reserves actual frame space. It never overlaps scrolling content or the host composer; on a very short visual viewport the existing in-flow links remain available. */
 function renderBottomDock(){
  const css=getComputedStyle(workspace),num=v=>parseFloat(v)||0,base=Math.max(16,num(getComputedStyle(document.body).fontSize),num(getComputedStyle(document.documentElement).fontSize));
  const h=Math.min(workspace.getBoundingClientRect().height,window.visualViewport?.height||Infinity)-num(css.paddingTop)-num(css.paddingBottom);
  const show=!!snapshot&&layout==='narrow'&&h>=Math.max(216,base*4.8+68);
  bottomDock.hidden=!show;workspace.toggleAttribute('data-bottom-dock',show);
  if(!show){dockMark.removeAttribute('data-ready');clearTimeout(dockLabelTimer);bottomShell.removeAttribute('data-named');dockActiveLast=null;return}
  const current=dockCategory();bottomShell.dataset.active=current;for(const a of dockLinks){if(a.dataset.dockDestination===current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current')}dockScrollState();measureDock();
 }
 // Header travels with the active document on phones. These are the same live controls, not clones.
 function placeChrome(detail=false){const parent=layout==='wide'?workspace:detail?inspector:list,before=layout==='wide'?main:detail?inspectorBody:listBody;if(toolbar.parentNode!==parent){parent.insertBefore(toolbar,before);parent.insertBefore(fresh,before)}}
 // The same real Back link moves between in-flow and reserved destinations;
 // there is no second simulated host bar. The budget uses actual CSS pixels.
 function placeBackTrack(r){
  const rail=$('#route-rail'),link=dock.querySelector('[data-back]'),active=document.activeElement,restoreFocus=active&&dock.contains(active);
  const css=getComputedStyle(workspace),num=v=>parseFloat(v)||0,paneH=workspace.getBoundingClientRect().height,base=Math.max(16,num(getComputedStyle(document.body).fontSize),num(getComputedStyle(document.documentElement).fontSize));
  const navHeight=bottomDock.hidden?0:bottomDock.getBoundingClientRect().height;
  const h=Math.min(paneH,window.visualViewport?.height||paneH)-num(css.paddingTop)-num(css.paddingBottom)-navHeight;
  const hit=Math.max(48,num(css.getPropertyValue('--ff-hit'))),rh=Math.max(hit,link?.getBoundingClientRect().height||0)+4;
  const reserve=!!(snapshot&&layout==='narrow'&&link&&(detailRoute(r)||r.kind==='projects'&&bottomDock.hidden)&&h>=Math.max(216,base*4.8)&&rh<=h/3&&h-rh>=base*1.6*2+hit);
  if(reserve){rail.hidden=false;if(dock.parentNode!==rail)rail.append(dock);if(searchAction.parentNode!==rail)rail.append(searchAction)}
  else{if(dock.parentNode!==toolbar)toolbar.prepend(dock);if(searchAction.parentNode!==toolbar)toolbar.append(searchAction);rail.hidden=true}
  workspace.toggleAttribute('data-back-track',reserve);if(restoreFocus&&active.isConnected&&document.activeElement!==active)active.focus({preventScroll:true});
 }
 const motion=mountMotion(document);const reader=mountReader(document);
 let snapshot=null,vm=null,revision=-1,temporal='',loading=null,closed=false,epoch=0,hostBlocked=false,sourceAttempt=0,lastReadStart=null,ready=false,manualRead=null,manualBannerTimer=0,evidenceClock=null,connectionWarning='',clearedPanel=null,unavailablePanel=null;
 let inlineJump=null,inlineRestore=null,inlineOpenIntent=null,changedSearchOpen=false,lastContentFocus=null,manualRefreshAnchor=null,lastHash='',lastVisit=null,listHash='#/home',query='',filter='all',layout='narrow',lastList='',lastInspector='',lastInspectorNav='',lastHeader='',lastSearchAction='';
 const visitNamespace=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);let visitSerial=0;
 const views=new Map(),mobileOpen=new Map(),reviewVisits=new Map(),reviewHolds=new Set(),reviewIntents=new Map(),lazyFactories=new Map(),materialized=new Map(),explicitDetailClose=new WeakSet();let frame=0,reviewFrame=0,sourceReturn=null,sourceReturnKey=null,sourceAddress=null,sourceHash=null,sourcePane=null,sourceCopyToken=0,sourceCopyFocusMoved=false,pendingSourceIntent=null,sourcePreviousFocus=null,filterPreviousFocus=null,filterRestore=false,sourceDialog=$('#source-sheet'),filterDialog=$('#filter-sheet');
 let phoneMenuOwner=null,phoneMenuVisit=null,phoneMenuCopySerial=0;
 const phoneDialog=$('#phone-context-sheet'),phoneActions=$('#phone-context-actions');
 const phoneRows='details > summary:not([hidden]),.field-opener,.field-tree-action,.field-headline,.field-link,.dv-rail-row,.dv-related,.dv-nav,.dv-more,.change-destination,.task-item,.match-primary';
 const phoneBranches='.field-branch,.field-shelf-body,.dv-step-tree,.dv-reveal,.change-review-body';
 const depthFor=node=>{const explicit=node.closest('[data-tree-depth]');if(explicit)return Number(explicit.dataset.treeDepth)||0;let d=0;for(let p=node.closest('details');p;p=p.parentElement?.closest('details')){if(!p.matches('.field-disclosure'))d++}return Math.min(d,5)};
 const grouping=row=>row.closest('.field-group,.field-handoff-family,.field-handoff,.dv-chapter,[data-tree-root]')||row.closest('section')||row;
 function closePhoneMenu(restore=false){const owner=phoneMenuOwner;phoneMenuOwner=null;phoneMenuVisit=null;phoneMenuCopySerial++;if(phoneDialog.open)phoneDialog.close();phoneActions.replaceChildren();$('#phone-context-heading').textContent='';if(restore&&owner?.isConnected&&actuallyVisible(owner)&&document.hasFocus())owner.focus({preventScroll:true})}
 function validatePhoneMenu(){if(phoneMenuOwner&&(!snapshot||!phoneMenuOwner.isConnected||!actuallyVisible(phoneMenuOwner)||phoneMenuVisit!==currentVisit()))closePhoneMenu(false)}
 function openPhoneMenu({row,label,folder,expanded,invoke,soundLabel,toggleSound}){
  if(!snapshot||closed||phoneDialog.open||sourceDialog.open||filterDialog.open||!actuallyVisible(row))return false;
  phoneMenuOwner=row;phoneMenuVisit=currentVisit();$('#phone-context-heading').textContent=label;
  const button=(name,action,checked=false)=>{const b=document.createElement('button');b.type='button';b.className='phone-context-action';b.textContent=name;if(checked)b.setAttribute('aria-pressed',String(name.endsWith('on')));b.onclick=action;phoneActions.append(b);return b};
  button(folder?(expanded?'Collapse':'Expand'):'Open',()=>{if(!snapshot||phoneMenuOwner!==row||phoneMenuVisit!==currentVisit()||!actuallyVisible(row))return;closePhoneMenu(true);invoke()});
  // Copy only a real exact source anchor. Hash routes are not invented as
  // external ChatGPT links. Scope-specific step/worker/decision sources live
  // next to that actual record in its expanded disclosure.
  const exactScope=row.matches('.field-opener')?row.closest('.field-record')?.querySelector(':scope > .field-disclosure .field-source-row'):row.closest('.dv-step,.dv-worker')?.querySelector(':scope > .dv-sources a.source-link,:scope > a.source-link');
  const source=row.matches('a.source-link')?row:exactScope&&actuallyVisible(exactScope)?exactScope:null;
  if(source){button('Copy recorded address',async e=>{const actionButton=e.currentTarget;if(phoneMenuOwner!==row||!snapshot||!actuallyVisible(source))return;const href=source.getAttribute('href'),token=++phoneMenuCopySerial,start=epoch;try{if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');await navigator.clipboard.writeText(href);if(phoneMenuCopySerial===token&&epoch===start&&phoneMenuOwner===row){actionButton.textContent='Copied';setTimeout(()=>{if(phoneMenuCopySerial===token&&phoneMenuOwner===row)closePhoneMenu(true)},500)}}catch{if(phoneMenuCopySerial===token&&epoch===start&&phoneMenuOwner===row){closePhoneMenu(true);showSource(href,sourceCaption(source),source)}}})}
  button(soundLabel,e=>toggleSound(e.currentTarget),true);
  phoneDialog.showModal();phoneActions.querySelector('button')?.focus();return true;
 }
 $('#phone-context-close').onclick=()=>closePhoneMenu(true);phoneDialog.addEventListener('cancel',e=>{e.preventDefault();closePhoneMenu(true)});phoneDialog.addEventListener('close',()=>{if(phoneMenuOwner&&!phoneDialog.open)closePhoneMenu(true)});phoneDialog.addEventListener('keydown',containDialogTab);
 const phoneMenu={open:openPhoneMenu,close:closePhoneMenu,isOpen:()=>phoneDialog.open};
 const phoneFocus=[mountPhoneFocus({scrollport:list,work:listBody,rowsSelector:phoneRows,branchSelector:phoneBranches,isActive:()=>!!snapshot&&!closed&&layout==='narrow'&&!list.hidden,groupFor:grouping,depthFor,menu:phoneMenu,decodeSounds:decodeFocusSounds}),mountPhoneFocus({scrollport:inspector,work:inspectorBody,rowsSelector:phoneRows,branchSelector:phoneBranches,isActive:()=>!!snapshot&&!closed&&layout==='narrow'&&!inspectorShell.hidden&&!inspector.hidden,groupFor:grouping,depthFor,menu:phoneMenu,decodeSounds:decodeFocusSounds})];
 function refreshPhoneFocus(){validatePhoneMenu();for(const engine of phoneFocus)engine.refresh()}
 function clearPhoneFocus(){for(const engine of phoneFocus)engine.clear();closePhoneMenu(false)}
 const review=createReviewState(()=>{if(closed||!snapshot)return;if(review.needsAuthorizedBaseline()){reviewVisits.clear();reviewIntents.clear()}applyReviewIntents();cancelAnimationFrame(reviewFrame);reviewFrame=requestAnimationFrame(()=>{if(snapshot&&!closed){paint({refresh:true});if(manualRefreshAnchor?.targetRevision===revision)manualRefreshAnchor=null}})});
 const getRoute=()=>routeOf(location.hash),listRoute=()=>routeOf(listHash);
 // A genuine changed query is a new disclosure context. Only result-specific
 // fold keys change; exact target/source keys and other work/inspector folds
 // remain stable. History retains its actual prior query fold token.
 let searchFoldSerial=0,searchFoldToken=0;
 const searchReveals=new Map(),searchRecordReveals=new Map(),searchFoldStates=new Map();
 function boundedContext(map,token,create=false){let records=map.get(token);if(!records&&create){records=new Map();map.set(token,records);while(map.size>24)map.delete(map.keys().next().value)}return records;}
 function rememberSearchFolds(token){for(const details of list.querySelectorAll('details.match-alternatives[data-disclosure-key],details.match-source-choices[data-disclosure-key]')){const key=details.dataset.disclosureKey;if(!key.endsWith(':'+token))continue;const open=motion.toggleState?motion.toggleState(details):details.open;const prior=boundedContext(searchFoldStates,token);if(open||prior?.has(key))boundedContext(searchFoldStates,token,true).set(key,open)}}
 function setQuery(value,restoredToken=null){const next=String(value??''),changed=next!==query;if(changed||restoredToken!==null&&restoredToken!==searchFoldToken)rememberSearchFolds(searchFoldToken);if(changed){query=next;searchFoldToken=restoredToken??++searchFoldSerial}else if(restoredToken!==null)searchFoldToken=restoredToken;return changed;}
 function revealContext(create=false){return boundedContext(searchReveals,searchFoldToken,create)}
 function rowRevealContext(create=false){const context=boundedContext(searchRecordReveals,searchFoldToken,create);if(!context)return null;let ids=context.get('rows');if(!ids&&create){ids=new Set();context.set('rows',ids)}return ids}
 function searchPaging(extra=[]){rememberSearchFolds(searchFoldToken);const required=new Set([document.activeElement?.dataset.uiKey,history.state?.selectedSearchKey,sourceDialog.open?sourceReturnKey:null,pendingSourceIntent?.attempt===sourceAttempt?pendingSourceIntent.link?.dataset.uiKey:null,...extra].filter(Boolean));return {revealed:revealContext(),records:rowRevealContext(),folds:boundedContext(searchFoldStates,searchFoldToken),required,requiredRecords:vm?.requiredRecords};}
 const renderSearch=(extra=[])=>searchMarkup(vm,query,filter,searchFoldToken,searchPaging(extra),layout==='wide');
 function revealMoreMatches(button){
  if(!snapshot||closed||listRoute().kind!=='projects'||!query.trim())return;
  const result=matchedSearchRows(vm,query,filter).find(e=>e.p.id===button.dataset.matchMore);if(!result)return;const page=matchPage(result,searchPaging());if(!page.nextKeys.length)return;
  const records=revealContext(true),keys=records.get(result.p.id)||new Set();for(const key of [...page.visibleKeys,...page.nextKeys])keys.add(key);records.set(result.p.id,keys);
  const nextKey=`search:${result.p.id}:scope:${page.nextKeys[0]}`,scroll=list.scrollTop,row=button.closest('.match-result');
  // An explicit page only changes this actual record's matching scopes. Do
  // not reconcile all other search rows or force unrelated lazy shelf bodies.
  const template=document.createElement('template');template.innerHTML=matchResult(vm,result,searchFoldToken,searchPaging([nextKey]));const wanted=template.content.firstElementChild;
  if(!row||!list.contains(row)||row.dataset.searchId!==result.p.id||wanted?.dataset.searchId!==result.p.id)return;
  motion.beforeRender({preserve:true});patchHTML(row,wanted.innerHTML);lastList='';reader.refresh();syncSelection(getRoute());materializeOpenRows();pruneLazyFactories();validateSourceSheet();motion.afterRender();list.scrollTop=scroll;
  focusSearchTarget(nextKey);
 }
 function focusSearchTarget(nextKey){
  const target=findKey(list,nextKey);if(target){revealAncestors(target,list,false);target.focus({preventScroll:true});
   // The host may report a keyboard that shortens the pane. Scroll the pane
   // itself, not the iframe/document, and clear the sticky search chrome.
   const box=target.getBoundingClientRect(),pane=list.getBoundingClientRect(),chrome=list.querySelector('.search-section'),sticky=chrome&&getComputedStyle(chrome).position==='sticky',top=Math.max(pane.top,sticky?chrome.getBoundingClientRect().bottom:pane.top)+4,bottom=pane.bottom-4;
   if(bottom>top){if(box.height>bottom-top||box.top<top)list.scrollTop+=box.top-top;else if(box.bottom>bottom)list.scrollTop+=box.bottom-bottom}
  }scheduleMeasure();
 }
 function revealMoreRecords(button){
  if(!snapshot||closed||listRoute().kind!=='projects'||!query.trim())return;
  const group=button.dataset.matchRecordMore;if(!['direct','references'].includes(group))return;
  const rows=matchedSearchRows(vm,query,filter).filter(e=>Boolean(e.match.related)===(group==='references')),page=matchRecordPage(rows,searchPaging(),group);if(!page.next.length)return;
  const revealed=rowRevealContext(true);for(const e of [...page.shown,...page.next])revealed.add(e.p.id);
  const next=page.next[0],nextKey=matchScopeKey(next.p,next.match),scroll=list.scrollTop,section=button.closest('.match-group');
  if(!section||!list.contains(section)||section.dataset.matchGroup!==group)return;
  const template=document.createElement('template');template.innerHTML=matchGroupMarkup(vm,rows,group,searchFoldToken,searchPaging([nextKey]));const wanted=template.content.firstElementChild;if(wanted?.dataset.matchGroup!==group)return;
  // Reveal this group only. Other result groups and already mounted records
  // keep their exact DOM/folds, source keys and reader source text.
  motion.beforeRender({preserve:true});patchHTML(section,wanted.innerHTML);lastList='';reader.refresh();syncSelection(getRoute());materializeOpenRows();pruneLazyFactories();validateSourceSheet();motion.afterRender();list.scrollTop=scroll;focusSearchTarget(nextKey);
 }


 function effectiveLargeTextLayout(){if(layout!=='narrow')return false;const css=getComputedStyle(workspace);return workspace.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)<=17*parseFloat(css.fontSize)}
 function mobileFocusForLayout(){if(!effectiveLargeTextLayout())return false;/* Never replace an open inline visit or its returning history state with a route link mid-read. The next record uses focus after the open row settles. */if(history.state?.inlineStep&&!detailRoute(getRoute()))return false;return list.hidden||![...list.querySelectorAll('details.work-entry[open]')].some(structurallyVisible)}
 const inlineMode=()=>layout==='narrow'&&!mobileFocusForLayout();
 let lastGlanceCompact=null,lastGlanceFocus=null,lastGlanceLink=null,capFocusTransfer=null;
 function capacityGlanceCompact(){const css=getComputedStyle(workspace),width=workspace.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight),states=vm?.shelves.filter(s=>vm.snapshot.projects.some(s.match)).length||0;return layout==='narrow'&&(width<=17*parseFloat(css.fontSize)||states>4)}
 function syncCapacityGlance(priorKey=null){const d=list.querySelector('.cap-state-glance');capFocusTransfer=null;if(!d){lastGlanceCompact=null;lastGlanceFocus=null;return}const active=document.activeElement,summary=d.querySelector(':scope>summary'),compact=vm.capacityGlanceCompact,changed=lastGlanceCompact!==null&&compact!==lastGlanceCompact;if(changed){if(compact){const key=d.contains(active)&&active.matches('a')?active.dataset.uiKey:priorKey?.startsWith('home:state-glance:')||priorKey==='home:capacity:capacity:open'?priorKey:null;if(key&&key!==summary.dataset.uiKey){lastGlanceLink=key;summary.focus({preventScroll:true});capFocusTransfer=summary;}d.open=false;}else{const returnFocus=active===summary||document.hasFocus()&&(active===document.body||active===list)&&lastGlanceFocus===summary.dataset.uiKey;d.open=true;if(returnFocus){const target=lastGlanceLink&&findKey(d,lastGlanceLink)||d.querySelector('a');target?.focus({preventScroll:true});capFocusTransfer=target;}}}else if(!compact)d.open=true;lastGlanceCompact=compact;}
 function rememberGlanceFocus(e){const element=e.target?.closest?.('.cap-state-glance [data-ui-key]');if(element)lastGlanceFocus=element.dataset.uiKey||null;else if(![document.body,list,inspector].includes(e.target))lastGlanceFocus=null;}
 function cancelGlanceFocus(e){if(!e.target?.closest?.('.cap-state-glance'))lastGlanceFocus=null;}
 document.addEventListener('focusin',rememberGlanceFocus);document.addEventListener('pointerdown',cancelGlanceFocus,{passive:true});
 const findKey=(root,key)=>[...root.querySelectorAll('[data-ui-key]')].find(e=>e.dataset.uiKey===key);
 const findPreserved=(root,key)=>[...root.querySelectorAll('[data-preserve-key]')].find(e=>e.dataset.preserveKey===key);
 function captureManualAnchor(){const pane=detailRoute(getRoute())&&!inspectorShell.hidden?inspector:list,prior=lastContentFocus;if(!prior||prior.pane!==pane||prior.route!==(location.hash||'#/home'))return null;const el=findKey(pane,prior.key),r=el?.getBoundingClientRect(),pr=pane.getBoundingClientRect();if(!actuallyVisible(el)||r.bottom<=pr.top||r.top>=pr.bottom)return null;return {pane,key:prior.key,offset:r.top-pr.top,route:prior.route,startRevision:revision,targetRevision:null}}
 function restoreManualAnchor(){const saved=manualRefreshAnchor;if(!saved||saved.route!==(location.hash||'#/home')||saved.pane.hidden)return;const el=findKey(saved.pane,saved.key);if(!actuallyVisible(el))return;const r=el.getBoundingClientRect(),pr=saved.pane.getBoundingClientRect();saved.pane.scrollTop+=r.top-pr.top-saved.offset}
 function rememberContentFocus(e){const target=e.target,pane=inspector.contains(target)?inspector:list.contains(target)?list:null;if(pane&&target.dataset.uiKey)lastContentFocus={pane,key:target.dataset.uiKey,route:location.hash||'#/home'}}
 function cancelManualAnchor(){manualRefreshAnchor=null}document.addEventListener('focusin',rememberContentFocus);for(const pane of [list,inspector]){pane.addEventListener('pointerdown',cancelManualAnchor,{passive:true});pane.addEventListener('wheel',cancelManualAnchor,{passive:true})}

 function structurallyVisible(node){
  if(!node?.isConnected)return false;for(let el=node;el;el=el.parentElement){if(el.hidden||el.inert)return false;if(el.tagName==='DETAILS'&&el!==node&&(!el.open||el.hasAttribute('data-motion-closing'))){const summary=el.querySelector(':scope > summary');if(!summary?.contains(node))return false}}return true;
 }
 function actuallyVisible(node){return structurallyVisible(node)&&node.getClientRects().length>0}
 function containDialogTab(event){const dialog=event.currentTarget;if(event.key!=='Tab'||event.defaultPrevented||!dialog.open)return;const stops=[...dialog.querySelectorAll('button,input,select,textarea,a[href],summary,[tabindex]')].filter(el=>el.tabIndex>=0&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&actuallyVisible(el));if(!stops.length){event.preventDefault();dialog.focus({preventScroll:true});return}const first=stops[0],last=stops.at(-1),active=document.activeElement;if(!stops.includes(active)||(!event.shiftKey&&active===last)||(event.shiftKey&&active===first)){event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true})}}
 sourceDialog.addEventListener('keydown',containDialogTab);filterDialog.addEventListener('keydown',containDialogTab);
 function samePendingSource(pending,link){
  return !!(pending&&snapshot&&!closed&&pending.attempt===sourceAttempt&&pending.started===epoch&&pending.origin===(location.hash||'#/home')&&pending.visit===history.state?.inboxVisit&&actuallyVisible(link)&&pending.pane.contains(link)&&link.getAttribute('href')===pending.url&&(pending.key?link.dataset.uiKey===pending.key:link===pending.link));
 }
 function clearPendingSource(pending=pendingSourceIntent){if(pending&&pendingSourceIntent===pending){pending.link.removeAttribute('aria-busy');pendingSourceIntent=null}}
 function currentPendingSource(pending){
  if(samePendingSource(pending,pending?.link))return pending.link;
  const replacement=pending?.key&&findKey(pending.pane,pending.key);return samePendingSource(pending,replacement)?replacement:null;
 }
 function syncPendingSource(){
  const pending=pendingSourceIntent;if(!pending)return;
  const current=currentPendingSource(pending);if(!current){clearPendingSource(pending);sourceAttempt++;return}
  if(current!==pending.link){pending.link.removeAttribute('aria-busy');pending.link=current}
  if(current.getAttribute('aria-busy')!=='true')current.setAttribute('aria-busy','true');
 }
 function cancelPendingSourceIntent(event){const pending=pendingSourceIntent;if(!pending)return;if(pending.attempt!==sourceAttempt){clearPendingSource(pending);return}const pointer=event.type==='pointerdown',target=event.target?.closest?.('a.source-link');if(pointer&&samePendingSource(pending,target))return;const trustedWheel=event.isTrusted&&event.type==='wheel'&&(event.deltaX!==0||event.deltaY!==0),scrollKey=event.isTrusted&&event.type==='keydown'&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.target?.closest?.('input,textarea,select,[contenteditable=true]')&&['PageDown','PageUp','Home','End','ArrowDown','ArrowUp',' '].includes(event.key);if(pointer||trustedWheel||scrollKey||event.key==='Tab'||event.key==='Escape'){clearPendingSource(pending);sourceAttempt++}}
 document.addEventListener('pointerdown',cancelPendingSourceIntent,true);document.addEventListener('keydown',cancelPendingSourceIntent,true);document.addEventListener('wheel',cancelPendingSourceIntent,{capture:true,passive:true});
 // Only an actual, stationary primary click beginning AND ending outside a
 // native modal may dismiss it. An in-panel scroll, a crossing gesture, an
 // outside drag, or an unsupported pointer environment leaves it alone.
 const backdropEvents=typeof PointerEvent==='function'&&typeof AbortController==='function'?new AbortController():null;
 if(backdropEvents)for(const dialog of [sourceDialog,filterDialog]){
  let press=null,ready=null;const opts={signal:backdropEvents.signal};
  const outside=e=>{const r=dialog.getBoundingClientRect();return e.target===dialog&&(e.clientX<r.left||e.clientX>=r.right||e.clientY<r.top||e.clientY>=r.bottom)};
  const distance=(e,start)=>Math.hypot(e.clientX-start.x,e.clientY-start.y);
  dialog.addEventListener('pointerdown',e=>{press=null;ready=null;if(dialog.open&&e.isTrusted&&e.isPrimary&&e.button===0&&outside(e))press={id:e.pointerId,x:e.clientX,y:e.clientY}},opts);
  dialog.addEventListener('pointermove',e=>{if(press&&e.pointerId===press.id&&(!outside(e)||distance(e,press)>8))press=null},opts);
  dialog.addEventListener('pointerup',e=>{const started=press;press=null;if(started&&dialog.open&&e.isTrusted&&e.isPrimary&&e.pointerId===started.id&&outside(e)&&distance(e,started)<=8)ready={x:e.clientX,y:e.clientY,until:performance.now()+500}},opts);
  dialog.addEventListener('pointercancel',()=>{press=null;ready=null},opts);
  dialog.addEventListener('close',()=>{press=null;ready=null},opts);
  dialog.addEventListener('click',e=>{const tap=ready;ready=null;if(!tap||!dialog.open||!e.isTrusted||performance.now()>tap.until||!outside(e)||distance(e,tap)>8)return;e.preventDefault();e.stopPropagation();dialog.close()},opts);
 }
 const projectInView=id=>{const r=getRoute();if(r.kind==='project'&&r.id===id&&!inspectorShell.hidden)return true;const d=[...list.querySelectorAll('details.work-entry[data-project-id]')].find(x=>x.dataset.projectId===id);return layout==='narrow'&&d&&structurallyVisible(d)&&(motion.toggleState?motion.toggleState(d):d.open)&&!list.hidden};
 function wholeRecord(id){const r=getRoute();return !!(snapshot&&!closed&&!hostBlocked&&r.kind==='project'&&r.id===id&&!r.step&&!r.agentRequested&&!inspectorShell.hidden)}
 function beginReview(id,{keepVisit=false}={}){if(!wholeRecord(id)||!vm.byId.has(id))return;reviewIntents.set(id,{revision,keepVisit});if(listRoute().kind==='projects'&&listRoute().filter==='changed')reviewHolds.add(id);else reviewHolds.delete(id);applyReviewIntents()}
 function applyReviewIntents(){let removedVisit=false;for(const [id,intent] of [...reviewIntents]){if(intent.revision!==revision||!vm?.byId.has(id)||!wholeRecord(id)){reviewIntents.delete(id);continue}if(!review.has(id,revision))continue;reviewIntents.delete(id);const status=review.status(id);if(status)reviewVisits.set(id,status);else if(!intent.keepVisit&&reviewVisits.delete(id))removedVisit=true;review.mark(id)}/* A normal revisit clears its prior in-memory notice even when the authoritative read fingerprint was already identical, so review.mark need not emit a change. */if(removedVisit){cancelAnimationFrame(reviewFrame);reviewFrame=requestAnimationFrame(()=>{if(snapshot&&!closed){paint({refresh:true});if(manualRefreshAnchor?.targetRevision===revision)manualRefreshAnchor=null}})}}
 /* A closed project/task row initially has only a summary and an empty native
    details body. The current snapshot builds its body synchronously before
    the first opening animation measures it. Keep previously visited bodies
    for exact nested disclosure/focus/reader continuity, and no global cache
    of private content beyond the mounted owner snapshot. */
 function lazyBody(key,projectId,factory,force=false){lazyFactories.set(key,{projectId,factory});if(force)materialized.set(key,projectId);return materialized.has(key)?factory():''}
 function materializeRow(details){
  const body=details?.querySelector(':scope > [data-lazy-body]');if(!body)return;const key=body.dataset.lazyBody,entry=lazyFactories.get(key);if(!entry||body.hasChildNodes())return;
  materialized.set(key,entry.projectId);patchHTML(body,entry.factory());
 }
 // Only reclaim a genuinely user-closed body inside project detail. A
 // leaf is safe; a group is safe only when every descendant disclosure is
 // a closed ordinary step/worker row, with no motion/nested group/default
 // or hidden-open state to preserve. Selected/inline/source/focus/history
 // intents keep their bodies. No timers and no generic list/capacity changes.
 function evictableDetailBody(details){
  const project=details?.closest('.project-detail'),body=details?.querySelector(':scope > [data-lazy-body]');
  if(!project||!body?.hasChildNodes()||body.contains(document.activeElement))return null;
  const descendants=[...body.querySelectorAll('details[data-disclosure-key]')];
  if(descendants.some(d=>!d.matches('.dv-step,.dv-worker')||d.open||motion.toggleState(d)||d.hasAttribute('data-motion')))return null;
  if(sourceDialog.open&&(body.contains(sourceReturn)||sourcePane&&sourceReturnKey&&findKey(body,sourceReturnKey))||pendingSourceIntent&&body.contains(pendingSourceIntent.link))return null;
  const r=getRoute(),record=project.dataset.projectId,inline=inlineJump||history.state?.inlineStep,affected=[details,...descendants];
  if(r.kind==='project'&&r.id===record&&affected.some(d=>r.step&&d.dataset.stepId===r.step||r.agentRequested&&d.dataset.workerToken===r.agentToken))return null;
  if(inline?.record===record&&affected.some(d=>inline.step===d.dataset.stepId))return null;
  const keys=new Set(affected.map(d=>d.dataset.disclosureKey));
  for(const view of views.values())for(const saved of [view.list,view.inspector])if(saved?.disclosures?.some(([id,open])=>keys.has(id)&&open))return null;
  return body;
 }
 function reclaimExplicitDetailBody(details){
  if(!explicitDetailClose.has(details))return;explicitDetailClose.delete(details);
  if(!details.isConnected||details.open||motion.toggleState(details)||details.hasAttribute('data-motion'))return;
  const body=evictableDetailBody(details);if(!body)return;
  for(const child of [body,...body.querySelectorAll('[data-lazy-body]')])materialized.delete(child.dataset.lazyBody);
  body.replaceChildren();pruneLazyFactories();
 }
 function materializeOpenRows(){for(const d of main.querySelectorAll('details[data-disclosure-key][open]'))if(!(layout==='wide'&&d.hasAttribute('data-inspector-desktop'))&&structurallyVisible(d)&&!d.hasAttribute('data-motion-closing'))materializeRow(d)}
 function pruneLazyFactories(){const keys=new Set([...main.querySelectorAll('[data-lazy-body]')].map(e=>e.dataset.lazyBody));for(const key of lazyFactories.keys())if(!keys.has(key))lazyFactories.delete(key)}
 function attachReview(model){model.review=review;model.reviewVisit=id=>reviewVisits.get(id);model.reviewIsOpen=id=>wholeRecord(id)&&!reviewIntents.has(id);model.reviewRetained=id=>reviewHolds.has(id)&&(projectInView(id)||!detailRoute(getRoute())&&listRoute().filter==='changed'&&history.state?.inlineStep?.record===id);model.inlineStepReturn=(id,step)=>inlineMode()&&inlineJump?.record===id&&inlineJump?.step===step;model.inlineStepReturnLabel=(id,step)=>model.inlineStepReturn(id,step)?inlineReturnLabel(model,inlineJump):null;model.lazyContents=lazyBody;model.lazyHas=key=>materialized.has(key);return model}
 function reportBanner(message,kind='notice'){clearTimeout(manualBannerTimer);manualBannerTimer=0;const text=message||'';if(fresh.textContent!==text)fresh.textContent=text;if(fresh.hidden!==!text)fresh.hidden=!text;if(kind==='manual'){if(fresh.dataset.kind!=='manual')fresh.dataset.kind='manual'}else if(fresh.dataset.kind)delete fresh.dataset.kind}
 function showUnavailable(){
  // No authorized snapshot is available to display. Retain the same generic
  // error panel across repeated transport failures without changing auth.
  if(snapshot||closed||hostBlocked)return;
  if(listBody.childElementCount!==1||listBody.firstElementChild!==unavailablePanel){listBody.innerHTML=errorPanel('Inbox unavailable','Couldn’t load your private snapshot. Check the connection and try again.');unavailablePanel=listBody.firstElementChild}
  toolbar.hidden=true;document.title='Inbox';
  if(manualRead){reportBanner('Couldn’t load saved work.','manual');manualBannerTimer=setTimeout(()=>{if(!closed&&!snapshot&&listBody.firstElementChild===unavailablePanel)reportBanner('')},4000)}
  else if(!manualBannerTimer)reportBanner('')
 }
 function reportSavedStatus(){const stale=staleStamp(),warning=connectionWarning==='refresh'?(stale?'Couldn’t refresh.':'Couldn’t refresh. The last saved snapshot is still shown.'):connectionWarning==='host'?'This snapshot could not be loaded.':'';reportBanner(warning?[warning,stale?`Last known: ${stale}.`:''].filter(Boolean).join(' '):snapshotBanner())}
 function reportManualPending(){const stale=staleStamp();reportBanner('Checking saved work…'+(stale?` Last known: ${stale}.`:''),stale?'notice':'manual')}
 function reportManualRead(outcome){if(!snapshot||closed||!manualRead||!outcome)return;const stale=staleStamp(),message=outcome==='older'?'A newer saved snapshot is already shown.':revision>manualRead.revision||outcome==='updated'?'Saved changes loaded.':'No newer saved snapshot.';reportBanner(message+(stale?` Last known: ${stale}.`:''),stale?'notice':'manual');manualBannerTimer=setTimeout(()=>{if(!closed)reportSavedStatus()},4000)}
 function manualControl(){return $('#refresh-check')||$('#retry-snapshot')}
 function showManualBusy(){const b=manualControl();if(b&&manualRead){b.disabled=true;b.setAttribute('aria-busy','true')}}
 function joinManualRead(){if(manualRead)return;const button=manualControl(),focus=document.hasFocus()&&document.activeElement===button;manualRead={button,focus,clearFocus:focus,clearVisit:history.state?.inboxVisit,route:location.hash||'#/home',revision};manualRefreshAnchor=snapshot?captureManualAnchor():null;showManualBusy();reportManualPending()}
 function staleStamp(){return vm&&vm.old(snapshot.observedAt,25)?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}).format(new Date(snapshot.observedAt)):''}
 function snapshotBanner(){const stale=staleStamp();return stale?`Last known snapshot. Checked ${stale}.`:''}
 // When a CAS moves a visible row/step to a different disclosure ancestor,
 // the initial keyed restore can be exact before the newly exposed reader
 // body and change notice finish their layout. Correct that structural move
 // for a few frames only; any deliberate pane gesture cancels the correction.
 const movedAnchors=new Map();let movedFrame=0;
 function disclosurePath(node,pane){const path=[];for(let e=node?.parentElement;e&&pane.contains(e);e=e.parentElement)if(e.matches('details[data-disclosure-key]'))path.push(e.dataset.disclosureKey);return path.join('\n')}
 function cancelMovedAnchor(pane){movedAnchors.delete(pane);if(!movedAnchors.size){cancelAnimationFrame(movedFrame);movedFrame=0;}}
 const cancelMovedGesture=e=>cancelMovedAnchor(e.currentTarget);const cancelMovedHeader=e=>{if(e.target.closest?.('#refresh-check,#search-action')){cancelMovedAnchor(list);cancelMovedAnchor(inspector)}};document.addEventListener('pointerdown',cancelMovedHeader,true);document.addEventListener('keydown',cancelMovedHeader,true);for(const pane of [list,inspector])for(const event of ['pointerdown','wheel','touchstart','keydown'])pane.addEventListener(event,cancelMovedGesture,{passive:true,capture:true});
 function movedAnchorTick(){movedFrame=0;for(const [pane,pending] of movedAnchors){const node=pending.ui?findKey(pane,pending.key):findPreserved(pane,pending.key);if(closed||revision!==pending.revision||(location.hash||'#/home')!==pending.hash||pane.hidden||!actuallyVisible(node)||pane.querySelector('details[data-motion]')||performance.now()>pending.deadline){movedAnchors.delete(pane);continue}const box=node.getBoundingClientRect(),viewport=pane.getBoundingClientRect(),delta=box.top-viewport.top-pending.offset;if(Math.abs(delta)>.45)pane.scrollTop+=delta;if(--pending.frames<=0)movedAnchors.delete(pane);}if(movedAnchors.size)movedFrame=requestAnimationFrame(movedAnchorTick);}
 function trackMovedAnchor(pane,saved,node){if(!saved?.anchor?.path||!node||!actuallyVisible(node)||saved.anchor.path===disclosurePath(node,pane)||pane.querySelector('details[data-motion]'))return;const a=saved.anchor,existing=movedAnchors.get(pane);if(existing?.key===a.key&&existing.revision===revision&&existing.hash===(location.hash||'#/home'))return;movedAnchors.set(pane,{key:a.key,ui:a.ui,offset:a.offset,revision,hash:location.hash||'#/home',deadline:performance.now()+650,frames:30});if(!movedFrame)movedFrame=requestAnimationFrame(movedAnchorTick);}
 function capturePane(pane){
  const rect=pane.getBoundingClientRect(),scroll=pane.scrollTop,active=document.activeElement,focus=pane.contains(active)?active.dataset.uiKey||null:null;
  const candidates=[...pane.querySelectorAll('details[data-motion] > summary[data-ui-key]')].map(e=>({e,r:e.getBoundingClientRect(),ui:true})).filter(x=>structurallyVisible(x.e)&&x.r.height>0&&x.r.bottom>rect.top+5&&x.r.top<rect.bottom);const focused=focus&&active?{e:active,r:active.getBoundingClientRect(),ui:true}:null;const visibleFocused=focused&&structurallyVisible(focused.e)&&focused.r.height>0&&focused.r.bottom>rect.top+5&&focused.r.top<rect.bottom?focused:null;const modalOrigin=sourceDialog.open&&sourcePane===pane&&sourceReturnKey&&sourceLinkCurrent(sourceReturn)?{e:sourceReturn,r:sourceReturn.getBoundingClientRect(),ui:true}:null;const visibleModalOrigin=modalOrigin&&modalOrigin.r.height>0&&modalOrigin.r.bottom>rect.top+5&&modalOrigin.r.top<rect.bottom?modalOrigin:null;const candidate=visibleModalOrigin||visibleFocused||candidates[0]||(scroll>1?[...pane.querySelectorAll('[data-preserve-key]')].map(e=>({e,r:e.getBoundingClientRect(),ui:false})).filter(x=>structurallyVisible(x.e)&&x.r.height>0&&x.r.bottom>rect.top+5&&x.r.top<rect.bottom).sort((a,b)=>Math.abs(a.r.top-rect.top)-Math.abs(b.r.top-rect.top)||a.r.height-b.r.height)[0]:null);
  const ds=[...pane.querySelectorAll('details[data-disclosure-key]')];const disclosures=ds.map(d=>[d.dataset.disclosureKey,motion.toggleState?motion.toggleState(d):d.open]);const visibleOpen=ds.filter(d=>{const open=motion.toggleState?motion.toggleState(d):d.open;const r=d.getBoundingClientRect();return open&&structurallyVisible(d)&&r.height>0&&r.bottom>rect.top&&r.top<rect.bottom}).map(d=>d.dataset.disclosureKey);const focusVisible=!!focus&&actuallyVisible(active);
  const requiredRecords=new Set();for(const el of [candidate?.e,focusVisible?active:null,sourcePane===pane?sourceReturn:null,...ds.filter(d=>(d.dataset.projectId||d.closest('[data-search-id]'))&&visibleOpen.includes(d.dataset.disclosureKey))]){const record=el?.closest?.('[data-project-id],[data-search-id]'),id=record?.dataset.projectId||record?.dataset.searchId;if(id)requiredRecords.add(id)}
  if(scroll>1&&pane.querySelector('.query-results')){const chrome=pane.querySelector('.search-section'),top=Math.max(rect.top,chrome&&getComputedStyle(chrome).position==='sticky'?chrome.getBoundingClientRect().bottom:rect.top),row=[...pane.querySelectorAll('.match-result[data-search-id]')].find(e=>{const box=e.getBoundingClientRect();return box.bottom>top+5&&box.top<rect.bottom});if(row)requiredRecords.add(row.dataset.searchId)}
  return {scroll,requiredRecords:[...requiredRecords],anchor:candidate?{key:candidate.ui?candidate.e.dataset.uiKey:candidate.e.dataset.preserveKey,ui:candidate.ui,offset:candidate.r.top-rect.top,path:disclosurePath(candidate.e,pane)}:null,focus,focusVisible,disclosures,visibleOpen,caret:active?.id==='query'?{start:active.selectionStart,end:active.selectionEnd,direction:active.selectionDirection}:null};
 }
 function revealAncestors(node,pane,includeSelf=false){if(!node)return;for(let el=includeSelf?node:node.parentElement;el&&pane.contains(el);el=el.parentElement){if(el.tagName!=='DETAILS'||el.hasAttribute('data-motion'))continue;if(!includeSelf&&el===node.parentElement&&node.tagName==='SUMMARY')continue;el.open=true}}
 function restorePane(pane,saved,{focus=false,open=false,trackMove=false}={}){
  if(!saved||!pane.getClientRects().length)return;
  if(open&&saved.disclosures){const map=new Map(saved.disclosures);for(const d of pane.querySelectorAll('details[data-disclosure-key]'))if(map.has(d.dataset.disclosureKey)&&!d.hasAttribute('data-motion'))d.open=map.get(d.dataset.disclosureKey)}
  // When a current step becomes a recorded outcome, keep its genuinely visible
  // ancestors open at the new location. Hidden, intentionally closed branches
  // are not reopened just because a child used to have an open attribute.
  const allowed=node=>!(layout==='wide'&&pane===list&&(node.matches('[data-inspector-desktop]')||node.closest('.inline-detail')));
  for(const key of saved.visibleOpen||[]){const d=[...pane.querySelectorAll('details[data-disclosure-key]')].find(x=>x.dataset.disclosureKey===key);if(d&&allowed(d))revealAncestors(d,pane,true)}
  const target=saved.focus?findKey(pane,saved.focus):null;if(saved.focusVisible&&target&&allowed(target))revealAncestors(target,pane,false);
  const currentSource=sourceDialog.open&&sourcePane===pane&&sourceReturnKey?findKey(pane,sourceReturnKey):null;if(currentSource&&currentSource.getAttribute('href')===sourceAddress&&sourceHash===(location.hash||'#/home')&&allowed(currentSource))revealAncestors(currentSource,pane,false);
  if(saved.anchor){const e=saved.anchor.ui?findKey(pane,saved.anchor.key):findPreserved(pane,saved.anchor.key);if(e&&allowed(e)){revealAncestors(e,pane,false);if(pane===list)measurePreviews()}if(e&&actuallyVisible(e)&&allowed(e)){const top=e.getBoundingClientRect().top-pane.getBoundingClientRect().top,held=trackMove?movedAnchors.get(pane):null,offset=held?.key===saved.anchor.key&&held.revision===revision&&held.hash===(location.hash||'#/home')&&performance.now()<=held.deadline?held.offset:saved.anchor.offset;pane.scrollTop+=top-offset;if(trackMove)trackMovedAnchor(pane,saved,e)}else pane.scrollTop=saved.scroll}else pane.scrollTop=saved.scroll;
  if(focus&&saved.focus){if(target&&allowed(target)&&actuallyVisible(target)){target.focus({preventScroll:true});if(saved.caret&&target.id==='query')try{target.setSelectionRange(saved.caret.start,saved.caret.end,saved.caret.direction??'none')}catch{}}
    else{const fallback=pane===list&&listRoute().filter!=='changed'?pane.querySelector('#query')||pane:pane;fallback.focus({preventScroll:true})}}
 }
 function captureView(){const selected=list.querySelector('[data-selected]'),search=selected?.matches('[data-search-route]')?selected:null;return {list:capturePane(list),inspector:capturePane(inspector),listHash,query,filter,searchFoldToken,selectedShelf:selected?.closest('.shelf')?.dataset.disclosureKey??null,selectedSearchKey:search?.dataset.uiKey??null,selectedSearchPath:search?disclosurePath(search,list):null,selectedSearchVisible:!!search&&actuallyVisible(search),activePane:inspector.contains(document.activeElement)?'inspector':'list'}}
 // A route hash identifies a record, not a history visit. A→B→A may
 // create distinct positions, open disclosures and focused sources. Keep
 // those views by opaque entry identity, only in this mounted owner session.
 // Local same-hash inline jumps intentionally inherit the root visit ID.
 const newVisit=()=>visitNamespace+':'+(++visitSerial);
 function currentVisit(){const state=history.state;if(typeof state?.inboxVisit==='string'&&state.inboxVisit)return state.inboxVisit;const visit=newVisit();history.replaceState({...state,inboxVisit:visit},'',location.hash||'#/home');return visit}
 function saveView(visit){if(!visit||!snapshot)return;views.delete(visit);views.set(visit,captureView());if(views.size>24)views.delete(views.keys().next().value)}
 function setLayout(){
  const width=workspace.clientWidth||innerWidth;const scale=Math.max(16,parseFloat(getComputedStyle(document.documentElement).fontSize)||16,parseFloat(getComputedStyle(document.body).fontSize)||16);const style=getComputedStyle(workspace),usable=width-parseFloat(style.paddingLeft||0)-parseFloat(style.paddingRight||0),freeHeight=workspace.clientHeight-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0);const keepFocusedEdit=layout==='wide'&&['INPUT','TEXTAREA'].includes(document.activeElement?.tagName);const next=(usable-24)/scale>=50&&(freeHeight/scale>=20||keepFocusedEdit)?'wide':'narrow';
  if(next!==layout){if(layout==='narrow'){for(const d of list.querySelectorAll('[data-inspector-desktop]'))mobileOpen.set(d.dataset.disclosureKey,motion.toggleState?motion.toggleState(d):d.open)}layout=next;workspace.dataset.layout=layout;if(layout==='narrow')for(const d of list.querySelectorAll('[data-inspector-desktop]'))if(mobileOpen.has(d.dataset.disclosureKey))d.open=mobileOpen.get(d.dataset.disclosureKey)}return layout;
 }
 function routeBack(r){const saved=history.state?.inboxBack;if(layout==='wide'&&typeof saved==='string'&&!detailRoute(routeOf(saved)))return listHash||'#/home';return typeof saved==='string'&&saved.startsWith('#/')&&saved!==hashOf(r)?saved:listHash||'#/home'}
 const backQuery=back=>routeOf(back).kind==='projects'&&back===listHash&&!!query.trim();
 // The current screen title should dominate the previous destination on a
 // phone. Keep its exact caption if it actually fits two ordinary lines;
 // otherwise use the same semantic label as large type, with full AX name.
 // Measure the real font and available dock width, not character count, and
 // remove the inert probe synchronously before paint. No text is truncated.
 let backCaptionFits=new WeakMap();
 function fitBackCaption(){
  const link=dock.querySelector('.back-link'),full=link?.querySelector('.back-caption-full'),compact=link?.querySelector('.back-caption-compact');
  if(!link)return;if(!full||!compact||layout!=='narrow'||effectiveLargeTextLayout()){link.removeAttribute('data-adaptive-caption');return}
  const style=getComputedStyle(link),textStyle=getComputedStyle(full),arrow=link.querySelector('svg'),px=x=>parseFloat(x)||0;
  const available=dock.getBoundingClientRect().width-(arrow?.getBoundingClientRect().width||0)-px(style.columnGap)-px(style.paddingLeft)-px(style.paddingRight);
  if(available<=0)return;const caption=full.textContent,signature=JSON.stringify([available,caption,textStyle.fontFamily,textStyle.fontSize,textStyle.fontWeight,textStyle.lineHeight,textStyle.letterSpacing,textStyle.wordSpacing,textStyle.textTransform]);
  let fits=backCaptionFits.get(link);if(!fits){fits=new Map();backCaptionFits.set(link,fits)}let fit=fits.get(signature);if(!fit){
   const probe=document.createElement('span');probe.setAttribute('aria-hidden','true');probe.style.cssText='position:fixed;left:0;top:0;display:block;visibility:hidden;pointer-events:none;white-space:normal;overflow-wrap:anywhere;word-break:normal;box-sizing:content-box;padding:0;margin:0;border:0;max-width:none;';
   Object.assign(probe.style,{width:available+'px',fontFamily:textStyle.fontFamily,fontSize:textStyle.fontSize,fontWeight:textStyle.fontWeight,lineHeight:textStyle.lineHeight,letterSpacing:textStyle.letterSpacing,wordSpacing:textStyle.wordSpacing,textTransform:textStyle.textTransform});
   probe.textContent='M';link.append(probe);let line=0,height=0;try{line=probe.getBoundingClientRect().height;probe.textContent=caption;height=probe.getBoundingClientRect().height}finally{probe.remove()}
   fit={compact:line>0&&height>2*line+1};
  }
  fits.delete(signature);fits.set(signature,fit);if(fits.size>8)fits.delete(fits.keys().next().value);
  link.toggleAttribute('data-adaptive-caption',fit.compact);
 }
 function renderHeader(r){
  const priorRefresh=$('#refresh-check'),refreshWasFocused=document.hasFocus()&&document.activeElement===priorRefresh;
  toolbar.hidden=!snapshot;const isDetail=detailRoute(r),searching=listRoute().kind==='projects',narrowDetail=layout==='narrow'&&isDetail;
  const back=routeBack(r),backLabel=backContext(vm,routeOf(back),backQuery(back));const backLink=`<a href="${html(back)}" class="back-link" data-back ${keyAttr('nav:back')} aria-label="${html(backLabel.name)}">${ico('ARROW_BACK')}${backCaption(backLabel)}</a>`;
  const detailHeading=r.kind==='computer'?'Machine resources':r.kind==='task'?'Task details':r.agentRequested?'Agent details':'Work details';
  const checked=`<button type="button" class="dateline refresh-check" id="refresh-check" ${keyAttr('nav:refresh')} aria-label="Checked ${html(timeAt(snapshot.observedAt,vm.now))}. Refresh work. ${html(dateFormat(snapshot.observedAt))}"><span class="checked-time-text">Checked ${timeTag(snapshot.observedAt,vm)}</span><span class="refresh-glyph" aria-hidden="true">↻</span></button>`;
  workspace.dataset.routeKind=narrowDetail?'detail':searching?'search':'home';
  const heading=narrowDetail?`<h1 class="visually-hidden">${detailHeading}</h1>${backLink}`:searching&&!isDetail?`<a href="#/home" class="back-link compact-list-back" data-back ${keyAttr('nav:back')} aria-label="Back to Inbox">${ico('ARROW_BACK')}</a><h1>${filter==='changed'?'Changes':'Search'}</h1>${layout==='wide'?checked:''}`:`<h1${layout==='narrow'?' class="visually-hidden"':''}>Inbox</h1>${checked}`;
  if(lastHeader!==heading){patchHTML(dock,heading);lastHeader=heading}
  let action=narrowDetail?'':searching&&vm.compactChanges&&filter==='changed'?`<button type="button" class="iconbtn search-action${vm.changedSearchOpen?' is-active':''}" id="changed-search-toggle" ${keyAttr('nav:search-changed')} aria-label="${vm.changedSearchOpen?'Close search and show all changes':'Search or filter changed work'}" aria-expanded="${vm.changedSearchOpen}">${ico('SEARCH')}</button>`:searching?`<button type="button" class="iconbtn search-action is-active" ${keyAttr('nav:search')} aria-label="Focus search">${ico('SEARCH')}</button>`:`<a href="#/projects/all" class="iconbtn search-action" ${keyAttr('nav:search')} aria-label="Search all work">${ico('SEARCH')}</a>`;
  if(layout==='narrow'&&(narrowDetail||searching)){const refreshIcon=`<button type="button" class="iconbtn refresh-icon" id="refresh-check" ${keyAttr('nav:refresh')} aria-label="Refresh work, last checked ${html(dateFormat(snapshot.observedAt))} at ${html(timeAt(snapshot.observedAt,vm.now,true))}"><span class="refresh-glyph" aria-hidden="true">↻</span></button>`;action=`<div class="mobile-header-actions">${action}${refreshIcon}</div>`;}
  if(lastSearchAction!==action){patchHTML(searchAction,action);lastSearchAction=action}
  renderBottomDock();fitBackCaption();placeBackTrack(r);fitBackCaption();showManualBusy();
  const currentRefresh=$('#refresh-check');if(refreshWasFocused&&document.hasFocus()&&currentRefresh!==priorRefresh&&actuallyVisible(currentRefresh)&&!currentRefresh.disabled)currentRefresh.focus({preventScroll:true});
 }
 function inspectorHeader(r){const back=routeBack(r),backLabel=backContext(vm,routeOf(back),backQuery(back));return `<div class="inspector-top" ${preserveAttr('inspector:navigation')}><a class="inspector-back" href="${html(back)}" data-back ${keyAttr('inspector:back')} aria-label="${html(backLabel.name)}">${ico('ARROW_BACK')}${backCaption(backLabel)}</a></div>`}
 function inspectorMarkup(r){
  if(!detailRoute(r))return overviewMarkup(vm);
  const p=vm.byId.get(r.id);
  if(r.kind==='computer')return computerDetail(vm,{context:'inspector:computer'});
  if(!p)return empty('Work no longer in this snapshot','It may have been settled or removed. Return to Inbox to see the current records.');
  if(r.kind==='task'){const a=vm.alerts(p).find(x=>x.key===r.key);return (a?taskDetail(vm,p,a,{context:'inspector:task:'+p.id,compact:false}):empty('Task no longer pending','The current snapshot no longer lists this request.',routeLink(projectHref(p),'View related work','task:retired:'+p.id)))}
  if(r.agentRequested&&!r.agent)return empty('Agent link unavailable','This link does not identify a verified assignment.',routeLink(projectHref(p),'View the record','agent:invalid:'+p.id));
  if(r.agentRequested&&!p.workers.some(w=>w.assignment==='owner'&&w.identity===r.agent))return empty('Agent no longer available','The requested verified assignment is not in this snapshot.',routeLink(projectHref(p),'View the record','agent:retired:'+p.id));
  return projectDetail(vm,p,{context:'inspector:project',compact:false,selectedStep:r.step,selectedWorker:r.agent,focused:!r.step&&!r.agentRequested&&effectiveLargeTextLayout(),changeMarkup:changeNotice(vm,p,'inspector:project:'+p.id)});
 }
 function syncFieldOpener(d){const button=d.closest('.field-record')?.querySelector('[data-field-toggle]');if(!button)return;const open=!!motion.toggleState(d);button.setAttribute('aria-expanded',String(open));button.closest('.field-record').toggleAttribute('data-field-open',open)}
 function setFieldIntent(button){const d=document.getElementById(button.dataset.fieldToggle);if(!d||!d.classList.contains('field-disclosure'))return;const opening=!motion.toggleState(d);if(opening)materializeRow(d);motion.toggleField(d,button);syncFieldOpener(d);reader.refresh({preserveAnchor:true});scheduleMeasure()}
 function fieldEscape(e){if(e.key!=='Escape'||e.defaultPrevented||sourceDialog.open||filterDialog.open||phoneDialog.open)return;const rec=e.target.closest?.('.field-record'),button=rec?.querySelector('button[data-field-toggle][aria-expanded="true"]');if(!button)return;e.preventDefault();button.focus({preventScroll:true});setFieldIntent(button)}
 document.addEventListener('keydown',fieldEscape);
 function syncSelection(r){for(const node of list.querySelectorAll('a[data-field-route]')){const selected=layout==='wide'&&r.kind==='project'&&node.dataset.fieldRoute===r.id;node.toggleAttribute('data-selected',selected);node.closest('.field-record')?.toggleAttribute('data-field-selected',selected);if(selected)node.setAttribute('aria-current','page');else node.removeAttribute('aria-current')}for(const d of list.querySelectorAll('.field-disclosure'))syncFieldOpener(d);const href=detailRoute(r)?hashOf(r):'',searchLinks=[...list.querySelectorAll('[data-search-route]')],matching=searchLinks.filter(a=>a.getAttribute('href')===href),selectedSearch=history.state?.selectedSearchKey?matching.find(a=>a.dataset.uiKey===history.state.selectedSearchKey):matching[0];for(const a of searchLinks){const sel=layout==='wide'&&a===selectedSearch;a.toggleAttribute('data-selected',sel);if(sel)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}for(const d of list.querySelectorAll('[data-inspector-desktop]')){
   const sel=layout==='wide'&&(d.dataset.route===href||r.kind==='project'&&d.dataset.route===projectHref(vm.byId.get(r.id)||{id:r.id}));d.toggleAttribute('data-selected',sel);
   const summary=d.querySelector(':scope > summary');if(layout==='wide'){d.open=sel;summary?.setAttribute('aria-controls','inspector-pane');summary?.setAttribute('aria-expanded',String(sel))}else{summary?.removeAttribute('aria-controls');if(!d.hasAttribute('data-motion'))summary?.removeAttribute('aria-expanded')}
 }}
 function updateFades(pane){if(!pane.getClientRects().length){pane.removeAttribute('data-fade-top');pane.removeAttribute('data-fade-bottom');return}pane.toggleAttribute('data-fade-top',pane.scrollTop>4);pane.toggleAttribute('data-fade-bottom',pane.scrollHeight-pane.scrollTop-pane.clientHeight>8)}
 function originalText(e){return e.querySelector('[data-reader-original]')?.textContent??e.textContent}
 function measurePreviews(){refreshPhoneFocus();syncPendingSource();for(const t of main.querySelectorAll('.field-excerpt')){const visible=t.getClientRects().length&&t.clientWidth>0;t.toggleAttribute('data-overflow',!!visible&&t.scrollHeight>t.clientHeight+1)}for(const e of main.querySelectorAll('.evidence-preview')){const visible=actuallyVisible(e)&&e.clientWidth>0;e.toggleAttribute('data-preview-visible',visible);if(!visible){e.removeAttribute('data-overflow');e.removeAttribute('aria-hidden');continue}e.toggleAttribute('data-overflow',e.scrollHeight>e.clientHeight+1);const row=e.closest('.task-record,.work-entry'),full=row?.open&&e.hasAttribute('data-overflow')?[...row.querySelectorAll(':scope > .inline-detail .dv-preview-repeat')].find(x=>actuallyVisible(x)&&originalText(x)===originalText(e)):null;if(full)e.setAttribute('aria-hidden','true');else e.removeAttribute('aria-hidden')}updateFades(list);updateFades(inspector)}
 function scheduleMeasure(){cancelAnimationFrame(frame);frame=requestAnimationFrame(measurePreviews)}
 function focusReadingHeading(){const title=inspectorBody.querySelector('h2');if(title){title.tabIndex=-1;title.focus({preventScroll:true})}else inspectorBody.focus({preventScroll:true})}
 function revealStep(r,{focus=true}={}){if(r.kind!=='project'||!r.step&&!r.agentRequested)return;const heading=inspector.querySelector('[data-scope-heading]');if(heading){if(focus)heading.focus({preventScroll:true});return}const target=r.agentRequested?[...inspector.querySelectorAll('[data-worker-token]')].find(d=>d.dataset.workerToken===r.agentToken):[...inspector.querySelectorAll('[data-step-id]')].find(d=>d.dataset.stepId===r.step);if(!target){if(focus)inspector.focus({preventScroll:true});return}for(let el=target;el&&inspector.contains(el);el=el.parentElement)if(el.tagName==='DETAILS')el.open=true;const summary=target.querySelector(':scope > summary');if(focus)summary?.focus({preventScroll:true});const top=target.getBoundingClientRect().top-inspector.getBoundingClientRect().top;const focusInset=vm.mobileFocus?Math.min(8,inspector.clientHeight*.02):inspector.clientHeight*.2;inspector.scrollTop+=Math.max(0,top-focusInset);}
 function requiredDetailKeys(saved,existing){
  const keys=new Set();for(const view of [saved,existing])for(const part of [view?.list,view?.inspector])if(part){
    for(const k of part.visibleOpen||[])keys.add(k);
    if(part.focusVisible&&part.focus)keys.add(part.focus);
    if(part.anchor?.key)keys.add(part.anchor.key);
    const path=(part.anchor?.path||'').split('\n');
    for(let i=0;i<path.length;i++){const k=path[i];if(!k)continue;
      // A focused summary is outside its own closed body. Its exact UI key
      // already forces any necessary ancestor group, but must not recreate
      // unseen leaf prose merely because the summary is the visual anchor.
      if(i===0&&part.anchor?.ui&&(part.anchor.key===k+':toggle'||part.anchor.key===k+':summary'))continue;
      keys.add(k);
    }
  }
  if(sourceDialog.open&&sourceReturnKey)keys.add(sourceReturnKey);
  if(manualRefreshAnchor?.key)keys.add(manualRefreshAnchor.key);
  return [...keys].filter(Boolean);
 }
 // A historical Changed inline entry can outlive its temporary review hold
 // when browser history skips away from the list. Rehydrate only an actual
 // current record/step in the authorized snapshot, without marking viewed.
 function validHistoricalInline(saved){const r=getRoute(),record=saved&&typeof saved.record==='string'&&vm?.byId.get(saved.record);return !!(snapshot&&!closed&&!hostBlocked&&r.kind==='projects'&&r.filter==='changed'&&!query.trim()&&record&&typeof saved.step==='string'&&record.milestones.some(m=>m.id===saved.step)&&typeof saved.originKey==='string'&&saved.originKey.startsWith('work:'+record.id+':change-step')&&Number.isFinite(saved.scroll)&&saved.scroll>=0&&(saved.offset===null||Number.isFinite(saved.offset)))}
 function discardHistoricalInline(saved){const state=history.state,old=state?.inlineStep;if(!old||old.record!==saved.record||old.step!==saved.step||old.originKey!==saved.originKey)return;const {inlineStep,...rest}=state;history.replaceState(rest,'',location.hash||'#/home');reviewHolds.delete(saved.record)}
 function historicalInlineForRestore(historyMove,route){if(!historyMove||route.kind!=='projects'||route.filter!=='changed')return null;const saved=history.state?.inlineStep;if(!saved)return null;if(!validHistoricalInline(saved)){discardHistoricalInline(saved);return null}if(layout!=='narrow')return null;const current=ensureInlineHistoryVisit(saved);reviewHolds.add(current.record);return current}
 function paint({navigation=false,historyMove=false,refresh=false,forceFocus=false,fontReflow=false,focusStateList=false}={}){
  if(!snapshot||closed)return;const hash=location.hash||'#/home',r=getRoute(),detail=detailRoute(r),previous=lastHash,visit=currentVisit(),previousVisit=lastVisit;let existing=historyMove?views.get(visit):null;const priorList=listHash,priorQuery=query,priorFoldToken=searchFoldToken,keepLiveList=layout==='wide'&&(detail||detailRoute(routeOf(previous)))&&(detail?routeOf(history.state?.listHash||listHash).kind:routeOf(r.kind==='projects'?hashOf(r):'#/home').kind)===routeOf(priorList).kind;
  // A native modal keeps the background inert. Scrub and close its old
  // exact source before restoring the destination route's focus/history.
  // Same-hash inline Back is handled independently by closeInlineStep.
  const changedVisit=!!(navigation&&previousVisit&&previousVisit!==visit);
  const invalidSource=navigation&&sourceDialog.open&&(sourceHash!==hash||changedVisit),invalidFilter=navigation&&filterDialog.open&&(previous!==hash||changedVisit);
  const hadFocus=document.hasFocus(),navigationFocus=hadFocus||!invalidSource&&!invalidFilter;
  if(invalidSource)closeInvalidSource();if(invalidFilter)closeInvalidFilter();
  if(changedVisit){clearPhoneFocus();inlineJump=null;clearPendingSource();sourceAttempt++;}
  const saved=refresh?captureView():null;
  motion.beforeRender(refresh?{preserve:true}:undefined);
  if(changedVisit){cancelMovedAnchor(list);cancelMovedAnchor(inspector);saveView(previousVisit);}
  if(!detail){listHash=hashOf(r);if(r.kind==='projects'){filter=r.filter;if(navigation)setQuery(keepLiveList?priorQuery:existing?.query??query,keepLiveList?priorFoldToken:existing?.searchFoldToken??null)}else if(navigation)setQuery('')}else if(history.state?.listHash&&['home','projects'].includes(routeOf(history.state.listHash).kind))listHash=history.state.listHash;
  const lr=listRoute();if(lr.kind==='projects')filter=lr.filter;if(lr.kind!=='projects'||lr.filter!=='changed'||routeOf(priorList).filter!=='changed')reviewHolds.clear();
  setLayout();const hadHistoricalInline=!!(historyMove&&r.kind==='projects'&&r.filter==='changed'&&history.state?.inlineStep),historicalInline=historicalInlineForRestore(historyMove,r);/* An obsolete local destination has no valid old disclosure/focus anchor. Keep the actual query, but let the current list provide the safe fallback. */if(hadHistoricalInline&&!history.state?.inlineStep)existing=null;vm.capacityGlanceCompact=capacityGlanceCompact();vm.mobileFocus=mobileFocusForLayout();vm.compactChanges=layout==='narrow';vm.changedSearchOpen=changedSearchOpen||!!query.trim();workspace.dataset.view=detail?'detail':'list';$('#skip-tasks').hidden=lr.kind!=='home'||(detail&&layout==='narrow');$('#skip-detail').hidden=layout!=='wide'||!detail;inspectorShell.hidden=!(detail||layout==='wide');inspectorNav.hidden=!(detail&&layout==='wide');list.hidden=detail&&layout==='narrow';
  placeChrome(detail);renderHeader(r);
  vm.requiredRecords=new Set([...(saved?.list?.requiredRecords||[]),...(existing?.list?.requiredRecords||[]),...(detailRoute(r)&&r.id?[r.id]:[]),...(inlineJump?.record?[inlineJump.record]:[]),...(history.state?.inlineStep?.record?[history.state.inlineStep.record]:[])]);vm.requiredDetailKeys=requiredDetailKeys(saved,existing);vm.requiredInlineStep=inlineJump||history.state?.inlineStep||null;vm.requiredCapacityKeys=new Set([...(saved?.inspector?.visibleOpen||[]),...(existing?.inspector?.visibleOpen||[]),saved?.inspector?.focus,existing?.inspector?.focus,sourcePane===inspector?sourceReturnKey:null].filter(Boolean));lazyFactories.clear();const listContent=lr.kind==='projects'?renderSearch([saved?.list?.focus,existing?.list?.focus]):homeMarkup(vm,layout==='wide');
  if(lastList!==listContent){patchHTML(listBody,listContent);lastList=listContent}syncCapacityGlance(saved?.list?.focus);
  const inspect=inspectorShell.hidden?'':inspectorMarkup(r);if(lastInspector!==inspect){patchHTML(inspectorBody,inspect);lastInspector=inspect}
  const inspectorNavigation=inspectorNav.hidden?'':inspectorHeader(r);if(lastInspectorNav!==inspectorNavigation){patchHTML(inspectorNav,inspectorNavigation);lastInspectorNav=inspectorNavigation}
  syncSelection(r);materializeOpenRows();if(inlineJump){const active=inlineStepNode(inlineJump.record,inlineJump.step);if(active.node?.open)inlineReturnButton(active.node)}const selected=list.querySelector('[data-selected]'),newShelf=selected?.closest('.shelf')?.dataset.disclosureKey,movedSearch=selected&&saved?.selectedSearchVisible&&saved.selectedSearchKey===selected.dataset.uiKey&&saved.selectedSearchPath!==disclosurePath(selected,list);if(layout==='wide'&&selected&&(!previous||navigation||saved?.selectedShelf&&newShelf!==saved.selectedShelf||movedSearch))revealAncestors(selected,list,false);reader.refresh({preserveAnchor:fontReflow,fontReflow});
  if(refresh&&saved){
   // A live update can make the focused “Show all matches” action obsolete
   // without changing the user’s query/filter. Continue at its newly real
   // result instead of reopening the search input/keyboard. Never steal an
   // external, modal or inspector focus, or alter a deliberate navigation.
   const resolvedEmptyAction=hadFocus&&saved.activePane==='list'&&saved.list?.focus==='search:show-all-matches'&&saved.list.anchor?.ui&&saved.list.anchor.key===saved.list.focus&&!navigation&&!list.hidden&&!sourceDialog.open&&!filterDialog.open&&priorQuery===query&&priorList===listHash&&lr.kind==='projects'&&lr.filter!=='all'&&list.querySelector('.match-primary');
   restorePane(list,saved.list,{focus:hadFocus&&saved.activePane==='list'&&!resolvedEmptyAction,trackMove:!fontReflow});restorePane(inspector,saved.inspector,{focus:hadFocus&&saved.activePane==='inspector',trackMove:!fontReflow});syncSelection(r);if(resolvedEmptyAction&&resolvedEmptyAction.dataset.uiKey)focusSearchTarget(resolvedEmptyAction.dataset.uiKey);
  }
  if(navigation){
    if(existing){if(lr.kind==='projects'&&!keepLiveList){setQuery(existing.query,existing.searchFoldToken??null);const next=renderSearch([existing?.list?.focus]);if(next!==lastList){patchHTML(listBody,next);lastList=next;reader.refresh()}}if(!keepLiveList)restorePane(list,existing.list,{focus:navigationFocus&&!list.hidden&&existing.activePane==='list',open:layout==='narrow'});else if(navigationFocus&&existing.activePane==='list'&&!detail){const savedList=existing.list,target=savedList?.focus?findKey(list,savedList.focus):null,searchOrigin=lr.kind==='projects'&&target?.closest('.match-result');
      // A genuinely visible Home origin can move behind a new overflow when
      // its actual relationship changes while the desktop inspector is open.
      // Preserve a deliberate closure of any unchanged ancestor.
      if(historyMove&&lr.kind==='home'&&target?.matches('.work-entry>summary')&&savedList.focusVisible&&savedList.anchor?.ui&&savedList.anchor.key===savedList.focus&&savedList.anchor.path!==disclosurePath(target,list)){
       const oldPath=new Set(savedList.anchor.path.split('\n')),changed=[];let blocked=false;
       for(let e=target.parentElement?.parentElement;e&&list.contains(e);e=e.parentElement)if(e.matches('details[data-disclosure-key]')&&!e.open){if(oldPath.has(e.dataset.disclosureKey)||e.hasAttribute('data-motion'))blocked=true;else changed.push(e)}
       if(!blocked){for(const e of changed.reverse())e.open=true;if(changed.length){materializeOpenRows();reader.refresh()}if(actuallyVisible(target)){const box=(target.querySelector('.work-title-line>strong')||target).getBoundingClientRect(),pane=list.getBoundingClientRect(),head=target.closest('.shelf')?.querySelector(':scope>summary')?.getBoundingClientRect(),visibleTop=Math.max(pane.top,Math.min(head?.bottom??pane.top,pane.bottom)),clearance=pane.top+(parseFloat(getComputedStyle(list).paddingTop)||0)+(head?.height||0)+4;if(box.top<visibleTop||box.bottom>pane.bottom)list.scrollTop+=box.top-clearance;}}
      }
      if(searchOrigin&&savedList.focusVisible)revealAncestors(target,list,false);if(target&&actuallyVisible(target)){if(searchOrigin)focusSearchTarget(target.dataset.uiKey);else target.focus({preventScroll:true})}else(list.querySelector('#query')||list).focus({preventScroll:true})}restorePane(inspector,existing.inspector,{focus:navigationFocus&&!inspectorShell.hidden&&existing.activePane==='inspector',open:true});syncSelection(r)}
    else if(detail){inspector.scrollTop=0;if(!r.step&&!r.agentRequested){if(navigationFocus)focusReadingHeading()}else revealStep(r,{focus:navigationFocus})}
    else{if(!keepLiveList)list.scrollTop=0;if(navigationFocus){if(lr.kind==='projects'&&lr.filter!=='changed'&&!focusStateList)$('#query')?.focus({preventScroll:true});else list.focus({preventScroll:true})}}
    if(detail&&(r.step||r.agentRequested)&&!existing)revealStep(r,{focus:navigationFocus});
    if(invalidFilter&&navigationFocus&&(document.activeElement===document.body||!actuallyVisible(document.activeElement))){const target=detail?inspector:lr.kind==='home'?searchAction.querySelector('a[href]'):$('#status-filter');(actuallyVisible(target)?target:list).focus({preventScroll:true})}
    if(detail)motion.route(inspector,1);else if(layout==='narrow')motion.route(list,1);
  }else if(!previous&&detail&&(r.step||r.agentRequested))revealStep(r);else if(forceFocus)(detail?inspector:list).focus({preventScroll:true});
  materializeOpenRows();pruneLazyFactories();validateSourceSheet();syncFilterCounts();if(hadFocus&&capFocusTransfer&&actuallyVisible(capFocusTransfer))capFocusTransfer.focus({preventScroll:true});capFocusTransfer=null;motion.afterRender();if(refresh)restoreManualAnchor();lastHash=hash;lastVisit=visit;if(historyMove&&!detail)restoreInlineHistory({rehydrate:!!historicalInline,focus:navigationFocus&&document.hasFocus(),existing});document.title=detail&&r.kind==='project'&&vm.byId.has(r.id)?`${titleOf(vm.byId.get(r.id))}: Inbox`:'Inbox';scheduleMeasure();
 }
 function navigate(href,{replace=false,selectedSearchKey=null,focusStateList=false}={}){
  if(closed||!snapshot)return;const old=location.hash||'#/home';if(old===href){if(selectedSearchKey&&history.state?.selectedSearchKey!==selectedSearchKey){history.replaceState({...history.state,selectedSearchKey},'',href);syncSelection(getRoute())}return}
  const r=routeOf(href),root=detailRoute(r)?listHash:hashOf(r);if(r.kind==='projects'&&r.filter==='changed'&&listRoute().filter!=='changed')changedSearchOpen=false;if(!detailRoute(r)&&r.kind==='projects'&&listRoute().kind!=='projects')setQuery('');
  const fromInline=r.kind==='project'&&projectInView(r.id)&&getRoute().kind!=='project',preservePendingReview=fromInline&&!!review.status(r.id);const state={inboxVisit:newVisit(),inboxBack:old,listHash:root,...(selectedSearchKey?{selectedSearchKey}:null),...(fromInline?{reviewFromInline:r.id}:{}),...(preservePendingReview&&r.kind==='project'?{preservePendingReview:r.id}:{})};if(inlineJump&&href!==old)inlineJump=null;manualRefreshAnchor=null;history[replace?'replaceState':'pushState'](state,'',href);paint({navigation:true,focusStateList});
 }
 function focusSearch(){
  if(!snapshot||closed)return;manualRefreshAnchor=null;
  if(listRoute().kind!=='projects'){
    if(layout==='wide'&&detailRoute(getRoute())){listHash='#/projects/all';filter='all';setQuery('');history.replaceState({...history.state,listHash},'',location.hash);paint({refresh:true})}
    else navigate('#/projects/all');
  }
  const field=$('#query');if(field&&!list.hidden){list.scrollTop=0;field.focus({preventScroll:true});scheduleMeasure()}
 }
 function goBack(target){const old=location.hash||'#/home';if((history.state?.inboxBack===target||layout==='wide'&&history.state?.inboxBack&&!detailRoute(routeOf(history.state.inboxBack))&&!detailRoute(routeOf(target)))&&target!==old){history.back();return}navigate(target,{replace:true})}
 function inlineStepNode(record,step,{materialize=false}={}){const row=[...list.querySelectorAll('details.work-entry[data-project-id]')].find(x=>x.dataset.projectId===record),find=()=>row&&[...row.querySelectorAll('details.step-row[data-step-id]')].find(x=>x.dataset.stepId===step);let node=find();if(!node&&materialize&&row?.open){for(const group of row.querySelectorAll('details[data-lazy-step-ids]')){try{if(JSON.parse(group.dataset.lazyStepIds).includes(step)){materializeRow(group);node=find();if(node)break}}catch{}}}return {row,node}}
 function validInlineOrigin(origin){return !!(origin&&typeof origin.record==='string'&&typeof origin.step==='string'&&typeof origin.originKey==='string'&&origin.originKey.startsWith('work:'+origin.record+':change-step')&&Number.isFinite(origin.scroll)&&origin.scroll>=0&&(origin.offset===null||Number.isFinite(origin.offset)))}
 // Upgrade only a genuine restored legacy entry whose exact current
 // record and step are authorized. Do not assign IDs to invalid/denied
 // destinations or write any raw text into browser history.
 function ensureInlineHistoryVisit(saved){if(typeof saved?.localVisit==='string'&&saved.localVisit)return saved;if(!validInlineOrigin(saved)||!snapshot||hostBlocked||closed||!vm?.byId.get(saved.record)?.milestones.some(m=>m.id===saved.step))return saved;const state=history.state,current=state?.inlineStep;if(!current||current.record!==saved.record||current.step!==saved.step||current.originKey!==saved.originKey)return saved;const inlineStep={...current,localVisit:newVisit()};history.replaceState({...state,inlineStep},'',location.hash||'#/home');return inlineStep;}
 function inlineOriginOf(jump){return {record:jump.record,step:jump.step,originKey:jump.originKey,scroll:jump.scroll,offset:jump.offset}}
 function inlineReturnLabel(model,jump){const previous=jump?.previousStep,prior=previous&&typeof previous.record==='string'&&typeof previous.step==='string'?model?.byId.get(previous.record)?.milestones.find(m=>m.id===previous.step):null,label=prior?'Back to previous step':'Back to update';return {label,name:prior?`${label}: ${prior.title}`:label}}
 function inlineReturnButton(node){const body=node.querySelector(':scope>.dv-reveal');if(!body)return;let button=node.querySelector('[data-inline-return]');if(!button){button=document.createElement('button');button.type='button';button.className='inline-return text-action';button.dataset.inlineReturn='';button.dataset.uiKey=`inline-return:${inlineJump.record}:${inlineJump.step}`;button.innerHTML=`${ico('ARROW_BACK')}<span></span>`;body.append(button)}const {label,name}=inlineReturnLabel(vm,inlineJump),span=button.querySelector('span');if(span.textContent!==label)span.textContent=label;if(button.getAttribute('aria-label')!==name)button.setAttribute('aria-label',name);}
 // Only the selected historical local leaf owns Back to update. Retire
 // its control synchronously before another selection; independently opened
 // folds stay open. Clearing the selection first prevents a toggle-induced
 // history Back or a late focus correction from the previous leaf.
 function retireInlineSelection({close=true}={}){const old=inlineJump;if(!old)return;inlineJump=null;inlineRestore=null;inlineOpenIntent=null;const {node}=inlineStepNode(old.record,old.step);node?.querySelector('[data-inline-return]')?.remove();if(close&&node&&!old.wasOpen&&motion.toggleState(node)){if(structurallyVisible(node))node.querySelector(':scope>summary')?.click();else node.open=false;}}
 function openInlineStep(record,step,originKey,{push=true,historyMeta=null,wasOpenOverride}={}){const {row,node}=inlineStepNode(record,step,{materialize:true});if(!row||!node||!row.open)return false;const same=inlineJump?.record===record&&inlineJump?.step===step,prior=same?inlineJump:null,before=prior?.scroll??list.scrollTop,origin=findKey(list,originKey),offset=prior?prior.offset:origin?origin.getBoundingClientRect().top-list.getBoundingClientRect().top:null,wasOpen=prior?prior.wasOpen:typeof wasOpenOverride==='boolean'?wasOpenOverride:motion.toggleState(node),localVisit=same?prior.localVisit:push?newVisit():historyMeta?.localVisit,previousStep=same?prior.previousStep:push&&inlineJump?{record:inlineJump.record,step:inlineJump.step}:historyMeta?.previousStep,rootOrigin=same?prior.rootOrigin:push&&inlineJump?validInlineOrigin(inlineJump.rootOrigin)?inlineJump.rootOrigin:inlineOriginOf(inlineJump):historyMeta?.rootOrigin;const meta={...(typeof localVisit==='string'?{localVisit}:{}),...(previousStep?{previousStep}:{}),...(validInlineOrigin(rootOrigin)?{rootOrigin}: {})};if(inlineJump&&!same)retireInlineSelection();inlineJump={record,step,originKey:prior?.originKey??originKey,scroll:before,offset,wasOpen,...meta};if(same)push=false;inlineRestore=null;const opened=inlineJump,opening={epoch,hash:location.hash||'#/home',query,fold:searchFoldToken,visit:history.state?.inboxVisit,localVisit,focus:document.hasFocus()};inlineOpenIntent=opening;if(push)history.pushState({...history.state,inlineStep:{record,step,originKey,scroll:before,offset,...meta}},'',location.hash||'#/home');materializeRow(node);inlineReturnButton(node);const path=[];for(let el=node;el&&row.contains(el);el=el.parentElement)if(el.tagName==='DETAILS'&&!motion.toggleState(el))path.unshift(el);for(const el of path)el.querySelector(':scope>summary')?.click();reader.refresh();requestAnimationFrame(()=>{if(inlineOpenIntent!==opening||closed||epoch!==opening.epoch||opening.focus&&!document.hasFocus()||inlineJump!==opened||(location.hash||'#/home')!==opening.hash||query!==opening.query||searchFoldToken!==opening.fold||opening.visit!==undefined&&history.state?.inboxVisit!==opening.visit||opening.localVisit!==undefined&&history.state?.inlineStep?.localVisit!==opening.localVisit||!list.contains(node)||!structurallyVisible(node)){if(inlineOpenIntent===opening)inlineOpenIntent=null;scheduleMeasure();return}inlineOpenIntent=null;const summary=node.querySelector(':scope>summary');if(opening.focus&&document.hasFocus()&&!sourceDialog.open)summary?.focus({preventScroll:true});const top=node.getBoundingClientRect().top-list.getBoundingClientRect().top;list.scrollTop+=top<0?top-list.clientHeight*.18:Math.max(0,top-list.clientHeight*.18);scheduleMeasure()});return true}
 // A local Back owns only its original restoration. A new deliberate
 // gesture, route/visit or inline step wins while the old fold settles.
 function cancelInlineRestore(event){if(event.isTrusted){inlineRestore=null;inlineOpenIntent=null;if(manualRead)manualRead.clearFocus=false}}
 const inlineIntentEvents=['pointerdown','keydown','wheel','touchstart','input'];for(const event of inlineIntentEvents)document.addEventListener(event,cancelInlineRestore,{capture:true,passive:true});
 function closeInlineStep({toRoot=false}={}){if(!inlineJump)return;const saved=inlineJump,returnOrigin=toRoot&&validInlineOrigin(saved.rootOrigin)?saved.rootOrigin:saved,restoreFocus=document.hasFocus(),restore={epoch,hash:location.hash||'#/home',query,fold:searchFoldToken,visit:history.state?.inboxVisit,localVisit:history.state?.inlineStep?.localVisit};inlineRestore=restore;inlineOpenIntent=null;inlineJump=null;const initial=inlineStepNode(saved.record,saved.step);if(sourceDialog.open&&initial.node&&(initial.node.contains(sourceReturn)||sourceReturnKey&&findKey(initial.node,sourceReturnKey))){closeInvalidSource()}if(initial.node&&motion.toggleState(initial.node)){if(structurallyVisible(initial.node))initial.node.querySelector(':scope>summary')?.click();else initial.node.open=false;}const deadline=performance.now()+1200,finish=()=>{if(inlineRestore===restore)inlineRestore=null};function settled(){if(closed||epoch!==restore.epoch){finish();return}if(inlineJump?.record===saved.record&&inlineJump?.step===saved.step){finish();return}const {row,node}=inlineStepNode(saved.record,saved.step);if(node&&(node.open||node.hasAttribute('data-motion'))&&performance.now()<deadline){requestAnimationFrame(settled);return}node?.querySelector('[data-inline-return]')?.remove();/* Same-hash local Back is a navigation transition too: never retain a source sheet for a now-hidden step. */validateSourceSheet();requestAnimationFrame(()=>{if(inlineRestore!==restore||closed||epoch!==restore.epoch||restoreFocus&&!document.hasFocus()||inlineJump||(location.hash||'#/home')!==restore.hash||query!==restore.query||searchFoldToken!==restore.fold||restore.visit!==undefined&&history.state?.inboxVisit!==restore.visit||restore.localVisit!==undefined&&history.state?.inlineStep?.localVisit!==restore.localVisit){finish();scheduleMeasure();return}finish();if(returnOrigin===saved&&saved.closedByKey){const closed=findPreserved(list,saved.closedByKey),control=closed?.querySelector(':scope>summary');if(actuallyVisible(control)){if(restoreFocus&&document.hasFocus()&&!sourceDialog.open)control.focus({preventScroll:true});scheduleMeasure();return}}list.scrollTop=returnOrigin.scroll;const originRow=returnOrigin===saved?row:inlineStepNode(returnOrigin.record,returnOrigin.step).row,oldLink=findKey(list,returnOrigin.originKey),latest=originRow?.querySelector('.mark-latest-viewed'),alternate=[...(originRow?.querySelectorAll('.change-step-link')||[])].find(actuallyVisible),compact=originRow?.querySelector('.change-review-fold>summary,.change-compact>summary'),target=[oldLink,latest,alternate,compact,originRow?.querySelector(':scope>summary')].find(actuallyVisible)||list;if(Number.isFinite(returnOrigin.offset)&&list.contains(target))list.scrollTop+=target.getBoundingClientRect().top-list.getBoundingClientRect().top-returnOrigin.offset;if(restoreFocus&&document.hasFocus()&&!sourceDialog.open){target.focus({preventScroll:true});const rect=target.getBoundingClientRect(),pane=list.getBoundingClientRect();if(rect.top<pane.top||rect.bottom>pane.bottom)target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}scheduleMeasure()})}requestAnimationFrame(settled)}
 function restoreInlineHistory({rehydrate=false,focus=true,existing=null}={}){let saved=history.state?.inlineStep;if(!saved||!inlineMode()||inlineJump)return;let {row,node}=inlineStepNode(saved.record,saved.step,{materialize:true});if(rehydrate&&row){inlineRestore=null;inlineOpenIntent=null;revealAncestors(row,list,true);materializeRow(row);({row,node}=inlineStepNode(saved.record,saved.step,{materialize:true}))}if(!row?.open||!node)return;saved=ensureInlineHistoryVisit(saved);inlineJump={...saved};if(node.open){materializeRow(node);inlineReturnButton(node);reader.refresh();if(rehydrate&&focus&&document.hasFocus()&&!sourceDialog.open){const old=existing?.list?.focus?findKey(list,existing.list.focus):null,target=actuallyVisible(old)?old:node.querySelector(':scope>summary');if(actuallyVisible(target)&&document.activeElement!==target){target.focus({preventScroll:true});const rect=target.getBoundingClientRect(),pane=list.getBoundingClientRect();if(rect.top<pane.top||rect.bottom>pane.bottom)target.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}}}else{const opened=openInlineStep(saved.record,saved.step,saved.originKey,{push:false,historyMeta:saved});if(rehydrate&&opened&&inlineJump){inlineJump.scroll=saved.scroll;inlineJump.offset=saved.offset}}
  if(rehydrate&&review.status(saved.record)){const visit=history.state?.inboxVisit,hash=location.hash||'#/home',record=saved.record,step=saved.step;cancelAnimationFrame(reviewFrame);reviewFrame=requestAnimationFrame(()=>{if(snapshot&&!closed&&(location.hash||'#/home')===hash&&history.state?.inboxVisit===visit&&inlineJump?.record===record&&inlineJump?.step===step&&projectInView(record))paint({refresh:true})})}}

 function sameInlineLeaf(a,b){return !!(a&&b&&a.record===b.record&&a.step===b.step)}
 // A local visit is a history entry, not simply its selected step. This
 // distinguishes A→B→A when history skips back to the original A. Older
 // entries without a local ID retain the prior record/step fallback.
 function sameInlineVisit(a,b){return sameInlineLeaf(a,b)&&a.localVisit===b.localVisit}
 function sameHashHistory(){let saved=history.state?.inlineStep;const r=getRoute(),changed=r.kind==='projects'&&r.filter==='changed';if(saved&&inlineMode()&&(!changed||validHistoricalInline(saved)))saved=ensureInlineHistoryVisit(saved);const different=inlineJump&&saved&&!sameInlineVisit(inlineJump,saved);if(inlineJump&&(!saved||!inlineMode()&&different)){closeInlineStep({toRoot:!saved});return true}if(saved&&inlineMode()&&(!inlineJump||different)){const sameLeaf=sameInlineLeaf(inlineJump,saved),wasOpenOverride=sameLeaf?inlineJump.wasOpen===true:undefined;/* A historical local Forward or distinct local selection changes the chosen content even when the hash/root visit stays the same. Native modal UI is not part of that entry. */if(changed){if(sourceDialog.open||pendingSourceIntent)closeInvalidSource();if(filterDialog.open)closeInvalidFilter()}if(inlineJump)retireInlineSelection({close:!sameLeaf});if(changed&&!validHistoricalInline(saved)){paint({refresh:true,historyMove:true});return true}const opened=openInlineStep(saved.record,saved.step,saved.originKey,{push:false,historyMeta:saved,wasOpenOverride});if(opened&&inlineJump){inlineJump.scroll=saved.scroll;inlineJump.offset=saved.offset}else if(changed)paint({refresh:true,historyMove:true});return true}return false}
 const onHistory=()=>{
  // After a real owner clear, visiting an old iframe-local history entry
  // must not restore its previous route or source metadata. Scrub only
  // that visited entry, not the browser's history or authorization state.
  if(!snapshot){if(hostBlocked&&(location.hash!=='#/home'||history.state!==null))history.replaceState(null,'','#/home');return}
  if(manualRead)manualRead.clearFocus=false;
  if((location.hash||'#/home')===lastHash&&currentVisit()===lastVisit){sameHashHistory();return;}manualRefreshAnchor=null;const next=getRoute();if(layout==='wide'&&detailRoute(routeOf(lastHash))&&!detailRoute(next)&&['home','projects'].includes(routeOf(listHash).kind)&&(location.hash||'#/home')!==listHash)history.replaceState({...history.state,listHash},'',listHash);paint({navigation:true,historyMove:true})};window.addEventListener('hashchange',onHistory);window.addEventListener('popstate',onHistory);
 // At desktop width, selecting the same row opens a contextual inspector;
 // the list and scroll position remain in place. Mobile retains native folds.
 document.addEventListener('click',e=>{
  if(!snapshot||e.defaultPrevented)return;const summary=e.target.closest('summary');const parent=summary?.parentElement;if(!parent?.matches('details[data-disclosure-key]')||e.target.closest('a,button,input,textarea,select,[contenteditable=true]'))return;const opening=!(motion.toggleState?motion.toggleState(parent):parent.open);if(opening){explicitDetailClose.delete(parent);if(!(layout==='wide'&&parent.hasAttribute('data-inspector-desktop')))materializeRow(parent)}else if(e.isTrusted&&evictableDetailBody(parent))explicitDetailClose.add(parent);if(!parent.matches('[data-inspector-desktop]'))return;if(layout!=='wide')return;e.preventDefault();e.stopImmediatePropagation();const href=parent.dataset.route;if(href===location.hash)goBack(routeBack(getRoute()));else navigate(href);
 },true);
 /* Source fallback is a view of one actual, current, authorized link. A
    harmless keyed reorder may retain it; a removed/replaced source or
    changed route must not leave the old address selectable in a modal. */
 function sourceLinkCurrent(link){return !!(link&&sourceAddress&&sourceHash===(location.hash||'#/home')&&sourcePane?.contains(link)&&actuallyVisible(link)&&link.getAttribute('href')===sourceAddress&&(!sourceReturnKey||link.dataset.uiKey===sourceReturnKey))}
 function sourceFeedback(message=''){const status=$('#source-feedback');status.textContent=message;status.hidden=!message}
 function sourceBusy(busy=false){const button=$('#source-copy');button.disabled=busy;if(busy)button.setAttribute('aria-busy','true');else button.removeAttribute('aria-busy')}
 function closeInvalidNative(dialog,origin){const outside=!document.hasFocus(),inhibit=outside&&origin?.isConnected,wasInert=origin?.inert;if(inhibit)origin.inert=true;try{dialog.close()}finally{if(inhibit)origin.inert=wasInert}}
 function closeInvalidSource(){const origin=sourcePreviousFocus;sourceAttempt++;resetSource();if(sourceDialog.open)closeInvalidNative(sourceDialog,origin)}
 function syncFilterCounts(){if(!filterDialog.open||!vm||closed)return;for(const choice of filterDialog.querySelectorAll('[data-state]')){const count=choice.querySelector('.choice-count'),next=String(filterCount(vm,query,choice.dataset.state));if(count&&count.textContent!==next)count.textContent=next}}
 function closeInvalidFilter(){const origin=filterPreviousFocus;filterPreviousFocus=null;filterRestore=false;$('#filter-choices').replaceChildren();if(filterDialog.open)closeInvalidNative(filterDialog,origin)}
 function resetSource(){clearPendingSource();sourcePreviousFocus=null;sourceCopyToken++;sourceCopyFocusMoved=false;sourceReturn=null;sourceReturnKey=null;sourceAddress=null;sourceHash=null;sourcePane=null;$('#source-url').value='';$('#source-name').textContent='';sourceBusy();sourceFeedback()}
 function currentSourceFallback(){if(!document.hasFocus())return;const target=sourcePane&&actuallyVisible(sourcePane)?sourcePane:detailRoute(getRoute())&&!inspectorShell.hidden?inspector:list;if(actuallyVisible(target))target.focus({preventScroll:true})}
 function validateSourceSheet(){if(!sourceDialog.open)return;if(!sourceLinkCurrent(sourceReturn)&&sourceReturnKey&&sourcePane){const replacement=findKey(sourcePane,sourceReturnKey);if(sourceLinkCurrent(replacement))sourceReturn=replacement;}if(sourceLinkCurrent(sourceReturn)){$('#source-name').textContent=sourceCaption(sourceReturn);return}const hadFocus=document.hasFocus(),fallback=sourcePane&&actuallyVisible(sourcePane)?sourcePane:detailRoute(getRoute())&&!inspectorShell.hidden?inspector:list;closeInvalidSource();if(hadFocus&&actuallyVisible(fallback))fallback.focus({preventScroll:true})}
 function sourceCaption(link){return link?.dataset.sourceLabel||link?.textContent||'Recorded source'}
 function showSource(url,label,link){if(!document.hasFocus()||!snapshot||closed||!actuallyVisible(link)||sourceDialog.open)return;sourceCopyToken++;sourceCopyFocusMoved=false;sourceReturn=link;sourceReturnKey=link.dataset.uiKey||null;sourceAddress=url;sourceHash=location.hash||'#/home';sourcePane=inspector.contains(link)?inspector:list.contains(link)?list:null;$('#source-name').textContent=label;$('#source-url').value=url;sourceBusy();sourceFeedback('Use Copy or Select to keep the exact address.');sourcePreviousFocus=document.activeElement;sourceDialog.showModal()}
 sourceDialog.onclose=()=>{if(sourceDialog.open)return;const link=sourceReturn,valid=sourceLinkCurrent(link);if(document.hasFocus()){if(valid){link.focus({preventScroll:true});const rect=link.getBoundingClientRect(),pane=sourcePane.getBoundingClientRect();if(rect.top<pane.top||rect.bottom>pane.bottom)link.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})}else if(link&&!closed&&snapshot)currentSourceFallback()}resetSource()};
 /* Native app iframes need not grant allow-forms. A method=dialog submit
    can be silently blocked by that sandbox (especially on touch, where
    Escape is unavailable), so close explicitly without a form submission. */
 $('#close-source').onclick=()=>sourceDialog.close();$('#close-filter').onclick=()=>filterDialog.close();
 function currentSourceCopy(token,address,started){return !closed&&!!snapshot&&sourceDialog.open&&token===sourceCopyToken&&started===epoch&&address===sourceAddress&&sourceLinkCurrent(sourceReturn)}
 function selectSource(){
  const f=$('#source-url'),length=f.value.length;
  f.focus({preventScroll:true});
  const selected=()=>{try{return length>0&&f.selectionStart===0&&f.selectionEnd===length&&document.activeElement===f}catch{return false}};
  try{f.select()}catch{}
  if(!selected())try{f.setSelectionRange(0,length)}catch{}
  sourceFeedback(selected()?'Address selected. Use your device’s Copy command.':'Couldn’t select automatically. Select the address manually, then copy it.')
 }
 function pendingSourceGesture(e){if(!sourceDialog.open||$('#source-copy').getAttribute('aria-busy')!=='true')return;if(e.type==='keydown'&&e.key==='Tab'||e.type==='pointerdown'&&!e.target.closest?.('#source-copy'))sourceCopyFocusMoved=true}
 document.addEventListener('keydown',pendingSourceGesture,true);document.addEventListener('pointerdown',pendingSourceGesture,true);
 $('#source-select').onclick=()=>{if(!sourceDialog.open||!sourceLinkCurrent(sourceReturn))return;sourceCopyToken++;sourceBusy();selectSource()};
 $('#source-copy').onclick=async()=>{
  if(!sourceDialog.open||!sourceLinkCurrent(sourceReturn))return;
  const address=sourceAddress,started=epoch,token=++sourceCopyToken;sourceCopyFocusMoved=false;sourceBusy(true);sourceFeedback('Copying address…');
  try{
   // The sandbox/host may deny clipboard permission. Only a genuine successful
   // Clipboard API promise may report Copied. Do not retry popup navigation or
   // use a deprecated clipboard bypass. Manual selection is always available.
   const clipboard=navigator.clipboard;if(typeof clipboard?.writeText!=='function')throw Error('Clipboard unavailable');
   const result=clipboard.writeText(address);if(typeof result?.then!=='function')throw Error('Clipboard unavailable');await result;
   if(currentSourceCopy(token,address,started)){sourceBusy();sourceFeedback('Address copied.')}
  }catch{if(currentSourceCopy(token,address,started)){
   const active=document.activeElement;sourceBusy();
   // A delayed rejection must not interrupt deliberate keyboard or touch
   // navigation to another modal control. The ordinary immediate fallback
   // still selects the exact address when the user has not moved focus.
   if(document.hasFocus()&&!sourceCopyFocusMoved&&(!active||active===document.body||active===sourceDialog||active===$('#source-copy')||active===$('#source-url')))selectSource();
   else sourceFeedback('Couldn’t copy. Use Select address to copy manually.')
  }}
 };
 function openSourceLink(link){
  if(!snapshot||closed||!actuallyVisible(link))return;
  if(samePendingSource(pendingSourceIntent,link))return;
  clearPendingSource();const url=link.getAttribute('href'),origin=location.hash||'#/home',started=epoch,attempt=++sourceAttempt,key=link.dataset.uiKey,pane=inspector.contains(link)?inspector:list,visit=history.state?.inboxVisit;
  const pending={attempt,link,url,origin,started,key,pane,visit};pendingSourceIntent=pending;
  const settle=()=>clearPendingSource(pending),fallback=()=>{if(pendingSourceIntent!==pending)return;const current=currentPendingSource(pending);if(current)showSource(url,sourceCaption(current),current)};
  if(!app?.getHostCapabilities?.()?.openLinks){fallback();settle();return}
  link.setAttribute('aria-busy','true');app.openLink({url}).then(r=>{if(r?.isError)fallback()}).catch(fallback).finally(settle)
 }
 // Native Apps SDK iframes need not allow popups. Desktop middle click is
 // another deliberate source-open gesture, not a bypass of the host.
 function sourceAuxClick(e){if(!e.isTrusted||e.button!==1||e.defaultPrevented)return;const link=e.target.closest?.('a.source-link');if(link){e.preventDefault();openSourceLink(link)}}
 document.addEventListener('auxclick',sourceAuxClick);
 document.addEventListener('click',e=>{
  if(e.defaultPrevented)return;const fieldButton=e.target.closest('button[data-field-toggle]');if(fieldButton&&snapshot){e.preventDefault();setFieldIntent(fieldButton);return}const inlineBack=e.target.closest('[data-inline-return]');if(inlineBack&&inlineJump){if(history.state?.inlineStep)history.back();else closeInlineStep();return}const toggleChanged=e.target.closest('#changed-search-toggle');if(toggleChanged){if(vm.changedSearchOpen){changedSearchOpen=false;setQuery('')}else changedSearchOpen=true;paint({refresh:true});if(changedSearchOpen)$('#query')?.focus();else{list.scrollTop=0;toggleChanged.focus({preventScroll:true})}return}const searchControl=e.target.closest('.search-action');if(searchControl&&snapshot){e.preventDefault();focusSearch();return}const reviewed=e.target.closest('.mark-latest-viewed');if(reviewed){const id=reviewed.dataset.reviewId;if(reviewed.closest('#inspector-body')&&wholeRecord(id)&&review.status(id))beginReview(id);return}const retry=e.target.closest('#retry-snapshot,#refresh-check');if(retry){refresh({force:true,manual:true});return}const filterButton=e.target.closest('#status-filter');if(filterButton){const options=filters.map(([id,label])=>`<button type="button" class="state-choice" data-state="${id}" aria-pressed="${id===filter}"><span>${html(label)}</span><span class="choice-count">${filterCount(vm,query,id)}</span>${id===filter?ico('CHECK'):''}</button>`).join('');$('#filter-choices').innerHTML=options;filterPreviousFocus=document.activeElement;filterRestore=true;filterDialog.showModal();filterDialog.querySelector('[aria-pressed=true]')?.focus();return}
  const showChanges=e.target.closest('#clear-changed-query');if(showChanges){setQuery('');changedSearchOpen=true;filter='changed';listHash='#/projects/changed';history.replaceState({...history.state,listHash},'',layout==='wide'&&detailRoute(getRoute())?location.hash:listHash);paint({refresh:true});list.scrollTop=0;$('#query')?.focus();return}
  const moreRecords=e.target.closest('button[data-match-record-more]');if(moreRecords){revealMoreRecords(moreRecords);return}
  const moreMatches=e.target.closest('button[data-match-more]');if(moreMatches){revealMoreMatches(moreMatches);return}
  const showAll=e.target.closest('#show-all-search-matches');if(showAll){if(filter==='changed'||!query.trim())return;filter='all';listHash='#/projects/all';history.replaceState({...history.state,listHash},'',layout==='wide'&&detailRoute(getRoute())?location.hash:listHash);paint({refresh:true});list.scrollTop=0;const first=list.querySelector('.match-primary');if(first?.dataset.uiKey)focusSearchTarget(first.dataset.uiKey);else list.focus({preventScroll:true});return}
  const clear=e.target.closest('#clear-search-results');if(clear){setQuery('');filter='all';listHash='#/projects/all';history.replaceState({...history.state,listHash},'',layout==='wide'&&detailRoute(getRoute())?location.hash:listHash);paint({refresh:true});list.scrollTop=0;$('#query')?.focus();return}
  const link=e.target.closest('a.source-link');if(link){e.preventDefault();openSourceLink(link);return}
  /* New destinations are canonical. Decode old inline history only when returning to an existing visit. */const internal=e.target.closest('a[href^="#/"]');if(internal&&snapshot){e.preventDefault();const href=internal.getAttribute('href');if(internal.hasAttribute('data-back'))goBack(href);else navigate(href,{selectedSearchKey:internal.hasAttribute('data-search-route')?internal.dataset.uiKey:null,focusStateList:internal.hasAttribute('data-state-index-link')});return}
 });
 filterDialog.onclick=e=>{const pick=e.target.closest('[data-state]');if(!pick)return;filter=validFilter(pick.dataset.state);if(filter==='changed'&&!query.trim())changedSearchOpen=false;listHash=`#/projects/${filter}`;history.replaceState({...history.state,listHash},'',layout==='wide'&&detailRoute(getRoute())?location.hash:listHash);filterDialog.close();paint({refresh:true})};
 filterDialog.onclose=()=>{if(filterDialog.open)return;const restore=filterRestore;filterRestore=false;filterPreviousFocus=null;if(restore&&document.hasFocus()&&snapshot&&listRoute().kind==='projects')$('#status-filter')?.focus({preventScroll:true})};
 document.addEventListener('input',e=>{if(e.target.id!=='query'||!vm)return;const changed=setQuery(e.target.value);if(changed){manualRefreshAnchor=null;clearPendingSource();sourceAttempt++}const saved=capturePane(list),r=getRoute();vm.requiredDetailKeys=requiredDetailKeys(changed?null:{list:saved},null);vm.requiredInlineStep=inlineJump||history.state?.inlineStep||null;vm.requiredRecords=new Set([...(changed?[]:saved.requiredRecords||[]),...(detailRoute(r)&&r.id?[r.id]:[]),...(inlineJump?.record?[inlineJump.record]:[])]);const markup=renderSearch();if(changed){saved.scroll=0;saved.anchor=null}motion.beforeRender({preserve:true});patchHTML(listBody,markup);lastList=markup;syncSelection(r);const selected=list.querySelector('[data-selected]');if(layout==='wide'&&selected)revealAncestors(selected,list,false);reader.refresh();restorePane(list,saved,{focus:true});materializeOpenRows();pruneLazyFactories();validateSourceSheet();motion.afterRender();if(changed)list.scrollTop=0;scheduleMeasure()});
 function skipToContent(target,pane){if(!target||!pane||pane.hidden||!target.getClientRects().length)return;const delta=target.getBoundingClientRect().top-pane.getBoundingClientRect().top;pane.scrollTop+=delta;target.focus({preventScroll:true})}
 document.querySelector('.skip').onclick=e=>{e.preventDefault();const right=detailRoute(getRoute())&&layout==='narrow';skipToContent(right?inspectorBody:listBody,right?inspector:list)};
 $('#skip-tasks').onclick=e=>{e.preventDefault();skipToContent($('#inbox-tasks'),list)};
 $('#skip-detail').onclick=e=>{e.preventDefault();skipToContent(inspectorBody,inspector)};
 list.addEventListener('scroll',()=>{updateFades(list);dockScrollState()},{passive:true});inspector.addEventListener('scroll',()=>{updateFades(inspector);dockScrollState()},{passive:true});document.addEventListener('inbox:reader-layout',scheduleMeasure);function onToggle(event){const d=event.target;if(d.matches?.('.field-disclosure'))syncFieldOpener(d);if(inlineJump&&!d.open&&d.matches?.('details[data-disclosure-key]')){const active=inlineStepNode(inlineJump.record,inlineJump.step),exact=d===active.node||d===active.row,ancestor=!!active.node&&d!==active.node&&d!==active.row&&d.contains(active.node);if(exact||ancestor){if(ancestor)inlineJump.closedByKey=d.dataset.disclosureKey;if(history.state?.inlineStep)history.back();else closeInlineStep()}}if(d.matches?.('details[data-disclosure-key]')&&!d.open&&list.contains(d)&&layout==='narrow'&&vm?.mobileFocus!==mobileFocusForLayout()){cancelAnimationFrame(reviewFrame);reviewFrame=requestAnimationFrame(()=>{if(snapshot&&!closed)paint({refresh:true})})}if(d.matches?.('details[data-disclosure-key]')&&!d.open)reclaimExplicitDetailBody(d);if(d.matches?.('details[data-disclosure-key]')&&d.open&&d.querySelector(':scope > [data-lazy-body]')&&!(layout==='wide'&&d.hasAttribute('data-inspector-desktop'))&&structurallyVisible(d)&&!d.hasAttribute('data-motion-closing')){materializeRow(d);/* Native toggle notifications can arrive after a font-only paint. The authoritative paint already owns cancellation; a disclosure refresh must not cancel its still-pending visible reading/focus anchor. Trusted user gestures invalidate it separately. */reader.refresh({preserveAnchor:true})}if(d.matches?.('details[data-disclosure-key]')&&!d.open&&list.contains(d)&&layout==='narrow'&&listRoute().filter==='changed'){const rows=d.matches('details.work-entry')?[d]:[...d.querySelectorAll('details.work-entry[data-project-id]')];let released=false;for(const row of rows)released=reviewHolds.delete(row.dataset.projectId)||released;if(released){cancelAnimationFrame(reviewFrame);reviewFrame=requestAnimationFrame(()=>{if(snapshot&&!closed)paint({refresh:true})})}}scheduleMeasure()}document.addEventListener('toggle',onToggle,true);
 let resizePending=0,hostFontReflow=null;
 function beforeHostFontReflow(){if(!snapshot||closed)return;cancelMovedAnchor(list);cancelMovedAnchor(inspector);hostFontReflow={hash:location.hash||'#/home',direct:detailRoute(getRoute())&&!inspectorShell.hidden};reader.beforeHostFontReflow()}
 function hostContextChanged(){if(!snapshot||closed)return;cancelAnimationFrame(resizePending);resizePending=requestAnimationFrame(()=>{const pending=hostFontReflow;hostFontReflow=null;if(!snapshot||closed)return;const reflow=!!pending&&pending.hash===(location.hash||'#/home'),old=layout,oldFocus=vm?.mobileFocus,oldGlance=vm?.capacityGlanceCompact;setLayout();if(old!==layout||oldFocus!==mobileFocusForLayout()||oldGlance!==capacityGlanceCompact()){
  // Only a font-induced switch in the same direct inspector is eligible.
  // Parent paint/restore still owns layout/navigation; the reader's exact
  // source-node/pane/route/window checks decide whether any character anchor
  // survives. Inline→inspector, hidden panes and actual viewport resize do not.
  paint({refresh:true,fontReflow:reflow&&(old===layout||pending.direct&&detailRoute(getRoute()))});
 }else{renderBottomDock();placeBackTrack(getRoute());fitBackCaption();reader.refresh({preserveAnchor:reflow,fontReflow:reflow});scheduleMeasure()}})}window.visualViewport?.addEventListener('resize',hostContextChanged,{passive:true});window.addEventListener('resize',hostContextChanged,{passive:true});
 function clearPrivate(title,body,{denied=false,nextRevision=-1}={}){
  clearPhoneFocus();
  placeChrome(false);const rail=$('#route-rail');if(dock.parentNode!==toolbar)toolbar.prepend(dock);if(searchAction.parentNode!==toolbar)toolbar.append(searchAction);rail.hidden=true;workspace.removeAttribute('data-back-track');
  backCaptionFits=new WeakMap();
  // The actual authorization clear runs on every denied/empty response.
  // Only an already-cleared, identical public panel may keep its DOM/focus.
  const keepPanel=snapshot===null&&vm===null&&revision===nextRevision&&clearedPanel?.title===title&&clearedPanel.body===body&&clearedPanel.denied===denied&&listBody.childElementCount===1&&listBody.firstElementChild===clearedPanel.node;
  const retryInterest=keepPanel&&manualRead?.button===clearedPanel.node.querySelector('#retry-snapshot')?manualRead:null;
  // On first denial only a deliberate, still-current manual focused control
  // may hand its focus to the generic Retry. Keep no private route or node.
  const active=document.activeElement,focusRetry=denied&&!keepPanel&&manualRead?.focus&&manualRead.clearFocus&&manualRead.clearVisit===history.state?.inboxVisit&&manualRead.route===(location.hash||'#/home')&&manualRead.button===manualControl()&&document.hasFocus()&&(!active||active===document.body||active===manualRead.button);
  inlineRestore=null;inlineOpenIntent=null;manualRead=retryInterest;evidenceClock=null;unavailablePanel=null;connectionWarning='';cancelMovedAnchor(list);cancelMovedAnchor(inspector);inlineJump=null;changedSearchOpen=false;lastContentFocus=null;manualRefreshAnchor=null;
  epoch++;loading=null;sourceAttempt++;cancelAnimationFrame(reviewFrame);review.clear();reviewVisits.clear();reviewHolds.clear();reviewIntents.clear();lazyFactories.clear();materialized.clear();motion.beforeRender();views.clear();mobileOpen.clear();closeInvalidSource();closeInvalidFilter();snapshot=null;vm=null;revision=nextRevision;temporal='';query='';searchFoldSerial=0;searchFoldToken=0;searchReveals.clear();searchRecordReveals.clear();searchFoldStates.clear();filter='all';listHash='#/home';lastHash='';lastVisit=null;lastList='';lastInspector='';lastHeader='';lastSearchAction='';history.replaceState(null,'','#/home');document.title=denied?'Access required: Inbox':'Inbox';workspace.dataset.view='list';toolbar.hidden=true;renderBottomDock();$('#skip-tasks').hidden=true;$('#skip-detail').hidden=true;dock.replaceChildren();searchAction.replaceChildren();inspectorBody.replaceChildren();inspectorNav.replaceChildren();lastInspectorNav='';inspectorShell.hidden=true;list.hidden=false;if(!keepPanel){listBody.innerHTML=errorPanel(title,body);list.scrollTop=0;clearedPanel={title,body,denied,node:listBody.firstElementChild}}reader.refresh();reportBanner(denied?'Access was denied. Private project and resource data have been cleared.':'');
  if(focusRetry&&document.hasFocus()&&(!document.activeElement||document.activeElement===document.body))$('#retry-snapshot')?.focus({preventScroll:true});
 }
 // A saved observation ages with elapsed session time even if a read stalls
 // or fails. Backward wall-clock edits cannot make the same old observation
 // current; a genuinely newer source observation may reconcile that floor.
 function evidenceNow(value,token){const wall=Date.now(),mono=performance.now(),source=Date.parse(value.observedAt),prior=evidenceClock;const retain=prior&&token>=prior.revision&&source<=prior.source;const now=Math.max(wall,source,retain?prior.now+Math.max(0,mono-prior.mono):-Infinity);evidenceClock={revision:token,source,now,mono};return now}
 function ageCurrentSnapshot({announce=true}={}){if(!snapshot||closed)return false;const next=attachReview(createViewModel(snapshot,evidenceNow(snapshot,revision))),key=next.temporalKey();if(key===temporal)return false;vm=next;temporal=key;paint({refresh:true});if(announce){if(manualRead)reportManualPending();else if(!manualBannerTimer)reportSavedStatus()}return true}
 function revoke(){hostBlocked=true;clearPrivate('Access required','Your private Inbox is no longer available. Sign in as the owner. Inbox retries automatically, or choose Try again.',{denied:true})}
 /* Only the completed, current-mount serverTools read supplies owner records.
    Host tool results are notification hints rather than authorization or data. */
 function denied(result){
  const codes=[result?.status,result?.statusCode,result?.code,result?.error?.code,result?.error?.status,result?.data?.status,result?.error?.data?.status,result?.structuredContent?.status,result?.structuredContent?.code,result?.response?.status];
  if(codes.some(v=>v===401||v===403))return true;
  const message=String(result?.message??result?.content?.find(c=>c.type==='text')?.text??'');
  return /^(?:Only the verified dashboard owner can access this snapshot\.|(?:HTTP\s+)?(?:401(?:\s+Unauthorized)?|403(?:\s+Forbidden)?))$/i.test(message.trim())||/(?:^|:\s*)(?:Only the verified dashboard owner can access this snapshot\.|HTTP\s+(?:401(?:\s+Unauthorized)?|403(?:\s+Forbidden)?))$/i.test(message.trim());
 }
 function receive(result){
  if(closed)return;if(result?.isError){if(denied(result)){revoke();return}throw Error('Read failed')}
  const incoming=result?.structuredContent;
  if(!incoming||!Number.isSafeInteger(incoming.revision)||incoming.revision<0||!Object.hasOwn(incoming,'snapshot')||Object.keys(incoming).some(k=>k!=='revision'&&k!=='snapshot')||(incoming.revision===0)!==(incoming.snapshot===null))throw Error('Invalid read envelope');
  if(incoming.revision<revision)return 'older';
  if(incoming.snapshot===null){hostBlocked=false;clearPrivate('No snapshot yet','Inbox will show work when the first verified update is saved.',{nextRevision:0});return}
  validSnapshot(incoming.snapshot);
  if(snapshot&&incoming.revision===revision&&!sameCanonicalSnapshot(snapshot,incoming.snapshot))throw Error('Inconsistent saved revision');
  hostBlocked=false;clearedPanel=null;unavailablePanel=null;const next=attachReview(createViewModel(incoming.snapshot,evidenceNow(incoming.snapshot,incoming.revision))),nextTemporal=next.temporalKey(),newRevision=!snapshot||incoming.revision!==revision;
  if(!snapshot||incoming.revision!==revision||temporal!==nextTemporal){const first=!snapshot;revision=incoming.revision;snapshot=incoming.snapshot;vm=next;temporal=nextTemporal;paint({refresh:!first,forceFocus:false});if(newRevision){for(const records of searchReveals.values())for(const id of records.keys())if(!vm.byId.has(id))records.delete(id);for(const context of searchRecordReveals.values())for(const id of context.get('rows')||[])if(!vm.byId.has(id))context.get('rows').delete(id);for(const [key,id] of materialized)if(id!==null&&!vm.byId.has(id))materialized.delete(key);for(const id of reviewVisits.keys())if(!vm.byId.has(id))reviewVisits.delete(id);for(const id of reviewHolds)if(!vm.byId.has(id))reviewHolds.delete(id)}}else{vm=next;temporal=nextTemporal}
  // Cross-view local storage revocation is not an authoritative snapshot
  // change. Only a genuine successful owner read (even at the same CAS
  // revision) may establish a session-only baseline after that revocation.
  if(newRevision||review.needsAuthorizedBaseline()){if(manualRefreshAnchor)manualRefreshAnchor.targetRevision=revision;review.accept(incoming.snapshot,revision,{direct:true})}
  connectionWarning='';reportSavedStatus();return newRevision?'updated':'unchanged';
 }
 async function refresh({force=false,manual=false}={}){
  if(force&&!manual)ready=true;if(!ready||closed)return;
  if(!force&&app?.getHostContext?.()?.platform!=='mobile'&&document.hidden)return;
  if(manual)joinManualRead();ageCurrentSnapshot();if(loading||!force&&lastReadStart!==null&&performance.now()-lastReadStart<30000)return;
  const lease=loading={},fromEpoch=epoch;lastReadStart=performance.now();
  try{
   // The pinned official bridge can proxy this read on older hosts even when its optional serverTools hint is absent.
   if(typeof app.callServerTool!=='function')throw Error('Server tool reads unavailable');
   const result=await app.callServerTool({name:'read_work_snapshot',arguments:{}});
   if(!closed&&fromEpoch===epoch&&loading===lease){const outcome=receive(result);if(!closed&&fromEpoch===epoch)reportManualRead(outcome)}
  }catch(error){if(closed||fromEpoch!==epoch||loading!==lease)return;if(denied(error)){revoke();return}if(snapshot){ageCurrentSnapshot({announce:false});connectionWarning='refresh';reportSavedStatus()}else if(hostBlocked){reportBanner('Access required. A fresh owner read is needed.')}else showUnavailable()}
  finally{if(!closed&&(loading===lease||!loading&&epoch===fromEpoch+1)){loading=null;const interest=manualRead;manualRead=null;const b=manualControl();if(b){b.disabled=false;b.removeAttribute('aria-busy');const active=document.activeElement;if(document.hasFocus()&&interest?.focus&&interest.route===(location.hash||'#/home')&&(active===document.body||!active||active===interest.button||active===b))b.focus({preventScroll:true})}if(manualRefreshAnchor&&!manualRefreshAnchor.targetRevision)manualRefreshAnchor=null}}
 }
 app.ontoolresult=result=>{if(closed)return;if(result?.isError&&denied(result)){revoke();return}if(ready&&!hostBlocked)refresh()};
 const visible=()=>{if(!document.hidden||app?.getHostContext?.()?.platform==='mobile')refresh()};const timer=setInterval(()=>refresh(),60000);document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);window.addEventListener('pageshow',visible);
 return {refresh,hostContextChanged,beforeHostFontReflow,teardown(){phoneDialog.removeEventListener('keydown',containDialogTab);clearPhoneFocus();for(const engine of phoneFocus)engine.teardown();cancelAnimationFrame(dockMeasureFrame);clearTimeout(dockLabelTimer);for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])bottomShell.removeEventListener(type,dockPointer);bottomShell.removeEventListener('click',dockClick);dockObserver?.disconnect();bottomDock.hidden=true;workspace.removeAttribute('data-bottom-dock');document.removeEventListener('keydown',fieldEscape);backCaptionFits=new WeakMap();inlineRestore=null;inlineOpenIntent=null;for(const event of inlineIntentEvents)document.removeEventListener(event,cancelInlineRestore,true);manualRead=null;evidenceClock=null;connectionWarning='';reportBanner('');document.removeEventListener('pointerdown',cancelMovedHeader,true);document.removeEventListener('keydown',cancelMovedHeader,true);for(const pane of [list,inspector]){cancelMovedAnchor(pane);for(const event of ['pointerdown','wheel','touchstart','keydown'])pane.removeEventListener(event,cancelMovedGesture,true)}backdropEvents?.abort();clearPendingSource();document.removeEventListener('auxclick',sourceAuxClick);document.removeEventListener('pointerdown',cancelPendingSourceIntent,true);document.removeEventListener('keydown',cancelPendingSourceIntent,true);document.removeEventListener('wheel',cancelPendingSourceIntent,true);sourceDialog.removeEventListener('keydown',containDialogTab);filterDialog.removeEventListener('keydown',containDialogTab);closed=true;epoch++;inlineJump=null;lastContentFocus=null;manualRefreshAnchor=null;document.removeEventListener('focusin',rememberContentFocus);for(const pane of [list,inspector]){pane.removeEventListener('pointerdown',cancelManualAnchor);pane.removeEventListener('wheel',cancelManualAnchor)}clearInterval(timer);cancelAnimationFrame(frame);cancelAnimationFrame(resizePending);motion.teardown();reader.teardown();document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible);window.removeEventListener('pageshow',visible);window.visualViewport?.removeEventListener('resize',hostContextChanged);window.removeEventListener('resize',hostContextChanged);window.removeEventListener('hashchange',onHistory);window.removeEventListener('popstate',onHistory);document.removeEventListener('inbox:reader-layout',scheduleMeasure);document.removeEventListener('toggle',onToggle,true);cancelAnimationFrame(reviewFrame);review.teardown();reviewVisits.clear();reviewHolds.clear();reviewIntents.clear();searchReveals.clear();searchRecordReveals.clear();searchFoldStates.clear();lazyFactories.clear();materialized.clear();closeInvalidSource();closeInvalidFilter();snapshot=null;vm=null;clearedPanel=null;unavailablePanel=null;views.clear();mobileOpen.clear();lastVisit=null;lastList='';lastInspector='';lastHeader='';lastSearchAction='';resetSource();$('#filter-choices').replaceChildren();listBody.replaceChildren();inspectorBody.replaceChildren();inspectorNav.replaceChildren();inspectorShell.hidden=true;dock.replaceChildren();if(dock.parentNode!==toolbar)toolbar.prepend(dock);if(searchAction.parentNode!==toolbar)toolbar.append(searchAction);$('#route-rail').hidden=true;workspace.removeAttribute('data-back-track');searchAction.replaceChildren();toolbar.hidden=true;$('#skip-tasks').hidden=true;$('#skip-detail').hidden=true;history.replaceState(null,'','#/home');document.title='Inbox'}};
}
