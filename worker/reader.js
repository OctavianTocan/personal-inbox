import { createReadingRuntime } from './reader-runtime.js';
import { mountReaderAnchor } from './reader-anchor.js';

// Compiled semantic reading engine. See NOTICE.md for attribution.
// Exact native reading computations run as compiled scalar JavaScript, allowing
// the existing host's CSP to remain unchanged. See shared/reading/PROVENANCE.md.
// Both reading modes are always enabled; there are no visible preference controls.
const BIONIC=2,CODE=1,mode=3;
const kinds = ['', 'keyword', 'negation', 'string', 'number', 'name', 'comment', 'punctuation'];
const transparent = new Set(['STRONG', 'B', 'EM', 'I', 'DEL', 'S', 'U', 'MARK']);
const emphatic = new Set(['B', 'STRONG']);
const opaque = '\uE000', br = '\uE001';
const encoder = new TextEncoder(), decoder = new TextDecoder();
const $$ = (s, r) => [...r.querySelectorAll(s)];

function flatten(nodes){
  let text='', atoms=[];
  function visit(n,wrappers=[]){
    if(n.nodeType===Node.TEXT_NODE){const from=text.length;text+=n.data;if(n.data)atoms.push({from,to:text.length,node:n,wrappers,opaque:false});return}
    if(n.nodeType!==Node.ELEMENT_NODE)return;
    if(transparent.has(n.tagName)){for(const ch of n.childNodes)visit(ch,[...wrappers,n]);return}
    const from=text.length;text+=n.tagName==='BR'?br:opaque.repeat(Math.min(40,Math.max(1,n.textContent.length)));
    atoms.push({from,to:text.length,node:n,wrappers,opaque:true});
  }
  for(const n of nodes)visit(n);return {text,atoms};
}
function records(e,fn,bytes,room){
  const len=bytes.length||1,ptr=e.blood_alloc(len,16)>>>0;
  new Uint8Array(e.memory.buffer,ptr,bytes.length).set(bytes);
  try{
    const call=(out,n)=>room===undefined?fn(ptr,bytes.length,out,n):fn(ptr,bytes.length,room,out,n);
    const count=call(0,0),size=Math.max(4,count*4),out=e.blood_alloc(size,16)>>>0;
    try{call(out,count);const arr=new Uint32Array(e.memory.buffer,out,count),result=[];
      for(let i=0;i<count;i+=3)result.push({start:decoder.decode(bytes.subarray(0,arr[i])).length,end:decoder.decode(bytes.subarray(0,arr[i+1])).length,kind:arr[i+2]});
      return result;
    }finally{e.blood_free(out,size)}
  }finally{e.blood_free(ptr,len)}
}
function cloneSlice(atom,text,from,to,tokens,starts){
  if(atom.opaque)return atom.from>=from&&atom.from<to?[atom.node.cloneNode(true)]:[];
  const a=Math.max(atom.from,from),b=Math.min(atom.to,to);if(b<=a)return [];
  const boundaries=new Set([a,b]);
  for(const x of [...tokens,...starts]){if(x.start>a&&x.start<b)boundaries.add(x.start);if(x.end>a&&x.end<b)boundaries.add(x.end)}
  const edges=[...boundaries].sort((a,b)=>a-b),parts=[];
  for(let i=0;i<edges.length-1;i++){
    const x=edges[i],y=edges[i+1];let node=document.createTextNode(text.slice(x,y));
    const token=tokens.find(t=>t.start<=x&&t.end>=y);
    const bionic=!token&&starts.some(t=>t.start<=x&&t.end>=y)&&!atom.wrappers.some(n=>emphatic.has(n.tagName)||n.tagName==='MARK');
    if(bionic){const s=document.createElement('span');s.className='blood-bionic';s.append(node);node=s}
    if(token){const s=document.createElement('span');s.dataset.codeToken=kinds[token.kind];s.append(node);node=s}
    parts.push(node);
  }
  for(const w of [...atom.wrappers].reverse()){const node=w.cloneNode(false);node.append(...parts);parts.splice(0,parts.length,node)}
  return parts;
}
// Preserve an actual selected link/control across a formatting change.
function replaceProse(p,nodes){
  const active=p.ownerDocument.activeElement,controls=$$('a,button',p);
  const origin=active&&active!==p&&p.contains(active)&&active.matches('a,button')
    ? {ordinal:controls.indexOf(active),id:active.id,href:active.getAttribute('href'),label:active.getAttribute('aria-label')}
    : null;
  p.replaceChildren(...nodes);
  if(origin){const found=$$('a,button',p),candidate=found[origin.ordinal];if(candidate&&candidate.id===origin.id&&candidate.getAttribute('href')===origin.href&&candidate.getAttribute('aria-label')===origin.label)candidate.focus({preventScroll:true})}
}

