import {encodeWorkerToken} from "./worker-route.js";
/* Native Inbox inspector. The same read-only projection is used in the
   right-hand desktop pane and the focused phone view, or inline without
   repeating the row identity. Every link/observation comes from the snapshot. */
import { cleanAction, ended, evidenceLabel, firstSentence, human, milestoneIcon, milestoneLabels, numeric, owned, platformLabel, projectHref, roleLabel, stateLabels, stepHref, taskHref, workerHref, titleOf, uniqueProse, workerTerminal } from './view-model.js';
import { disclosureAttr, html, ico, keyAttr, mark, preserveAttr, prose, proseAttr, sourceLink, timeTag } from './ui.js';

const plural=(n,s,p=s+'s')=>`${n} ${n===1?s:p}`;
const norm=v=>String(v??'').trim().toLowerCase().replace(/\s+/g,' ').replace(/[.!?]+$/,'');
const uniqueFrom=(excluded,...values)=>uniqueProse(...values).filter(v=>!excluded.map(norm).includes(norm(v)));
const timePair=(label,iso,vm,full=true)=>iso?`<span class="dv-time"><span>${html(label)}</span>${timeTag(iso,vm,full)}</span>`:'';
const stateTone=s=>s==='running'||s==='active'?'current':['waiting','planned','starting','idle','stale','unverified'].includes(s)?'quiet':['failed','stalled','blocked','blocked-at-end'].includes(s)?'caution':'ended';
const stateText=(s,label)=>`<span class="dv-status ${stateTone(s)}">${html(label)}</span>`;
const navRow=(href,key,label,meta='',icon='CHEVRON_RIGHT')=>`<a class="dv-nav" href="${html(href)}" ${keyAttr(key)} ${preserveAttr(key)}><span class="dv-nav-copy"><strong>${html(label)}</strong>${meta?`<small>${html(meta)}</small>`:''}</span>${ico(icon)}</a>`;
const linked=(l,key)=>sourceLink(l,key,'dv-source');
function links(links,key,exclude=new Set()){
  const records=[],seen=new Set(exclude);for(const l of links??[]){if(!l?.url||seen.has(l.url))continue;records.push(l);seen.add(l.url)}
  // The actual URL identifies a source within its scope; array order is not identity.
  return records.length?`<div class="dv-links">${records.map(l=>linked(l,key+':'+l.url)).join('')}</div>`:'';
}
function chapter(label,content,key,extra=''){
  return content?`<section class="dv-chapter" ${preserveAttr(key)}><h3>${html(label)}${extra}</h3>${content}</section>`:'';
}
// Source-derived nested bodies are registered with the host's lazy map.
// Force only genuinely selected/visible body context; a closed summary focus
// need not generate its unseen prose. Stable keys still identify exact sources.
function detailRequired(vm,key){return (vm.requiredDetailKeys||[]).some(id=>id===key||id.startsWith(key+':'));}
function detailBodyRequired(vm,key){return (vm.requiredDetailKeys||[]).some(id=>id===key||id.startsWith(key+':')&&id!==key+':toggle');}
function detailLazy(vm,projectId,key,factory,force=false){return vm.lazyContents?vm.lazyContents(key,projectId,factory,force||detailBodyRequired(vm,key)):factory();}
function detailLazyAttrs(vm,key){return vm.lazyContents?` data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}`:'';}
function stepRowKey(key,m){return key+':step:'+m.id;}
function workerRowKey(key,w){return key+':worker:'+(w.identity||`${w.platform}:${w.machine}:${w.name}:${w.role}`);}
function inlineStepRequired(vm,p,m){return vm.requiredInlineStep?.record===p.id&&vm.requiredInlineStep?.step===m.id;}
function groupNeeds(vm,keys){return keys.some(k=>vm.lazyHas?.(k)||detailRequired(vm,k));}

