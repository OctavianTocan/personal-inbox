import {html,ico,keyAttr,preserveAttr,disclosureAttr,prose,timeTag,sourceLink,mark} from './ui.js';
import {projectHref,taskHref,stepHref,workerHref,titleOf,human,ended,firstSentence} from './view-model.js';

const count=(n,singular,plural=singular+'s')=>n+' '+(n===1?singular:plural);
const link=(href,text,key,cls='field-link')=>`<a class="${cls}" href="${html(href)}" ${keyAttr(key)}><span>${html(text)}</span>${ico('CHEVRON_RIGHT')}</a>`;
const text=(name,body)=>body?`<p class="${name}">${html(body)}</p>`:'';
const time=(label,iso,vm)=>iso?`<span class="field-timed">${html(label)} ${timeTag(iso,vm)}</span>`:'';
function decision(vm,{p,a},primary=false){
 const key='task:'+p.id+':'+a.key,name=a.guidance?.action||a.message;
 return `<article class="field-request${primary?' primary':''}" ${preserveAttr('field:'+key)}><h3>${compactRow(taskHref(p,a),name,`${html(a.type)} <span class="field-mid-dot">·</span> ${html(titleOf(p))}`,key+':summary',{p,depth:1,cls:'field-request-row'})}</h3></article>`;
}
function compactRow(href,name,meta,key,{p,cls='field-tree-row',depth=2,icon=null}={}){
 const picture=p?mark(p):icon?ico(icon):ico('CHEVRON_RIGHT');
 return `<a class="${cls} field-tree-action" data-tree-depth="${depth}" href="${html(href)}" ${keyAttr(key)}><span class="field-tree-mark" aria-hidden="true">${picture}</span><span class="field-tree-identity"><strong class="field-tree-name" data-tree-label>${html(name)}</strong>${meta?`<span class="field-tree-meta">${meta}</span>`:''}</span><span class="field-tree-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span></a>`;
}
function handoffList(vm,groups){
 // The verified graph establishes a connected family, not a fictional parent.
 // Use its actual representative, and make each separate pending handoff a leaf.
 const families=vm.field.families(),byFamily=new Map(families.flatMap(g=>g.members.map(r=>[r.p.id,g])));
 const leaf=({p,a},depth,groupSize=null)=>`<li class="field-handoff field-branch-node" data-tree-depth="${depth}"${groupSize?` data-handoff-group-size="${groupSize}"`:''}>${compactRow(taskHref(p,a),titleOf(p),`${html(a.type)} <span class="field-mid-dot">·</span> ${time('Ended',a.at,vm)}`,'task:'+p.id+':'+a.key+':summary',{p,depth,cls:'field-handoff-row'})}</li>`;
 return `<ul class="field-handoff-list field-branch" data-tree-depth="1">${groups.map(group=>{
  if(group.length===1)return leaf(group[0],1,1);
  const family=byFamily.get(group[0].p.id),representative=family?.head?.p||group[0].p,head=group.find(x=>x.p.id===representative.id),children=group.filter(x=>x!==head);
  const parent=head?compactRow(taskHref(head.p,head.a),titleOf(head.p),`${html(head.a.type)} <span class="field-mid-dot">·</span> ${time('Ended',head.a.at,vm)}`,'task:'+head.p.id+':'+head.a.key+':summary',{p:head.p,depth:1,cls:'field-handoff-row'}):compactRow(projectHref(representative),titleOf(representative),html(count(group.length,'linked handoff')),'handoff:family:'+representative.id,{p:representative,depth:1,cls:'field-handoff-parent'});
  return `<li class="field-handoff-family field-branch-node" data-tree-depth="1" data-handoff-group-size="${group.length}">${parent}<ul class="field-branch field-handoff-children" data-tree-depth="2" aria-label="${html(count(children.length,'linked handoff'))}">${children.map(x=>leaf(x,2)).join('')}</ul></li>`;
 }).join('')}</ul>`;
}
export function fieldRequests(vm,{fold,lazy}){
 const {requests,handoffs,handoffGroups}=vm.field;
 const heading='<h2 id="inbox-tasks-title">For you</h2>';
 const openHandoffs=()=>handoffList(vm,handoffGroups);
 if(!requests.length){
  const body=handoffs.length?`<details class="group-more field-idle-handoffs" data-tree-root data-tree-depth="0" ${disclosureAttr('field:handoffs')}><summary ${keyAttr('field:handoffs:summary')}><span class="field-idle-copy">${heading}<span class="visually-hidden">No decisions waiting.</span><span class="field-handoff-total">${count(handoffs.length,'handoff')} to review</span></span>${ico('CHEVRON_RIGHT')}</summary><div class="more-body" data-lazy-body="field:handoffs" ${preserveAttr('field:handoffs:body')}>${lazy(vm,'field:handoffs',null,openHandoffs)}</div></details>`:`<div class="field-section-heading field-idle-copy">${heading}<span>Nothing needs you.</span></div>`;
  return `<section class="field-attention field-attention-idle" id="inbox-tasks" tabindex="-1" aria-labelledby="inbox-tasks-title" ${preserveAttr('home:tasks')}>${body}</section>`;
 }
 return `<section class="field-attention" id="inbox-tasks" tabindex="-1" aria-labelledby="inbox-tasks-title" ${preserveAttr('home:tasks')}><div class="field-section-heading">${heading}<span>${count(requests.length,'open request')}</span></div>
 ${decision(vm,requests[0],true)}
 ${requests.length>1?fold(vm,'field:other-requests',count(requests.length-1,'more request'),()=>requests.slice(1).map(x=>decision(vm,x)).join('')):''}
 ${handoffs.length?fold(vm,'field:handoffs',count(handoffs.length,'handoff')+' to review',openHandoffs):''}</section>`;
}
function peek(vm,r,key,helpers){
 const {p,fact,who,projectSource}=r,owner=fact.scopeKind==='worker'?fact.worker:null,step=fact.scopeKind==='step'?fact.step:null,kind=p.kind==='thread'?'thread':'project';
 const sub=step?compactRow(stepHref(p,step),'Step: '+step.title,'',key+':peek-step',{icon:'CHECKLIST',depth:2,cls:'field-peek-row'}):owner?.identity?compactRow(workerHref(p,owner),'Worker: '+human(owner.name),'',key+':peek-worker',{icon:'PERSON',depth:2,cls:'field-peek-row'}):'';
 const source=projectSource?`<a class="source-link field-source-row field-tree-action" data-tree-depth="2" data-source-label="${html(projectSource.label)}" ${keyAttr(key+':peek-source:'+projectSource.url)} href="${html(projectSource.url)}" target="_blank" rel="noopener noreferrer"><span class="field-tree-mark" aria-hidden="true">${ico('LINK')}</span><span class="field-tree-identity"><strong class="field-tree-name" data-tree-label>${html(projectSource.label)}</strong><span class="field-tree-meta">Recorded source</span></span><span class="field-tree-chevron" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span></a>`:text('field-meta',kind==='thread'?'Thread source not recorded.':'Project source not recorded.');
 const changes=helpers.change?.(p)||'',factLabel=fact.kind==='recorded-blocker'?'Recorded blocker':fact.kind==='outcome'?'Recorded outcome':null;
 return `<div class="field-peek field-branch" data-tree-depth="2"><div class="field-record-facts">${factLabel?text('field-fact-kind',factLabel):''}${fact.text?prose(fact.text,'field-reading field-excerpt',key+':primary-fact'):text('field-quiet','No further work detail recorded.')}${fact.time?`<p class="field-meta field-evidence-time">${time(fact.timeLabel,fact.time,vm)}</p>`:''}${who?`<p class="field-peek-credit field-meta">${html(who.prefix+human(who.name))}</p>`:''}</div>${sub?`<div class="field-branch-node">${sub}</div>`:''}<div class="field-branch-node">${source}</div>${changes?`<div class="field-branch-node field-peek-changes">${changes}</div>`:''}<div class="field-branch-node">${compactRow(projectHref(p),'Open '+kind+' details','',key+':open',{icon:'VIEW_AGENDA',depth:2,cls:'field-link field-full'})}</div></div>`;
}
function changeCue(change){if(!change)return '';if(change.kind==='new')return 'New';const pieces=[change.steps?.length?count(change.steps.length,'step'):'',change.agents?.length?count(change.agents.length,'agent'):''].filter(Boolean);return pieces.length?'Changed · '+pieces.join(', '):'Changed'}
function row(vm,r,helpers,context){
 const {p,fact}=r,key='work:'+p.id,name=titleOf(p),headingId='field-'+encodeURIComponent(p.id),change=vm.review?.status(p.id);
 const status=r.label==='Working'?'Active':r.label;
 const meta=[status].filter(Boolean);
 const content=`<span class="field-mark">${mark(p)}</span><span class="field-identity"><strong class="field-title">${html(name)}</strong> <span class="field-meta field-identity-meta"><span class="field-state-label">${html(meta[0])}</span>${change?` <span class="field-change-cue">${html(changeCue(change))}</span>`:''}</span></span><span class="field-arrow" aria-hidden="true">${ico('CHEVRON_RIGHT')}</span>`;
 const foldId=headingId+'-peek';
 const title=helpers.wide?`<h3><a class="field-opener" href="${html(projectHref(p))}" ${keyAttr(key+':summary')} data-field-route="${html(p.id)}" data-tree-depth="1">${content}</a></h3>`:
 `<h3><button type="button" class="field-opener" data-field-toggle="${html(foldId)}" data-tree-depth="1" aria-expanded="false" aria-controls="${html(foldId)}" ${keyAttr(key+':summary')} data-motion-pressable>${content}</button></h3>`;
 const disclosure=helpers.wide?'':`<details id="${html(foldId)}" class="work-entry field-disclosure ${html(r.state)}" ${disclosureAttr(key)} data-project-id="${html(p.id)}"><summary hidden aria-hidden="true" tabindex="-1">${html(name)}</summary><div class="open-entry field-peek-body" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${helpers.lazy(vm,key,p.id,()=>peek(vm,r,key,helpers))}</div></details>`;
 return `<article class="field-record" data-field-record="${html(p.id)}" data-field-state="${html(r.state)}" data-project-id="${html(p.id)}" ${preserveAttr('field-record:'+p.id)}>${title}${disclosure}</article>`;
}
function group(vm,g,h,context){
 const key=context+':group:'+g.key,others=g.members.filter(x=>x!==g.head),present=others.filter(r=>!ended(r.p)),terminal=others.filter(r=>ended(r.p));
 const secondary=(r)=>`<li class="field-member field-branch-node" data-tree-depth="2">${compactRow(projectHref(r.p),titleOf(r.p),`${html(r.label==='Working'?'Active':r.label)}`,'field:member:'+r.p.id,{p:r.p,depth:2,cls:'field-member-row'})}</li>`;
 const suffix=terminal.length?(g.section==='finished'?'other finished thread':'finished linked thread'):'';
 const first=present.slice(0,3),more=present.slice(3);
 const branch=others.length?`<div class="field-family field-branch" data-tree-depth="2"><p class="field-family-label">${count(others.length,'linked thread')}</p><ul>${first.map(secondary).join('')}${more.length?`<li class="field-branch-node">${h.fold(vm,key+':members',count(more.length,'more linked thread'),()=>`<ul class="field-branch" data-tree-depth="3">${more.map(secondary).join('')}</ul>`)}</li>`:''}${terminal.length?`<li class="field-branch-node">${h.fold(vm,key+':ended',count(terminal.length,suffix),()=>`<ul class="field-branch" data-tree-depth="3">${terminal.map(secondary).join('')}</ul>`)}</li>`:''}</ul></div>`:'';
 return `<li class="field-group" data-family-size="${g.members.length}" ${preserveAttr(key)}>${row(vm,g.head,h,context)}${branch}</li>`;
}
function pages(vm,groups,h,key,limit){
 const head=groups.slice(0,limit),tail=groups.slice(limit);
 return `<ul class="field-index">${head.map(g=>group(vm,g,h,key)).join('')}</ul>${tail.length?h.fold(vm,key+':more:'+tail[0].key,count(tail.length,'more work group'),()=>pages(vm,tail,h,key,16),{force:tail.some(g=>g.members.some(r=>vm.requiredRecords?.has(r.p.id)))}):''}`;
}
export function fieldIndex(vm,h,rows=vm.snapshot.projects){
 const sections=vm.field.sections(rows);
 if(!sections.length)return '<p class="field-quiet">No work recorded yet.</p>';
 return sections.map(s=>{
  const key=(h.context||'shelf')+':'+s.id,open=h.filtered||s.id!=='finished'&&s.id!=='planned'||sections.every(x=>['finished','planned'].includes(x.id))&&s.id==='planned';
  const unit=s.id==='finished'&&s.elsewhere.length?count(s.qualified+s.elsewhere.length,'finished record'):s.countLabel;
  const elsewhere=s.id==='finished'&&s.elsewhere.length?`<p class="field-quiet">${count(s.qualified,'finished record')} here; ${s.elsewhere.length} in other groups.</p>${s.elsewhere.map(x=>link(projectHref(x.record.p),titleOf(x.record.p)+' · '+x.record.label,'finished:elsewhere:'+x.record.p.id)).join('')}`:'';
  return `<details class="lane field-shelf ${s.id}" data-tree-root data-tree-depth="0" ${disclosureAttr(key)} ${open?'open':''}><summary ${keyAttr(key+':summary')} data-tree-depth="0"><h2>${html(s.label)}</h2><span class="field-count">${html(unit)}</span>${ico('CHEVRON_RIGHT')}</summary><div class="field-shelf-body" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${h.lazy(vm,key,null,()=>pages(vm,s.groups,h,key,s.id==='stalled'?1:8)+elsewhere,open||s.members.some(r=>vm.requiredRecords?.has(r.p.id)))}</div></details>`;
 }).join('');
}