export function mountReader(root=document){
  const doc=root.ownerDocument||root,win=doc.defaultView;
  const anchors=mountReaderAnchor(doc);
  let awaitingHostReflow=false,settlingHostFonts=false,hostReflowNeedsRefresh=false,hostReflowEpoch=0;
  // Per-node caches vanish with the source DOM; never retain an app-wide
  // string-keyed cache of private descriptions. Drop these and runtime when
  // the authorized content is removed.
  let sources=new WeakMap(),rendered=new WeakMap();
  let runtime,canvasContext,scheduled=0,layoutFrame=0,fontRevision=0,unmounted=false,failed=false;
  const widths=new WeakMap(),observed=new Set();
  const observer=typeof win.ResizeObserver==='function'?new win.ResizeObserver(entries=>{
    for(const entry of entries){const width=entry.target.clientWidth;if(widths.get(entry.target)!==width){widths.set(entry.target,width);schedule()}}
  }):null;
  function emitLayout(){if(layoutFrame||unmounted)return;layoutFrame=win.requestAnimationFrame(()=>{layoutFrame=0;if(!awaitingHostReflow&&!hostReflowNeedsRefresh)anchors.restore();doc.dispatchEvent(new win.CustomEvent('inbox:reader-layout'))})}
  function observeProse(paragraphs){
    if(!observer)return;
    for(const p of observed)if(!paragraphs.has(p)){observer.unobserve(p);observed.delete(p)}
    for(const [p,width] of paragraphs){widths.set(p,width);if(!observed.has(p)){observer.observe(p);observed.add(p)}}
  }
  function visibleWidth(p){
    if(p.closest('[inert]'))return 0;
    // A closed <details> still exposes its own <summary>. Only content under
    // the concealed branch should be skipped. Check *every* ancestor, since a
    // visible inner summary may itself live in a hidden outer disclosure.
    for(let d=p.closest('details:not([open])');d;d=d.parentElement?.closest('details:not([open])')){
      const summary=Array.from(d.children).find(el=>el.tagName==='SUMMARY');
      if(!summary?.contains(p))return 0;
    }
    return p.getClientRects().length?p.clientWidth:0;
  }
  const fontFields=['fontFamily','fontSize','fontWeight','fontStyle','fontStretch','fontKerning','letterSpacing','wordSpacing'];
  function safePrevious(p){
    let previous=rendered.get(p);
    // Keyed snapshots preserve actual paragraph nodes when the source has not
    // changed. A caller that replaces their children instead must not recover
    // stale text from our WeakMap. Detect ownership of both generated wrappers.
    if(previous&&(previous.wrapper.parentNode!==p||previous.spoken.parentNode!==p||p.childNodes.length!==2)){
      rendered.delete(p);sources.delete(p);previous=undefined;
    }
    return previous;
  }
  function originalSource(p,previous){
    let source=sources.get(p);
    // A restored plain node can reuse its deterministic token/shape records.
    // If any content or inline markup changes, discard the entire old source.
    const html=previous?source?.html:p.innerHTML;
    if(!source||source.html!==html){
      const nodes=[...p.childNodes].map(n=>n.cloneNode(true)),{text,atoms}=flatten(nodes);
      source={html,nodes,text,atoms,bytes:encoder.encode(text),shapes:new Map()};sources.set(p,source);
    }
    return source;
  }
  function prepareProse({p,width,style,previous,signature}){
    if(!mode){if(!previous)return null;return {p,restore:true,nodes:sources.get(p).nodes.map(n=>n.cloneNode(true))}}
    if(previous?.signature===signature)return null;
    const source=originalSource(p,previous),{text,atoms,bytes}=source;if(!text.trim())return null;
    const e=runtime??=createReadingRuntime();
    let lines;
    if(mode&CODE){
      // All computed style strings and width were captured before any live
      // prose write. Reuse an iframe-local canvas with its original defaults
      // so even invalid font shorthand behaves like a fresh measuring canvas.
      if(canvasContext===undefined)canvasContext=doc.createElement('canvas').getContext('2d');
      const ctx=canvasContext,st=style;
      if(ctx){ctx.font='10px sans-serif';ctx.font=`${st.fontStyle} ${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;if('fontKerning'in ctx){ctx.fontKerning='auto';ctx.fontKerning=st.fontKerning}if('letterSpacing'in ctx){ctx.letterSpacing='0px';ctx.letterSpacing=st.letterSpacing==='normal'?'0px':st.letterSpacing}if('wordSpacing'in ctx){ctx.wordSpacing='0px';ctx.wordSpacing=st.wordSpacing==='normal'?'0px':st.wordSpacing}}
      const sample=text.replace(/\uE000+/g,'·').replaceAll(br,' ').trim()||'The normal text';
      const glyph=ctx?ctx.measureText(sample).width/sample.length:parseFloat(st.fontSize)*.5;
      const room=Math.max(12,Math.floor(width/Math.max(glyph,1)));
      lines=source.shapes.get(room);
      if(!lines){lines=records(e,e.reading_shape,bytes,room);if(source.shapes.size>=4)source.shapes.delete(source.shapes.keys().next().value);source.shapes.set(room,lines)}
    }else lines=[{start:0,end:text.length,kind:0}];
    const shape=[mode,...lines.flatMap(l=>[l.start,l.end,l.kind])].join(':');
    if(previous?.shape===shape){rendered.set(p,{...previous,signature,shape});return null}
    const tok=mode&CODE?(source.tokens??=records(e,e.reading_tokens,bytes)):[];
    const bio=mode&BIONIC?(source.starts??=records(e,e.reading_bionic,bytes)).filter(start=>!tok.some(t=>t.start<start.end&&start.start<t.end)):[];
    const wrapper=doc.createElement('span');wrapper.dataset.codeProse='';wrapper.dataset.readingCode=String(Boolean(mode&CODE));wrapper.dataset.readingBionic=String(Boolean(mode&BIONIC));wrapper.className=mode&CODE?'blood-code-prose':'blood-bionic-only';
    for(const l of lines){const nodes=atoms.flatMap(at=>cloneSlice(at,text,l.start,l.end,tok,bio));if(mode&CODE){const line=doc.createElement('span');line.className='blood-reading-line';line.dataset.readingDepth=l.kind;line.style.setProperty('--reading-depth',l.kind);line.append(...nodes);wrapper.append(line)}else wrapper.append(...nodes)}
    // A screen reader must receive the original unsplit words once, not
    // pronunciation fragments from syntax and Bionic focus spans.
    const spoken=doc.createElement('span');spoken.className='reader-sr';spoken.dataset.readerOriginal='';spoken.append(...source.nodes.map(n=>n.cloneNode(true)));
    wrapper.setAttribute('aria-hidden','true');return {p,nodes:[spoken,wrapper],record:{signature,shape,spoken,wrapper}};
  }
  function commitProse(plan){
    if(!plan)return;
    replaceProse(plan.p,plan.nodes);
    if(plan.restore)rendered.delete(plan.p);else rendered.set(plan.p,plan.record);
  }
  function restoreProse(paragraphs){
    for(const p of paragraphs){const previous=safePrevious(p),source=sources.get(p);if(previous&&source){replaceProse(p,source.nodes.map(n=>n.cloneNode(true)));rendered.delete(p)}}
  }
  function beforeHostFontReflow(){
    if(unmounted)return;hostReflowEpoch++;awaitingHostReflow=true;settlingHostFonts=false;hostReflowNeedsRefresh=false;anchors.before({reflow:true});
  }
  function cancelHostReflow(){awaitingHostReflow=false;settlingHostFonts=false;hostReflowNeedsRefresh=false;hostReflowEpoch++}
  function queueHostFontRefresh(){anchors.continueReflow();hostReflowNeedsRefresh=true;fontRevision++;schedule()}
  function settleHostFontReflow(){
    if(!doc.fonts?.ready)return;
    settlingHostFonts=true;const epoch=hostReflowEpoch;
    // A new face can settle after the initial host-style frame. Apply the
    // exact final font metrics and keep the same pre-change reading anchor.
    doc.fonts.ready.then(()=>{if(unmounted||epoch!==hostReflowEpoch)return;settlingHostFonts=false;queueHostFontRefresh()}).catch(()=>{if(epoch===hostReflowEpoch)settlingHostFonts=false});
  }
  function refresh({preserveAnchor=false,fontReflow=false}={}){
    if(unmounted)return false;
    // Application paints (CAS, route, lazy detail) own their own scroll
    // restoration. Only reader mode changes may request our visual anchor.
    // An intervening authoritative paint may have cancelled the pre-context
    // capture while a host frame was queued. Never restart its old font
    // continuation merely because that queued frame still carries the flag.
    fontReflow=fontReflow&&awaitingHostReflow;
    if(!preserveAnchor&&!fontReflow){anchors.cancel();cancelHostReflow()}if(fontReflow)awaitingHostReflow=false;anchors.prune();
    const paragraphs=$$('[data-blood-prose]',root);
    // Read every structurally visible target's geometry in one phase, before
    // writing wrappers. This avoids forcing layout/recalculating style once
    // per description when a large queue has been expanded.
    const visible=new Map();for(const p of paragraphs){const width=visibleWidth(p);if(width>0)visible.set(p,width)}
    observeProse(visible);
    if(!paragraphs.length){anchors.clear();cancelHostReflow();runtime=undefined;canvasContext=undefined;sources=new WeakMap();rendered=new WeakMap();emitLayout();return true}
    if(!mode&&!root.querySelector('[data-code-prose]')){if(fontReflow)settleHostFontReflow();emitLayout();return true}
    let succeeded=true;
    try{
      if(!mode)restoreProse(paragraphs);
      else{
        const measurements=[];
        for(const [p,width] of visible){
          // Preserve native links, controls and other meaningful inline objects.
          if(p.querySelector('a,button,input,select,textarea,[tabindex],[contenteditable],img,svg,math,[role]'))continue;
          const previous=safePrevious(p);let style,signature=String(mode);
          if(mode&CODE){const st=win.getComputedStyle(p);style=Object.fromEntries(fontFields.map(k=>[k,st[k]]));signature=[mode,width,fontRevision,...fontFields.map(k=>style[k])].join(':')}
          if(previous?.signature!==signature)measurements.push({p,width,style,previous,signature});
        }
        // Prepare the exact reader's output in detached nodes, then commit all
        // replacements without doing interleaved computed style/width reads.
        const plans=measurements.map(prepareProse);
        for(const plan of plans)commitProse(plan);
      }
      failed=false;
    }catch(error){
      // Fail without losing any readable text; retries start from the original.
      succeeded=false;restoreProse(paragraphs);runtime=undefined;canvasContext=undefined;
      if(!failed){failed=true;const note=doc.createElement('p');note.setAttribute('role','status');note.className='reader-feedback';note.textContent='Reading formatting unavailable. Original text is shown.';root.querySelector('.workspace')?.prepend(note);win.setTimeout(()=>note.remove(),4500)}
    }
    if(fontReflow)settleHostFontReflow();emitLayout();return succeeded;
  }
  function schedule(){if(unmounted||scheduled)return;scheduled=win.requestAnimationFrame(()=>{scheduled=0;hostReflowNeedsRefresh=false;refresh({preserveAnchor:true})})}
  function fontsChanged(){if(settlingHostFonts){queueHostFontRefresh();return}fontRevision++;schedule()}
  function copy(e){
    const s=win.getSelection();if(!s||s.rangeCount!==1||s.isCollapsed||!e.clipboardData)return;
    const r=s.getRangeAt(0),p=(r.startContainer.nodeType===Node.ELEMENT_NODE?r.startContainer:r.startContainer.parentElement)?.closest('[data-code-prose]');
    if(p?.contains(r.endContainer)){e.clipboardData.setData('text/plain',r.toString());e.preventDefault();return}
    // Selecting a whole formatted paragraph or several paragraphs must not
    // copy the accessibility-only original a second time. Plain native
    // selections untouched by the reader keep their usual clipboard behavior.
    if(!$$('[data-reader-original]',root).some(n=>r.intersectsNode(n)))return;
    const fragment=r.cloneContents();for(const n of $$('[data-reader-original]',fragment))n.remove();
    let text='';const blocks=new Set(['P','DIV','LI','UL','OL','SECTION','ARTICLE','SUMMARY','DETAILS','H1','H2','H3','H4','H5','H6','HEADER']);
    const newline=()=>{if(text&&!text.endsWith('\n'))text+='\n'};
    function visit(n){if(n.nodeType===Node.TEXT_NODE){text+=n.data;return}if(n.nodeType!==Node.ELEMENT_NODE&&n.nodeType!==Node.DOCUMENT_FRAGMENT_NODE)return;if(n.tagName==='BR'){text+='\n';return}const block=blocks.has(n.tagName);if(block)newline();for(const ch of n.childNodes)visit(ch);if(block)newline()}
    visit(fragment);e.clipboardData.setData('text/plain',text.replace(/\n$/,''));e.preventDefault();
  }
  root.addEventListener('toggle',schedule,true);root.addEventListener('copy',copy);
  win.addEventListener('resize',schedule,{passive:true});
  doc.fonts?.ready.then(()=>{if(!unmounted)fontsChanged()});doc.fonts?.addEventListener('loadingdone',fontsChanged);doc.fonts?.addEventListener('loadingerror',fontsChanged);
  return {refresh,beforeHostFontReflow,teardown(){unmounted=true;cancelHostReflow();anchors.teardown();win.cancelAnimationFrame(scheduled);win.cancelAnimationFrame(layoutFrame);observer?.disconnect();observed.clear();root.removeEventListener('toggle',schedule,true);root.removeEventListener('copy',copy);win.removeEventListener('resize',schedule);doc.fonts?.removeEventListener('loadingdone',fontsChanged);doc.fonts?.removeEventListener('loadingerror',fontsChanged);runtime=undefined;canvasContext=undefined;sources=new WeakMap();rendered=new WeakMap()}};
}