function detailLazyDisclosure(vm,projectId,key,label,factory,{open=false,className='',count=null,force=false,meta='',stepIds=null}={}){
  const copy=`<span>${html(label)}${count!==null?` <small>${numeric(count,0)}</small>`:''}</span>`;
  return `<details class="dv-disclosure tree-more ${html(className)}" ${disclosureAttr(key)}${stepIds?` data-lazy-step-ids="${html(JSON.stringify(stepIds))}"`:''}${open?' open':''}><summary class="dv-more" ${keyAttr(key+':toggle')}>${meta?`<span class="dv-more-copy">${copy}<small class="dv-more-meta">${html(meta)}</small></span>`:copy}${ico('CHEVRON_RIGHT')}</summary><div class="dv-subgroup"${detailLazyAttrs(vm,key)}>${detailLazy(vm,projectId,key,factory,open||force)}</div></details>`;
}
function disclosure(key,label,body,{open=false,className='',count=null,meta=''}={}){
  const copy=`<span>${html(label)}${count!==null?` <small>${numeric(count,0)}</small>`:''}</span>`;
  return `<details class="dv-disclosure tree-more ${html(className)}" ${disclosureAttr(key)}${open?' open':''}><summary class="dv-more" ${keyAttr(key+':toggle')}>${meta?`<span class="dv-more-copy">${copy}<small class="dv-more-meta">${html(meta)}</small></span>`:copy}${ico('CHEVRON_RIGHT')}</summary><div class="dv-subgroup">${body}</div></details>`;
}
// An explicit deep route is an intentional request for one recorded item.
// Keep its exact first destination immediately available, and defer only the
// additional links at effective high text or when the source list is long.
// The URL-scoped key is unchanged if a source moves between first and More.
function selectedSources(vm,p,items,key,context=''){
  const records=[],seen=new Set();for(const l of items??[]){if(!l?.url||seen.has(l.url))continue;records.push(l);seen.add(l.url)}
  if(!records.length)return context;
  const first=`<div class="dv-selected-sources">${links(records.slice(0,1),key)}</div>`,rest=records.slice(1);
  // A selected record's parent context follows the priority exact source at
  // every size. Keep additional source scope in the same position on host
  // font reflow so an open fold and focused exact URL do not migrate.
  if(context){
    if(!rest.length)return first+context;
    const more=detailLazyDisclosure(vm,p.id,key+'-more',rest.length===1?'Other recorded source':'Other recorded sources',()=>links(rest,key),{open:rest.length===1&&!vm.mobileFocus,count:rest.length===1?null:rest.length,force:groupNeeds(vm,rest.map(l=>key+':'+l.url))});
    return `${first}${context}<div class="dv-selected-sources dv-extra-selected-sources">${more}</div>`;
  }
  if(records.length===1||records.length===2&&!vm.mobileFocus)return `<div class="dv-selected-sources">${links(records,key)}</div>`;
  return `<div class="dv-selected-sources">${links(records.slice(0,1),key)}${detailLazyDisclosure(vm,p.id,key+'-more','Other recorded sources',()=>links(rest,key),{count:rest.length,force:groupNeeds(vm,rest.map(l=>key+':'+l.url))})}</div>`;
}
function primarySource(p){
  const direct=p.links[0];
  return direct?{link:direct,origin:null}:null;
}
function runElapsed(p){
  if(!p.run?.startedAt)return '';const end=p.end?.at||p.observedAt,ms=Date.parse(end)-Date.parse(p.run.startedAt);
  if(!Number.isFinite(ms)||ms<0)return '';const minutes=Math.floor(ms/60000),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
  const value=minutes===0?'Less than one minute':[days?days+'d':'',hours%24?hours%24+'h':'',minutes%60?minutes%60+'m':''].filter(Boolean).join(' ');
  return `<span class="dv-time"><span>${p.end?'Run duration':'Since start at check'}</span><span>${html(value)}</span></span>`;
}
function detailHead(vm,p,key){
  const s=vm.state(p),kind=p.kind==='thread'?'Thread':'Project';
  return `<header class="dv-heading" ${preserveAttr(key+':heading')}><div class="dv-titleline">${mark(p,true)}<div class="dv-identity"><h2>${html(titleOf(p))}</h2><p class="dv-kind">${html(kind)}</p></div></div><div class="dv-head-status">${stateText(s,vm.health(p))}<div class="dv-times">${timePair(s==='stale'||s==='unverified'?'Last checked':'Checked',p.observedAt,vm)}</div></div></header>`;
}
// Keep the real checkpoint intact. A genuinely long record gets an action
// first and a progressive reading surface; short records remain fully visible.
const LONG_EVIDENCE_CHARS=240, USEFUL_TEASER_CHARS=80;
const recordEvidence=p=>uniqueProse(p.end?.message,p.summary);
function evidenceTeaser(text){
  try{
    const sentences=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)];
    let prefix=sentences[0]?.segment||'';
    for(let i=1;i<sentences.length&&prefix.trim().length<USEFUL_TEASER_CHARS;i++)prefix+=sentences[i].segment;
    return prefix.trim()&&prefix.length<text.length&&text.slice(prefix.length).trim()?prefix.trim():null;
  }catch{return null}
}
function primaryAction(principal,key){
  return principal?`${principal.origin?`<p class="dv-caption dv-source-origin">${html(principal.origin)}</p>`:''}<div class="dv-primary">${linked(principal.link,(principal.origin?key+':primary':key+':project-sources')+':'+principal.link.url)}${ico('CHEVRON_RIGHT')}</div>`:'<p class="dv-caption dv-source-origin">No top-level source recorded. Step and worker sources, when recorded, are in their own details.</p>';
}
function otherProjectLinks(vm,p,principal,key){
  const rest=p.links.filter(l=>l.url!==principal?.link.url);
  if(!rest.length)return '';
  const content=()=>links(rest,key+':project-sources');
  if(rest.length===1)return `<div class="dv-secondary-source" ${preserveAttr(key+':other-project-source')}>${content()}</div>`;
  return detailLazyDisclosure(vm,p.id,key+':other-project-links',p.kind==='thread'?'Other thread links':'Other project links',content,{count:rest.length,force:groupNeeds(vm,rest.map(l=>key+':project-sources:'+l.url))});
}
function nextShortcut(vm,p,key){
  const step=vm.nextStep(p);if(!step)return '';
  const label=step.state==='blocked'?'Blocked':step.state==='active'?(vm.state(p)==='running'?'Now':'Current step'):'Next';
  return `<a class="dv-next-shortcut" href="${html(stepHref(p,step))}" ${keyAttr(key+':next-shortcut')} ${preserveAttr(key+':next-shortcut')} data-motion-pressable><span><strong>${label}:</strong> ${html(step.title)}</span>${ico('CHEVRON_RIGHT')}</a>`;
}
function fullEvidence(vm,p,key,text,teaser,compact){
  const paragraph=()=>prose(text,'dv-prose dv-lead dv-evidence-full',key+':lead'),foldKey=key+':evidence-full',force=detailRequired(vm,key+':lead');
  if(compact)return detailLazyDisclosure(vm,p.id,foldKey,'Full recorded evidence',paragraph,{force});
  if(!teaser)return prose(text,'dv-prose dv-lead',key+':lead');
  // The label precedes the teaser and never moves when the real full paragraph
  // replaces it. The reader receives the exact original paragraph, not a
  // reassembled or shortened source, while the closed state exposes a whole
  // sentence preview. Native disclosure + the shared motion retain focus.
  return `<details class="dv-disclosure dv-evidence-fold" ${disclosureAttr(key+':evidence-full')}><summary ${keyAttr(key+':evidence-full:toggle')}><span class="dv-more"><span>Latest recorded evidence</span>${ico('CHEVRON_RIGHT')}</span><span class="dv-evidence-teaser"><span class="dv-prose dv-lead" ${proseAttr(teaser)} ${preserveAttr(key+':lead-preview')}>${html(teaser)}</span></span></summary><div class="dv-subgroup"${detailLazyAttrs(vm,foldKey)}>${detailLazy(vm,p.id,foldKey,paragraph,force)}</div></details>`;
}
function evidence(vm,p,key,compact,notes,priority='',change='',focused=false){
  const s=vm.state(p),prior=s==='stale'||s==='unverified',leadText=notes[0]||'',excerpt=vm.excerpt(p),long=leadText.length>LONG_EVIDENCE_CHARS,principal=primarySource(p),actionFirst=long||p.links.length>1||!!priority||(!compact&&focused&&!!principal);
  const exactRepeat=compact&&norm(leadText)===norm(excerpt);
  const caution=prior?`<p class="dv-caution">${s==='stale'?'No more recent progress has been confirmed.':'Execution is not confirmed by the available evidence.'}</p>`:'';
  const primary=primaryAction(principal,key),additional=otherProjectLinks(vm,p,principal,key);
  const shortcut=long&&!compact&&!prior&&!ended(p)?nextShortcut(vm,p,key):'';
  const fullRoute=compact?navRow(projectHref(p),key+':open',p.kind==='thread'?'View full thread':'View full project'):'';
  // Inline long rows already expose an excerpt and their current step. Multiple
  // direct links also deserve early access even when the evidence is short.
  const actions=actionFirst?`<div class="dv-evidence-actions" ${preserveAttr(key+':evidence-actions')}>${primary}${compact?fullRoute:shortcut}${additional}</div>`:'';
  const body=long?fullEvidence(vm,p,key,leadText,compact?null:evidenceTeaser(leadText),compact):prose(leadText,'dv-prose dv-lead'+(exactRepeat?' dv-preview-repeat':''),key+':lead');
  return `<div class="dv-evidence" ${preserveAttr(key+':evidence')}>
    ${caution}${priority}${actions}${change}${body}
    ${notes.slice(1).length?detailLazyDisclosure(vm,p.id,key+':evidence-more',notes.length===2?'More context':'Additional context',()=>notes.slice(1).map((v,i)=>prose(v,'dv-prose',key+':context:'+i)).join(''),{force:detailRequired(vm,key+':context')}):''}
    <div class="dv-run-times">${timePair('Started',p.run?.startedAt,vm)}${timePair('Ended',p.end?.at,vm)}${compact?'':runElapsed(p)}</div>
    ${actionFirst?'':primary+additional}
  </div>`;
}
function stepStatus(m,prior){
  const label=milestoneLabels[m.state]||human(m.state);
  return prior&&['active','planned','blocked'].includes(m.state)?`Last recorded as ${label.toLowerCase()}`:label;
}
// A selected step has no individual timestamp in the source schema. Its
// owning project is a real route; the timestamp is explicitly the project's
// observation. Keep the priority recorded source first, never add a fake step time.
function selectedStepContext(vm,p,key,owner){
  const href=projectHref(p),k=key+':owning-project',kind=p.kind==='thread'?'Thread':'Project',lastKnown=ended(p)||['stale','unverified'].includes(vm.state(p));
  return `<div class="dv-selected-step-context" ${preserveAttr(key+':step-context')}><a class="dv-step-context-link" href="${html(href)}" ${keyAttr(k)} ${preserveAttr(k)}><span>In ${html(titleOf(p))}</span>${ico('CHEVRON_RIGHT')}</a>${timePair(kind+(lastKnown?' last checked':' checked'),p.observedAt,vm,false)}${owner?'<p class="dv-step-context-owner">'+html('Assigned to '+owner)+'</p>':''}</div>`;
}
function stepRows(vm,p,items,key,selectedStep,prior=false){
  const selected=typeof selectedStep==='string'?selectedStep:null;
  return `<div class="dv-step-tree">${items.map(m=>{
    const k=stepRowKey(key,m),open=m.id===selected,tone=prior&&['active','planned','blocked'].includes(m.state)?'stale':m.state;
    const nextLabel=prior||ended(p)?'Next at last observation':'Next';
    const owner=m.owners.length?human(m.owners.join(', ')):'';
    const moveOwner=open&&vm.mobileFocus;
    const inlineReturnMarkup=()=>{const {label,name}=vm.inlineStepReturnLabel?.(p.id,m.id)||{label:'Back to update',name:'Back to update'};return `<button type="button" class="inline-return text-action" data-inline-return ${keyAttr('inline-return:'+p.id+':'+m.id)} aria-label="${html(name)}">${ico('ARROW_BACK')}<span>${html(label)}</span></button>`};
    const reveal=()=>[open?selectedSources(vm,p,m.links,k+':sources',selectedStepContext(vm,p,k,moveOwner?owner:'')):'',prose(m.detail,'dv-prose',k+':detail'),m.next?`<div class="dv-field"><h4>${html(nextLabel)}</h4>${prose(m.next,'dv-prose',k+':next')}</div>`:'',open?'':links(m.links,k+':sources'),!open?navRow(stepHref(p,m),k+':focus','Open step reader'):'',key.startsWith('work:')&&vm.inlineStepReturn?.(p.id,m.id)?inlineReturnMarkup():''].join('')||'<p class="dv-empty">No additional details recorded.</p>';
    const body=detailLazy(vm,p.id,k,reveal,open||inlineStepRequired(vm,p,m)||vm.inlineStepReturn?.(p.id,m.id));
    return `<details class="step-row dv-step ${html(m.state)}${open?' dv-step-selected':''}" ${disclosureAttr(k)} data-step-id="${html(m.id)}"${open?' open':''}><summary class="dv-rail-row" ${keyAttr(k+':toggle')}><span class="dv-rail-icon ${stateTone(tone)}">${ico(milestoneIcon[m.state]||'CHECKLIST')}</span><span class="dv-row-main"><span class="dv-row-title">${html(m.title)}</span><span class="dv-row-meta">${stateText(tone,stepStatus(m,prior))}${owner&&!moveOwner?`<span>${html('Assigned to '+owner)}</span>`:''}</span></span>${ico('CHEVRON_RIGHT')}</summary><div class="dv-reveal"${detailLazyAttrs(vm,k)}>${body}</div></details>`;
  }).join('')}</div>`;
}
function milestones(vm,p,key,selectedStep,compact=false){
  if(!p.milestones.length)return chapter('Steps','<p class="dv-empty">No steps recorded.</p>',key+':steps');
  const prior=['stale','unverified'].includes(vm.state(p))||ended(p);
  const recordedLive=p.milestones.filter(m=>['blocked','active'].includes(m.state));
  const live=prior?recordedLive:[...recordedLive.filter(m=>m.state==='blocked'),...recordedLive.filter(m=>m.state==='active')];
  const plan=p.milestones.filter(m=>m.state==='planned');
  const history=p.milestones.filter(m=>!['active','blocked','planned'].includes(m.state));
  const selectedIn=items=>items.some(m=>m.id===selectedStep);
  const stepGroup=(id,label,items,{open=false,prior:mode=prior,meta=''}={})=>detailLazyDisclosure(vm,p.id,key+':'+id,label,()=>stepRows(vm,p,items,key,selectedStep,mode),{open,count:items.length,meta,stepIds:items.map(m=>m.id),force:items.some(m=>inlineStepRequired(vm,p,m))||groupNeeds(vm,items.map(m=>stepRowKey(key,m)))});

  const body=[];
  if(live.length){
    const visible=live.slice(0,compact?2:4),rest=live.slice(compact?2:4);
    body.push(`<h4 class="dv-subhead">${prior?'At last observation':vm.state(p)==='running'&&!live.some(m=>m.state==='blocked')?'Now':'Current steps'}</h4>`,stepRows(vm,p,visible,key,selectedStep,prior));
    if(rest.length){
      const blockers=rest.filter(m=>m.state==='blocked').length,active=rest.length-blockers;
      const label=prior?'More recorded steps':blockers===rest.length?'More blocked steps':active===rest.length?'More active steps':'More steps';
      const meta=!prior&&blockers&&active?`${blockers} blocked, ${active} active`:'';
      body.push(stepGroup('remaining',label,rest,{open:selectedIn(rest),meta}));
    }
  }
  if(plan.length){
    const label=prior?'Previously planned':'Upcoming';
    // One planned step is useful when there is no active work; a long queue
    // belongs in a separate fold, not 75 indistinguishable stacked cards.
    if(!live.length&&plan.length===1){body.push(`<h4 class="dv-subhead">${label}</h4>`,stepRows(vm,p,plan,key,selectedStep,prior));}
    else body.push(stepGroup('upcoming',label,plan,{open:selectedIn(plan)}));
  }
  if(history.length){
    body.push(stepGroup('history','Recorded outcomes',history,{prior:true,open:selectedIn(history)||(!compact&&!live.length&&!plan.length&&history.length<=3)}));
  }
  if(selectedStep&&!p.milestones.some(m=>m.id===selectedStep))body.unshift('<p class="dv-caution">This recorded step is no longer available.</p>');
  return chapter('Steps',body.join(''),key+':steps');
}
function related(vm,p,key,compact=false){
  const relations=vm.relatedRecords(p);if(!relations.length)return '';
  const renderRows=items=>items.map(({r,relation})=>{
    const k=key+':related:'+r.id;
    return `<a class="dv-related" href="${html(projectHref(r))}" ${keyAttr(k)} ${preserveAttr(k)}><span aria-hidden="true" class="dv-rail-icon">${ico(r.kind==='thread'?'TERMINAL':r.icon)}</span><span class="dv-row-main"><span class="dv-row-title">${html(titleOf(r))}</span><span class="dv-row-meta">${stateText(vm.state(r),vm.health(r))}${timePair(ended(r)&&r.end?.at?'Ended':['stale','unverified'].includes(vm.state(r))?'Last checked':'Checked',ended(r)&&r.end?.at?r.end.at:r.observedAt,vm,false)}<span class="dv-relation-origin visually-hidden">${html(relation)}</span></span></span>${ico('CHEVRON_RIGHT')}</a>`;
  }).join('');
  const threads=relations.filter(({r})=>r.kind==='thread'),projects=relations.filter(({r})=>r.kind==='project');
  const mixed=threads.length>0&&projects.length>0,label=threads.length===relations.length?'Related threads':projects.length===relations.length?'Related projects':'Related work';
  const rows=()=>mixed?`<h4 class="dv-subhead">Threads</h4>${renderRows(threads)}<h4 class="dv-subhead">Projects</h4>${renderRows(projects)}`:renderRows(relations);
  // Show related identities in the full inspector, defer compact closed rows.
  return compact?detailLazyDisclosure(vm,p.id,key+':related-compact',label,rows,{count:relations.length,force:groupNeeds(vm,relations.map(({r})=>key+':related:'+r.id))}):chapter(label,rows(),key+':relations');
}
// Surface actual current blockers and no-observed-execution evidence
// before ordinary active children, without claiming an occupied slot is work.
function workerCondition(vm,p,w){
  const state=vm.workerState(p,w),activity=w.activity,confirmed=!workerTerminal(w)&&vm.current(w)&&!['stale','unverified'].includes(state);
  if(confirmed&&activity.evidence==='no-observed-execution')return {state,label:state==='starting'?'Starting, no execution observed':'No execution observed',tone:'stalled',category:'without observed execution',rank:0};
  if(confirmed&&activity.evidence==='blocked')return {state,label:state==='stalled'?'Blocked':`${stateLabels[state]||human(state)}, blocker observed`,tone:'stalled',category:'blocked',rank:0};
  const rank={stalled:0,running:1,starting:2,waiting:3,planned:4,stale:5,unverified:5}[state]??6;
  return {state,label:stateLabels[state]||human(state),tone:state,category:(stateLabels[state]||human(state)).toLowerCase(),rank};
}
function hiddenAgentStateSummary(vm,p,items){
  const counts=new Map();for(const w of items){const category=workerCondition(vm,p,w).category;counts.set(category,(counts.get(category)||0)+1)}
  return [...counts].map(([category,n])=>`${n} ${category}`).join(', ');
}
function workerRow(vm,p,w,key,reference=false,selectedWorker=null,capacity=false){
  const k=workerRowKey(key,w),condition=workerCondition(vm,p,w),s=condition.state,a=w.activity,token=!reference&&!capacity?encodeWorkerToken(w.identity):null,selected=!!token&&w.identity===selectedWorker;
  const historical=ended(p)||workerTerminal(w)||['stale','unverified'].includes(s)||a?.freshness==='last-known'||(a&&vm.old(a.observedAt,25));
  const actual=historical&&!workerTerminal(w)&&s==='running'?'Last recorded as working':condition.label;
  const owner=reference||capacity?vm.byId.get(w.ownerProjectId):null;
  const meta=[roleLabel(w),w.model&&norm(w.model)!==norm(w.name)?human(w.model):null].filter(Boolean).join(', ');
  const where=`${platformLabel(w.platform)} on ${human(w.machine)}`;
  const conciseSelected=selected&&vm.mobileFocus;const observed=a?`<span class="dv-agent-time">${timePair(historical?'Last observed':'Observed',a.observedAt,vm,false)}</span>`:'';
  const context=conciseSelected?`<div class="dv-worker-context" ${preserveAttr(k+':assignment-context')}><p class="dv-worker-meta">${html(meta)}</p><p class="dv-caption">${html(where)}</p>${observed}</div>`:'';
  const evidence=()=>a?`<p class="dv-caption">${historical?'Last observation: ':''}${html(evidenceLabel(a))}</p>${prose(a.detail,'dv-prose',k+':detail')}${a.next?`<div class="dv-field"><h4>${historical?'Next at last observation':'Next'}</h4>${prose(a.next,'dv-prose',k+':next')}</div>`:''}${selected?'':links(a.links,k+':links')}`:'<p class="dv-empty">No activity observation recorded.</p>';
  const parentKey=k+':owning-project',parentContext=selected?`<a class="dv-worker-parent-link" href="${html(projectHref(p))}" ${keyAttr(parentKey)} ${preserveAttr(parentKey)}><span>Assigned in ${html(titleOf(p))}</span>${ico('CHEVRON_RIGHT')}</a>`:'';
  const reveal=()=>`${!w.identity?'<p class="dv-caption">Worker identity unverified.</p>':''}${reference||capacity?(owner?navRow(workerHref(owner,w),k+':owner',`Assigned in ${titleOf(owner)}`):'<p class="dv-caption">Owning record unavailable.</p>'):''}${selected?selectedSources(vm,p,a?.links,k+':links',parentContext):''}${context}${evidence()}${!reference&&!capacity&&!selected&&w.identity?navRow(workerHref(p,w),k+':focus','Open worker reader'):''}`;
  const body=detailLazy(vm,p.id,k,reveal,selected);
  return `<details class="worker-row dv-worker${selected?' dv-worker-selected':''}" ${disclosureAttr(k)}${token?` data-worker-token="${html(token)}"`:``}${selected?` open`:``}><summary class="dv-rail-row" ${keyAttr(k+':toggle')}><span class="dv-rail-icon">${ico(w.platform==='Thread'?'TERMINAL':w.platform==='Dot'?'HOME':'PERSON')}</span><span class="dv-row-main"><span class="dv-row-title">${html(human(w.name))}</span>${capacity?`<span class="cap-owner-context">${html(titleOf(p))}</span>`:''}${conciseSelected?'':`<span class="dv-worker-meta">${html(meta)}</span>`}<span class="dv-row-meta">${stateText(condition.tone,actual)}${conciseSelected?'':`<span>${html(where)}</span>`}</span>${conciseSelected?'':observed}</span>${ico('CHEVRON_RIGHT')}</summary><div class="dv-reveal"${detailLazyAttrs(vm,k)}>${body}</div></details>`;
}
function workers(vm,p,key,compact=false,selectedWorker=null){
  const direct=owned(p),reference=p.workers.filter(w=>w.assignment==='reference');if(!p.workers.length)return chapter('Agents','<p class="dv-empty">No assigned agents recorded.</p>',key+':agents');
  const active=direct.filter(w=>!workerTerminal(w)),historical=direct.filter(workerTerminal);
  const roleOrder=['lead','child','contributor','unknown'];
  const ordered=(a,b)=>Number(b.role==='lead')-Number(a.role==='lead')||workerCondition(vm,p,a).rank-workerCondition(vm,p,b).rank||roleOrder.indexOf(a.role)-roleOrder.indexOf(b.role);
  const byGroup=items=>[...items].sort(ordered).map(w=>workerRow(vm,p,w,key,false,selectedWorker)).join('');
  const activeSorted=[...active].sort(ordered),visibleCount=Math.max(3,activeSorted.filter(w=>w.role==='lead').length);
  const visible=activeSorted.slice(0,visibleCount),rest=activeSorted.slice(visibleCount);
  const selectedIn=items=>items.some(w=>w.identity&&w.identity===selectedWorker);
  const agentGroup=(id,label,items,{open=false,meta='',referenceGroup=false}={})=>detailLazyDisclosure(vm,p.id,key+':'+id,label,()=>referenceGroup?items.map(w=>workerRow(vm,p,w,key+':reference',true)).join(''):byGroup(items),{count:items.length,open,meta,force:groupNeeds(vm,items.map(w=>workerRowKey(referenceGroup?key+':reference':key,w)))});
  const body=()=>{
    let content=visible.length?byGroup(visible):'';
    if(rest.length)content+=agentGroup('agent-more','More agents',rest,{open:selectedIn(rest),meta:hiddenAgentStateSummary(vm,p,rest)});
    if(historical.length)content+=agentGroup('agent-past','Ended and idle assignments',historical,{open:selectedIn(historical)||!active.length&&historical.length<=3});
    if(reference.length)content+=agentGroup('agent-reference','Referenced assignments',reference,{referenceGroup:true});
    return content;
  };
  return compact?detailLazyDisclosure(vm,p.id,key+':agents-compact','Agents',body,{count:p.workers.length,force:groupNeeds(vm,[...direct.map(w=>workerRowKey(key,w)),...reference.map(w=>workerRowKey(key+':reference',w))])}):chapter('Agents',body(),key+':agents');
}
function ownerTasks(vm,p,key,{pendingOnly=false,pastOnly=false}={}){
  const pending=vm.alerts(p),requests=pending.filter(a=>!a.terminal).sort(vm.alertOrder),handoffs=pending.filter(a=>a.terminal).sort(vm.alertOrder),ack=vm.snapshot.attention.filter(a=>a.projectId===p.id&&a.acknowledgedAt);let content='';
  const requestRows=list=>list.map(a=>navRow(taskHref(p,a),key+':task:'+a.key,cleanAction(a.guidance?.action)||a.message,a.type)).join('');
  if(!pastOnly&&requests.length){let body=requestRows(requests.slice(0,2));
    if(requests.length>2){const rest=requests.slice(2);body+=detailLazyDisclosure(vm,p.id,key+':requests-more','More requests',()=>requestRows(rest),{count:rest.length,className:'dv-request-more',force:groupNeeds(vm,rest.map(a=>key+':task:'+a.key))});}
    content+=chapter('For you',body,key+':owner-tasks');
  }
  if(!pendingOnly&&handoffs.length)content+=chapter('Handoff to review',requestRows(handoffs),key+':owner-handoff');
  if(!pendingOnly&&(ack.length||p.end?.acknowledgedAt)){const records=()=>{let body=ack.map(a=>`<div class="dv-ack"><p>${html(cleanAction(a.guidance.action)||a.message)}</p><span class="dv-time">Acknowledged ${timeTag(a.acknowledgedAt,vm,true)}</span></div>`).join('');
    if(p.end?.acknowledgedAt)body+=`<div class="dv-ack"><p>Handoff acknowledged</p><span class="dv-time">${timeTag(p.end.acknowledgedAt,vm,true)}</span></div>`;return body};
    content+=chapter('Past requests',detailLazyDisclosure(vm,p.id,key+':ack','Acknowledged requests',records,{count:ack.length+(p.end?.acknowledgedAt?1:0)}),key+':owner-past');
  }
  return content;
}
/**
 * @cc [owner:inbox-maintainers,label:ux] inbox.scoped-reader
 * A selected step or worker MUST show that scope's evidence and exact sources once, with a distinct explicit parent and no mounted sibling inspectors. (Folded Field Notes, 2026-12-28)
 */
