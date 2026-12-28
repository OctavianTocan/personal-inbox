// A reading preference changes layout, not navigation. Preserve the actual
// visible row or character when the reader changes its exact line structure.
// This helper has no source persistence, focus changes or disclosure writes.
export function mountReaderAnchor(doc=document){
  const win=doc.defaultView;
  const paneSelector='#list-pane,#inspector-pane';
  const gestures=new WeakMap(),last=new Map();
  let pending=new Map(),closed=false;
  const gesture=pane=>gestures.get(pane)||0;
  const output=p=>p.querySelector('[data-code-prose]')||p;
  const sourceKey=p=>p.getAttribute('data-prose-key');
  const elementKey=e=>e.getAttribute('data-ui-key')||e.getAttribute('data-preserve-key');
  function structurallyVisible(el){
    if(el.closest('[hidden],[inert]'))return false;
    for(let d=el.closest('details:not([open])');d;d=d.parentElement?.closest('details:not([open])')){
      const summary=Array.from(d.children).find(child=>child.tagName==='SUMMARY');
      if(!summary?.contains(el))return false;
    }
    return el.getClientRects().length>0;
  }
  function viewport(pane){
    const r=pane.getBoundingClientRect();
    return {width:pane.clientWidth,height:pane.clientHeight,x:r.left,y:r.top,windowWidth:win.innerWidth,windowHeight:win.innerHeight};
  }
  const sameViewport=(a,b)=>a&&b&&Object.keys(a).every(k=>Math.abs(a[k]-b[k])<1);
  const sameWindow=(a,b)=>a&&b&&Math.abs(a.windowWidth-b.windowWidth)<1&&Math.abs(a.windowHeight-b.windowHeight)<1;
  function ready(pane){
    // Accordion motion has its own active visual anchor. A simultaneous
    // reader toggle must not compete with that animation's scroll ownership.
    return pane.isConnected&&structurallyVisible(pane)&&pane.clientWidth>0&&pane.clientHeight>0&&!pane.querySelector('details[data-motion]');
  }
  function caretAt(x,y){
    const native=doc.caretRangeFromPoint?.(x,y);if(native)return native;
    const pos=doc.caretPositionFromPoint?.(x,y);if(!pos)return null;
    const r=doc.createRange();r.setStart(pos.offsetNode,pos.offset);r.collapse(true);return r;
  }
  function charRect(root,offset){
    const walker=doc.createTreeWalker(root,win.NodeFilter.SHOW_TEXT);let lastNode;
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      if(!n.length)continue;lastNode=n;
      if(offset>=n.length){offset-=n.length;continue}
      // Do not bisect a surrogate pair when measuring a visible character.
      let from=offset,to=offset+1;const unit=n.data.charCodeAt(from);
      if(unit>=0xdc00&&unit<=0xdfff&&from>0){const prev=n.data.charCodeAt(from-1);if(prev>=0xd800&&prev<=0xdbff)from--}
      else if(unit>=0xd800&&unit<=0xdbff&&to<n.length){const next=n.data.charCodeAt(to);if(next>=0xdc00&&next<=0xdfff)to++}
      const r=doc.createRange();r.setStart(n,from);r.setEnd(n,to);return [...r.getClientRects()].find(box=>box.height>0)||null;
    }
    if(lastNode){const r=doc.createRange();r.setStart(lastNode,lastNode.length);r.collapse(true);return [...r.getClientRects()].find(box=>box.height>0)||null}
    return null;
  }
  function valid(anchor){
    const {pane}=anchor;
    if(!pane.isConnected||anchor.hash!==win.location.hash||anchor.gesture!==gesture(pane))return false;
    if(anchor.focused){
      // Host font reflow may reconcile the actual focused control. Keep its
      // exact scoped identity/destination only while it is still the focus;
      // never scroll back to a control after a new gesture or host focus.
      const active=doc.activeElement;
      if(!doc.hasFocus()||!active?.isConnected||!pane.contains(active)||elementKey(active)!==anchor.key||active.tagName!==anchor.tag||active.getAttribute('href')!==anchor.href)return false;
      anchor.node=active;return true;
    }
    // The reconciler preserves a prose node only if its exact original text
    // agrees, not just its hash. The extra transient equality check protects
    // a source change made without reconciliation too. It is never persisted.
    if(anchor.kind==='prose')return anchor.node.isConnected&&pane.contains(anchor.node)&&sourceKey(anchor.node)===anchor.key&&output(anchor.node).textContent===anchor.text;
    return anchor.node.isConnected&&pane.contains(anchor.node)&&elementKey(anchor.node)===anchor.key;
  }
  function position(anchor){
    if(!valid(anchor)||!structurallyVisible(anchor.node))return null;
    return anchor.kind==='prose'?charRect(output(anchor.node),anchor.offset):anchor.node.getBoundingClientRect();
  }
  function captureFocused(pane){
    if(!ready(pane)||!doc.hasFocus())return null;
    const node=doc.activeElement;
    if(!node||!pane.contains(node)||!node.matches('a[href],button,summary,input,select,textarea,[tabindex]')||!structurallyVisible(node))return null;
    const key=elementKey(node),r=node.getBoundingClientRect(),pr=pane.getBoundingClientRect();
    // Only a genuinely visible focused control owns font reflow. An already
    // offscreen focus must not displace the person's passive reading anchor.
    if(!key||r.height<=0||r.top<pr.top-.5||r.bottom>pr.bottom+.5)return null;
    return {pane,node,key,kind:'element',relative:r.top-pr.top,hash:win.location.hash,gesture:gesture(pane),viewport:viewport(pane),focused:true,tag:node.tagName,href:node.getAttribute('href')};
  }
  function capture(pane){
    if(!ready(pane)||pane.scrollTop<=1)return null;
    const pr=pane.getBoundingClientRect(),size=viewport(pane),previous=last.get(pane);
    // Keep the *same* character over successive mode toggles. Re-selecting a
    // nearby word after a structural wrap would slowly drift across the text.
    if(previous&&!previous.anchor.focused&&valid(previous.anchor)&&sameViewport(previous.anchor.viewport,size)&&Math.abs(previous.scroll-pane.scrollTop)<1.5){
      const r=position(previous.anchor);if(r&&r.bottom>pr.top&&r.top<pr.bottom)return previous.anchor;
    }
    const make=(node,key,kind,relative,extra={})=>({pane,node,key,kind,relative,hash:win.location.hash,gesture:gesture(pane),viewport:size,...extra});
    const pointY=pr.top+Math.min(90,pr.height/5),xs=[pr.left+Math.min(64,pr.width/4),pr.left+pr.width/2,pr.left+pr.width*.75];
    const hits=(x,y)=>doc.elementsFromPoint?.(x,y)||[];
    // A visible list title is the meaningful overview anchor. A long detail
    // (or a summary already scrolled above the viewport) anchors its prose.
    if(pane.id==='list-pane')for(const x of xs){
      const row=hits(x,pointY).map(e=>e.closest('summary.work-summary')).find(e=>e&&pane.contains(e));
      if(row&&structurallyVisible(row)){
        const r=row.getBoundingClientRect(),key=elementKey(row);
        if(key&&r.top>=pr.top&&r.top<pr.bottom)return make(row,key,'element',r.top-pr.top);
      }
    }
    for(const y of [pointY,pointY+20,pointY-20,pr.top+8])for(const x of xs){
      if(y<pr.top||y>=pr.bottom)continue;
      const p=hits(x,y).map(e=>e.closest('[data-blood-prose]')).find(e=>e&&pane.contains(e));
      if(!p||!structurallyVisible(p))continue;
      const key=sourceKey(p);if(!key)continue;
      const root=output(p),caret=caretAt(x,y);
      if(!caret||!root.contains(caret.startContainer))continue;
      const ancestor=caret.startContainer.nodeType===win.Node.ELEMENT_NODE?caret.startContainer:caret.startContainer.parentElement;
      if(ancestor?.closest('[data-reader-original]'))continue;
      const preceding=doc.createRange();preceding.selectNodeContents(root);preceding.setEnd(caret.startContainer,caret.startOffset);
      const offset=preceding.toString().length,r=charRect(root,offset);
      if(!r||r.bottom<=pr.top||r.top>=pr.bottom)continue;
      return make(p,key,'prose',r.top-pr.top,{offset,text:root.textContent});
    }
    // A source label/action or disclosure may be what is visible instead of
    // prose. Anchor it without opening anything or moving keyboard focus.
    for(const x of xs){
      const node=hits(x,pointY).map(e=>e.closest('summary[data-ui-key],[data-preserve-key]')).find(e=>e&&pane.contains(e)&&structurallyVisible(e));
      if(!node)continue;const key=elementKey(node),r=node.getBoundingClientRect();
      if(key&&r.bottom>pr.top&&r.top<pr.bottom)return make(node,key,'element',r.top-pr.top);
    }
    return null;
  }
  function before({reflow=false}={}){
    if(closed)return;
    const next=new Map();
    for(const pane of doc.querySelectorAll(paneSelector))try{
      const existing=pending.get(pane),size=viewport(pane);
      // Two very rapid clicks may share one animation frame. Keep the first
      // visual anchor unless a new gesture or viewport/route invalidates it.
      // A host font-only reflow may change pane geometry, but never owns an
      // actual window/IME resize. Its reason stays explicit for this capture.
      const usable=existing&&(!existing.focused||reflow)&&ready(pane)&&valid(existing)&&(existing.reflow?sameWindow(existing.viewport,size):sameViewport(existing.viewport,size));
      const focused=reflow?captureFocused(pane):null;
      const anchor=usable&&existing.focused?existing:focused||(usable?existing:capture(pane));
      if(anchor)next.set(pane,{...anchor,reflow:reflow||Boolean(usable&&existing.reflow)});
    }catch{last.delete(pane)} // A host without caret geometry still reads normally.
    if(reflow)for(const [pane,entry] of last)if(entry.anchor.reflow&&!next.has(pane))last.delete(pane);
    pending=next;
  }
  function continueReflow(){
    if(closed)return;
    // A font face may finish loading after the first reflow frame. Reuse the
    // exact same original anchor, not a new character under already reflowed
    // text. Actual user gestures or external renders invalidate this state.
    for(const [pane,entry] of last)try{
      const anchor=entry.anchor;if(pending.has(pane)||!anchor.reflow||!ready(pane)||pane.scrollTop<=1&&!anchor.focused||!valid(anchor)||!sameWindow(anchor.viewport,viewport(pane)))continue;
      pending.set(pane,anchor);
    }catch{last.delete(pane)}
  }
  function restore(){
    if(closed||!pending.size)return;
    const work=pending;pending=new Map();
    for(const [pane,anchor] of work)try{
      const size=viewport(pane),geometryOK=anchor.reflow?sameWindow(anchor.viewport,size):sameViewport(anchor.viewport,size);
      if(!ready(pane)||!valid(anchor)||!geometryOK){last.delete(pane);continue}
      const r=position(anchor);if(!r){last.delete(pane);continue}
      // A larger font can shorten the unobscured pane. Keep the chosen reading
      // origin in view rather than restoring an offset below its new edge.
      const relative=anchor.reflow?Math.max(0,Math.min(anchor.relative,Math.max(0,size.height-Math.min(r.height,size.height)))):anchor.relative;
      const delta=r.top-pane.getBoundingClientRect().top-relative;
      // The browser may already have compensated part of the change. Correct
      // only the remaining visual offset, never animate or move focus.
      if(Number.isFinite(delta)&&Math.abs(delta)>.05)pane.scrollTop+=delta;
      last.set(pane,{anchor:{...anchor,viewport:size,relative},scroll:pane.scrollTop});
    }catch{last.delete(pane)} // Reader layout notification still proceeds.
  }
  function prune(){
    for(const [pane,entry] of last)if(!valid(entry.anchor))last.delete(pane);
    for(const [pane,anchor] of pending)if(!valid(anchor))pending.delete(pane);
  }
  function userGesture(e){
    const target=e.target?.nodeType===win.Node.ELEMENT_NODE?e.target:e.target?.parentElement;
    const pane=target?.closest(paneSelector);if(!pane)return;
    gestures.set(pane,gesture(pane)+1);last.delete(pane);pending.delete(pane);
  }
  for(const event of ['pointerdown','wheel','touchmove','keydown'])doc.addEventListener(event,userGesture,{capture:true,passive:true});
  return {before,continueReflow,restore,prune,cancel(){pending.clear();for(const [pane,entry] of last)if(entry.anchor.reflow)last.delete(pane)},clear(){pending.clear();last.clear()},teardown(){closed=true;pending.clear();last.clear();for(const event of ['pointerdown','wheel','touchmove','keydown'])doc.removeEventListener(event,userGesture,true)}};
}