function focusedScope(vm,p,key,stepId,workerId){
 const isStep=stepId!==null,entity=isStep?p.milestones.find(x=>x.id===stepId):owned(p).find(x=>x.identity===workerId);
 const kind=isStep?'Step':'Worker',parent=navRow(projectHref(p),key+':scope-parent',(p.kind==='thread'?'Thread: ':'Project: ')+titleOf(p));
 if(!entity)return `<article class="detail-view field-focus"><h2 tabindex="-1" data-scope-heading>${kind} no longer recorded</h2><p class="dv-caption">This record changed after the link was opened.</p>${parent}</article>`;
 const m=isStep?entity:null,w=isStep?null:entity,s=isStep?null:workerCondition(vm,p,w),a=w?.activity;
 const prior=ended(p)||['stale','unverified'].includes(vm.state(p)),historical=prior||w&&(workerTerminal(w)||['stale','unverified'].includes(s.state));
 const name=isStep?m.title:human(w.name),condition=isStep?stepStatus(m,prior):s.label,source=isStep?m.links:(a?.links||[]),at=isStep?p.observedAt:a?.observedAt,body=isStep?m.detail:a?.detail,after=isStep?m.next:a?.next,subkey=isStep?stepRowKey(key,m):workerRowKey(key,w);
 const label=isStep?'Record checked':historical?'Last observed':'Observed',qualifier=isStep?m.owners.length?'Assigned to '+m.owners.map(human).join(', '):'Owner not recorded':[roleLabel(w),human(w.model)||'Model not recorded',platformLabel(w.platform),human(w.machine)].filter(Boolean).join(' · ');
 return `<article class="detail-view project-detail field-focus" data-project-id="${html(p.id)}" ${preserveAttr(subkey+':focus')}><header class="dv-heading"><p class="field-overline">${kind}</p><div class="dv-titleline">${mark(p,true)}<div class="dv-identity"><h2 data-scope-heading tabindex="-1" ${keyAttr(subkey+':focus-heading')}>${html(name)}</h2></div></div><p class="field-meta">${html(condition)}${at?' · '+timePair(label,at,vm,false):''}</p></header>
 ${chapter('Sources',source.length?selectedSources(vm,p,source,subkey+':sources'):'<p class="dv-caption">No source recorded for this '+kind.toLowerCase()+'.</p>',subkey+':source-section')}
 ${body?prose(body,'dv-prose field-reading',subkey+':full-fact'):'<p class="dv-caption">No additional evidence recorded.</p>'}
 ${qualifier?'<p class="dv-caption">'+html(qualifier)+'</p>':''}
 ${after?chapter(historical?'Next at last observation':'Next',prose(after,'dv-prose',subkey+':next'),subkey+':next-section'):''}

 ${parent}</article>`;
}
export function projectDetail(vm,p,{context='inspector',compact=false,selectedStep=null,selectedWorker=null,changeMarkup='',focused=false}={}){
  if(!p)return `<article class="detail-view"><h2>Record unavailable</h2><p class="dv-empty">The requested record is not in this snapshot.</p></article>`;
  if(!compact&&(selectedStep!==null||selectedWorker!==null))return focusedScope(vm,p,context+':'+p.id,selectedStep,selectedWorker);
  const key=context+':'+p.id,notes=recordEvidence(p),priority=vm.alerts(p).some(a=>!a.terminal)?ownerTasks(vm,p,key,{pendingOnly:true}):'',actionFirst=(notes[0]||'').length>LONG_EVIDENCE_CHARS||p.links.length>1||!!priority;
  return `<article class="detail-view project-detail${compact?' compact-detail':''}" ${preserveAttr(key+':detail')} data-project-id="${html(p.id)}">
    ${compact?'':detailHead(vm,p,key)}${priority?'':changeMarkup}${evidence(vm,p,key,compact,notes,priority,priority?changeMarkup:'',focused)}${compact&&!actionFirst?navRow(projectHref(p),key+':open',p.kind==='thread'?'View full thread':'View full project'):''}${ownerTasks(vm,p,key,priority?{pastOnly:true}:{})}${milestones(vm,p,key,selectedStep,compact)}${related(vm,p,key,compact)}${workers(vm,p,key,compact,selectedWorker)}
  </article>`;
}
export function taskDetail(vm,p,a,{context='inspector',compact=false,displayTitle=null}={}){
  if(!p||!a)return `<article class="detail-view"><h2>Request unavailable</h2><p class="dv-empty">This request is not in the current snapshot.</p></article>`;
  const k=context+':'+p.id+':task:'+a.key,g=a.guidance||{},action=cleanAction(g.action)||a.message,values=uniqueFrom([action,g.action],g.reason,a.message),place=g.place;
  return `<article class="detail-view task-detail ${a.terminal?'handoff-detail':'request-detail'}${compact?' compact-detail':''}" ${preserveAttr(k+':detail')}>
    ${compact?'':`<header class="dv-heading"><div class="dv-titleline"><span class="dv-task-mark">${ico(a.terminal?'CHECKLIST':'FLAG')}</span><div class="dv-identity"><h2>${html(action)}</h2><p class="dv-kind">${html(a.type)}</p></div></div></header>`}
    ${compact?'':`<div class="dv-task-context"><p>${html(titleOf(p))}</p>${timePair(a.terminal?'Execution ended':'Requested',a.at,vm)}</div>`}
    ${compact&&displayTitle&&norm(displayTitle)!==norm(action)?prose(action,'dv-prose dv-action',k+':action'):''}${values.map((v,i)=>prose(v,'dv-prose'+(i===0?' dv-lead':'')+(compact&&norm(v)===norm(firstSentence(g.reason||a.message))?' dv-preview-repeat':''),k+':context:'+i)).join('')}
    ${place?.url?`<div class="dv-primary">${linked(place,k+':place:'+place.url)}${ico('CHEVRON_RIGHT')}</div>`:place?.label?`<div class="dv-field"><p class="dv-field-label">Where</p><p>${html(place.label)}</p></div>`:''}
    ${g.afterward?`<div class="dv-field"><p class="dv-field-label">Afterward</p>${prose(g.afterward,'dv-prose',k+':afterward')}</div>`:''}
    ${navRow(projectHref(p),k+':project',p.kind==='thread'?'View thread':'View project',vm.health(p))}
  </article>`;
}
const pct=(available,total)=>total>0?Math.max(0,available/total*100):null;
const signed=(value,places=1)=>`${value>0?'+':value<0?'−':''}${numeric(Math.abs(value),places)}`;
// Signed delta always means change in free headroom; one sign convention
// for explicit available capacity and inverse occupied RSS / zram backing.
function change(value,previous,qualify='',{used=false,unit='',places=2}={}){
  if(!Number.isFinite(previous)||previous<=0||!Number.isFinite(value))return '<span class="dv-change dv-unknown">No comparison</span>';
  const amount=used?previous-value:value-previous,percent=amount*100/previous;
  const text=(unit?signed(amount,places)+' '+unit+' · ':'')+signed(percent,2)+'%';
  return '<span class="dv-change'+(percent>0?' up':percent<0?' down':'')+'" aria-label="'+html(text+' headroom change since previous comparable '+qualify)+'">'+html(text)+'</span>';
}
const metricLabel={cpu:'CPU idle',ram:'RAM available',swap:'Swap free',disk:'SSD free',temp:'Temporary space free'};
function processRows(s,key){
  const total=s.metrics.find(m=>m.id==='ram')?.total,ramUnit=s.metrics.find(m=>m.id==='ram')?.unit;
  const ramMiB=ramUnit==='GiB'?total*1024:ramUnit==='MiB'?total:null;
  const rows=[...s.processes].sort((a,b)=>b.rssMiB-a.rssMiB);
  return `<div class="dv-processes">${rows.map((p,i)=>{const k=key+':process:'+(p.processId||i+':'+p.name),memory=p.rssMiB>=1024?`${numeric(p.rssMiB/1024,2)} GiB`:`${numeric(p.rssMiB,2)} MiB`,share=ramMiB?`${numeric(p.rssMiB/ramMiB*100,2)}% of RAM`:'';return `<div class="dv-process" ${preserveAttr(k)}><div class="dv-capacity-head"><span class="dv-metric-name">${html(p.name)}</span><strong>${html(memory)}</strong></div><div class="dv-capacity-foot"><span>${html(share||'Process RSS')}</span>${p.processId?(p.previousRssMiB!==null&&p.previousRssMiB!==undefined?`<span class="dv-memory-change">${change(p.rssMiB,p.previousRssMiB,'process instance',{used:true,unit:'MiB',places:3})}</span>`:'<span class="dv-unknown">No comparison</span>'):'<span class="dv-unknown">Instance unverified</span>'}</div>${p.note?prose(p.note,'dv-process-note',k+':note'):''}</div>`}).join('')}</div>`;
}
function readings(s,key){
  const h=s.health,z=s.zram,show=(v,unit='')=>v===null||v===undefined?'Not sampled':numeric(v,2)+unit;
  const rows=[['Load, 1 / 5 / 15 min',[h.load1,h.load5,h.load15].map(v=>show(v)).join(' / ')],['I/O pressure',show(h.ioSomeAvg10,'%')],['Memory pressure',show(h.memorySomeAvg10,'%')],['Zram physical backing',z.state==='absent'?'Not present':show(z.physicalBackingMiB,' MiB')],['Zram logical capacity',z.state==='absent'?'Not present':show(z.logicalTotalMiB,' MiB')]];
  const backing=z.state==='present'?z.physicalBackingMiB:z.state==='absent'?0:null;
  const zchange=backing!==null&&z.previousPhysicalBackingMiB!==null?`<div><dt>Backing headroom change</dt><dd>${change(backing,z.previousPhysicalBackingMiB,'zram sample',{used:true,unit:'MiB',places:3})}</dd></div>`:'';
  return `<dl class="dv-readings">${rows.map(([label,val])=>`<div><dt>${html(label)}</dt><dd>${html(val)}</dd></div>`).join('')}${zchange}</dl>${prose(h.context,'dv-prose',key+':health-context')}`;
}
// Only actual owner assignments; native occupancy is independent of this list.
function capacityAssignments(vm){return vm.snapshot.projects.flatMap(p=>owned(p).map(w=>{const condition=workerCondition(vm,p,w);return {p,w,state:condition.state,condition}}));}
const historicalAssignment=({w})=>workerTerminal(w);
function assignmentSummary(items){const states=new Map();for(const {condition} of items){const old=states.get(condition.category);states.set(condition.category,{n:(old?.n||0)+1,rank:condition.rank})}return [...states].sort((a,b)=>a[1].rank-b[1].rank||a[0].localeCompare(b[0])).map(([category,x])=>`${x.n} ${category}`).join(', ');}
function assignmentRows(vm,items,key){return [...items].sort((a,b)=>a.condition.rank-b.condition.rank||a.w.name.localeCompare(b.w.name)||a.p.id.localeCompare(b.p.id)).map(({p,w})=>workerRow(vm,p,w,key+':assignment:'+p.id,false,null,true)).join('');}
function capacityAssignmentKey({p,w},key){return key+':assignment:'+p.id+':worker:'+(w.identity||`${w.platform}:${w.machine}:${w.name}:${w.role}`)}
function capacityFold(vm,key,label,factory,{count=null,force=false}={}){if(!vm.lazyContents)return disclosure(key,label,factory(),{count});const body=vm.lazyContents(key,null,factory,force);return `<details class="dv-disclosure tree-more" ${disclosureAttr(key)}><summary class="dv-more" ${keyAttr(key+':toggle')}><span>${html(label)}${count!==null?` <small>${numeric(count,0)}</small>`:''}</span>${ico('CHEVRON_RIGHT')}</summary><div class="dv-subgroup" data-lazy-body="${html(key)}" ${preserveAttr(key+':body')}>${body}</div></details>`;}
function currentAndHistorical(vm,items,key,{limit=3}={}){const current=items.filter(x=>!historicalAssignment(x)).sort((a,b)=>a.condition.rank-b.condition.rank||a.w.name.localeCompare(b.w.name)),history=items.filter(historicalAssignment),rest=current.slice(limit),visited=rows=>rows.some(row=>{const k=capacityAssignmentKey(row,key);return vm.lazyHas?.(k)||[...(vm.requiredCapacityKeys||[])].some(id=>id===k||id.startsWith(k+':'))});return `${current.length?assignmentRows(vm,current.slice(0,limit),key):'<p class="dv-empty">No current assignments recorded.</p>'}${rest.length?capacityFold(vm,key+':more-agents','More agents',()=>`<p class="dv-caption">${html(assignmentSummary(rest))}</p>${assignmentRows(vm,rest,key)}`,{count:rest.length,force:visited(rest)}):''}${history.length?capacityFold(vm,key+':historical','Ended or idle assignments',()=>`<p class="dv-caption">${html(assignmentSummary(history))}</p>${assignmentRows(vm,history,key)}`,{count:history.length,force:visited(history)}):''}`;}
function machineHeading(vm,s){const old=vm.old(s.observedAt,75);return `<div class="cap-scope${old?' cap-stale-scope':''}"><h3>${html(s.machine)} · Complete sample</h3>${timePair(old?'Last known at':'Checked',s.observedAt,vm,false)}</div>`;}
function capacityHeader(){return `<header class="dv-heading cap-title"><div class="dv-titleline"><div class="dv-identity"><h2>Capacity</h2></div></div></header>`;}
function nativeSummary(vm,key){const n=vm.snapshot.native;if(!n)return '';const old=vm.old(n.observedAt,25),known=n.total>0&&n.active<=n.total;return `<section class="dv-native cap-native-summary" ${preserveAttr(key)}><div class="dv-capacity-head"><h3>Native slots</h3><strong>${html((old?'Last known: ':'')+(known?`${n.total-n.active} / ${n.total} free`:`${n.active} occupied, limit ${n.total}`))}</strong></div><div class="dv-capacity-foot">${!known?'<span>Availability not confirmed</span>':''}${timePair(old?'Last checked':'Checked',n.observedAt,vm,false)}</div></section>`;}
function capacityShortcut(vm,context){const s=vm.snapshot.system,n=vm.snapshot.native;if(!s&&!n)return '';const k=context+':capacity',old=!!s&&vm.old(s.observedAt,75),nativeOld=!!n&&vm.old(n.observedAt,25),known=!!n&&n.total>0&&n.active<=n.total;return `<a class="dv-capacity-link cap-shortcut cap-hybrid" href="#/computer" ${keyAttr(k+':open')} ${preserveAttr(k)}><span class="cap-shortcut-main"><strong>Capacity</strong><span>${html((nativeOld?'Last known: ':'')+(known?`${n.total-n.active} / ${n.total} native slots free`:n?'Native limit unverified':'Machine resources'))}</span>${ico('CHEVRON_RIGHT')}</span>${nativeOld?`<span class="cap-shortcut-meta">Native last checked ${timeTag(n.observedAt,vm)}</span>`:''}${old?`<span class="cap-shortcut-meta">${html(s.machine)} last checked ${timeTag(s.observedAt,vm)}</span>`:''}</a>`;}
function capacityFooter(vm,s,key){return `${capacityFold(vm,key+':processes','Largest memory users',()=>`<p class="dv-caption">Resident memory (RSS) can include shared pages. A plus means this process uses less memory.</p>${processRows(s,key)}`,{count:s.processes.length})}${capacityFold(vm,key+':health','System health',()=>readings(s,key))}${s.take?chapter('Assessment',prose(s.take,'dv-prose',key+':assessment'),key+':assessment-chapter'):''}`;}
function compactMetric(m,key,anyComparison){const label=metricLabel[m.id]||m.label,value=pct(m.available,m.total);return `<div class="dv-metric cap-table-row" ${preserveAttr(key+':metric:'+m.id)}><span class="cap-metric-name">${html(label)}</span><strong>${numeric(m.available,2)} / ${numeric(m.total,2)} <span class="dv-unit">${html(m.unit)}</span></strong><span class="cap-metric-percent">${value===null?'Availability unknown':numeric(value,1)+'% available'}</span>${anyComparison?change(m.available,m.previousAvailable,'measurement',{unit:m.unit}):''}</div>`;}
export function quickCapacity(vm,{context='home'}={}){return capacityShortcut(vm,context);}
export function computerDetail(vm,{context='inspector'}={}){const s=vm.snapshot.system,key=context+':computer',items=capacityAssignments(vm),anyComparison=!!s&&s.metrics.some(m=>m.previousAvailable!==null);return `<article class="detail-view computer-detail cap-hybrid" ${preserveAttr(key)}>${capacityHeader()}${nativeSummary(vm,key+':native')}${vm.snapshot.workTake?chapter('Latest update note',prose(vm.snapshot.workTake,'dv-prose',key+':reported-note')+'<p class="dv-caption">As recorded. Figures below come only from the complete machine sample.</p>',key+':reported'):''}<section class="dv-chapter" ${preserveAttr(key+':resources')}>${s?machineHeading(vm,s):'<p class="dv-caption">No machine measurements recorded.</p>'}<p class="dv-caption">${anyComparison?'Signed change vs previous comparable sample. Plus means more headroom.':'No previous comparable sample.'}</p><div class="dv-resource-list cap-table">${s?s.metrics.map(m=>compactMetric(m,key,anyComparison)).join(''):''}</div></section>${chapter('Recorded assignments',`<p class="dv-caption">${items.length} across all recorded computers. Slot counts are separate.</p><p class="dv-caption cap-assignment-summary">${html(assignmentSummary(items.filter(x=>!historicalAssignment(x)))||'No current assignments recorded.')}</p>${currentAndHistorical(vm,items,key+':agents')}`,key+':assignment-list')}${s?capacityFooter(vm,s,key):''}</article>`;}
