/** Generic phone focus engine, shared with a web implementation.
 * Retains its exact geometry, hysteresis, morph, capture/hold/direct-touch
 * recognition, audio/haptics, and reduced-motion behavior. Host seams: active
 * scrollport/tree selectors, dynamic authorization-safe rows, semantic menu,
 * and offline click bytes. The two intentionally requested timing changes
 * are the configurable 1100ms idle and 170ms fade. No app data stored here.
 */
export const FOCUS_IDLE_MS=1100,FOCUS_FADE_MS=170;
export function mountPhoneFocus({scrollport,work,rowsSelector,branchSelector,isActive=()=>true,groupFor=null,depthFor=null,menu,decodeSounds,idleDelay=FOCUS_IDLE_MS,fadeDuration=FOCUS_FADE_MS}){
 const $$=(selector,root=document)=>[...root.querySelectorAll(selector)];
 const noop={refresh(){},clear(){},teardown(){}};
 if(!work||!scrollport||typeof IntersectionObserver!=='function')return noop;
 const mobile=matchMedia('(max-width:639px) and (orientation:portrait) and (pointer:coarse) and (hover:none)');
 const reduce=matchMedia('(prefers-reduced-motion: reduce)');
 const abort=new AbortController(),on=(node,type,handler,options={})=>node?.addEventListener(type,handler,typeof options==='boolean'?{capture:options,signal:abort.signal}:{...options,signal:abort.signal});
 let touchSeen=false,disposed=false;
 const eligible=()=>!disposed&&isActive()&&innerWidth<=639&&innerHeight>=innerWidth&&(mobile.matches||touchSeen||document.documentElement.dataset.hostPlatform==='mobile'&&document.documentElement.dataset.hostTouch==='true');
 let rows=[],indent=[];const known=new Set(),visible=new Set();
 const controls='a,button,summary,input,select,textarea,label,[contenteditable],[role=button],[role=link],[role=menuitem],[role=checkbox],[role=switch],[role=tab],[role=slider],[role=combobox],[role=textbox],[aria-haspopup],[data-blood-op]';
 const media='video,audio,figure,canvas';
 let selected=null,observer=null,resize=null,frame=0,gesture=null,lastScroll=-Infinity,lastBuzz=-Infinity,regionOn=false,layoutDirty=true;
 let outline=null,homeBox=null,motion=null,pressRow=null,pressOrigin=null,pressTimer=0,idleTimer=0,idleMotion=null;
 function busy(){return !!(document.querySelector('dialog[open],:popover-open')||document.getSelection()?.isCollapsed===false||menu?.isOpen?.())}
 function primary(row,box){
  if(!known.has(row))return false;
  if(row.matches('summary'))return true;
  return box.height>=40&&box.width>=Math.min(156,scrollport.clientWidth*.44);
 }
 function intent(target){
  if(!(target instanceof Element)||!work.contains(target)||target.closest(media))return null;
  const control=target.closest(controls);
  if(!control)return target.closest('img,svg,[role=img]')?null:{row:null};
  return known.has(control)&&primary(control,control.getBoundingClientRect())?{row:control}:null;
 }
 function group(row){
  if(groupFor)return groupFor(row);
  const root=row.closest('details[data-tree-root]');
  let folder=row.closest('details');if(!folder||!root)return root??row.closest('section')??row;
  for(let parent=folder.parentElement?.closest('details');folder!==root&&parent&&parent!==root;parent=folder.parentElement?.closest('details'))folder=parent;
  return folder;
 }
 function depth(node){
  if(depthFor)return depthFor(node);
  let n=0;for(let f=node.closest('details');f;f=f.parentElement?.closest('details')){if(f.hasAttribute('data-tree-root'))return n;n++}
  return 0;
 }
 function palette(){
  // The actual disclosures define hierarchy. A branch leads to children at
  // one level deeper; action links have their own distinct hue.
  for(const row of rows){row.dataset.phoneDepth=String((depth(row)+(row.matches('a')?1:0))%6);row.dataset.phoneKind=row.matches('a')?'link':'folder'}
  for(const node of indent)node.dataset.phoneDepth=String((depth(node)+1)%6);
  scrollport.dataset.phoneRainbow='';
 }
 function region(){
  const v=scrollport.getBoundingClientRect(),top=Math.max(0,v.top),bottom=Math.min(innerHeight,v.bottom),height=bottom-top;
  const focus=top+height*.43,w=work.getBoundingClientRect(),end=scrollport.scrollHeight-scrollport.clientHeight-scrollport.scrollTop;
  // A small enter/exit margin makes real endpoints direct without flickering
  // near them. Header/footer can still be partly visible in a valid tree region.
  const margin=regionOn?18:34,inset=regionOn?-12:8;
  regionOn=eligible()&&height>0&&scrollport.scrollTop>margin&&end>margin&&focus>=w.top+inset&&focus<=w.bottom-inset;
  return {on:regionOn,top,bottom,height,focus};
 }
 function buzz(pattern){
  const now=performance.now();
  if(!regionOn||now-lastBuzz<130||reduce.matches||document.visibilityState!=='visible'||!navigator.userActivation?.hasBeenActive||typeof navigator.vibrate!=='function')return;
  lastBuzz=now;try{navigator.vibrate(pattern)}catch{}
 }
 // Short, source-attributed nonmusical key clicks. No WebAudio context or network
 // request before an intentional, trusted activation on this phone preview.
 const soundFiles=['soft-letter1.wav','soft-letter2.wav','soft-letter3.wav','soft-button1.wav','click-letter1.wav'];
 let soundOn=true,audioContext=null,soundLoading=null,soundBuffers=null,lastSound=-Infinity,lastSample=-1;
 try{soundOn=localStorage.getItem('inbox.phone-focus-sound.v1')!=='off'}catch{}
 function soundLabel(){return 'Click sounds: '+(soundOn?'on':'off')}
 function updateSoundButton(b){if(!b)return;b.textContent=soundLabel();if(b.getAttribute('role')==='menuitemcheckbox')b.setAttribute('aria-checked',String(soundOn));else b.setAttribute('aria-pressed',String(soundOn))}
 function toggleSound(b){soundOn=!soundOn;try{localStorage.setItem('inbox.phone-focus-sound.v1',soundOn?'on':'off')}catch{};window.dispatchEvent(new CustomEvent('phone-focus-sound-change',{detail:soundOn}));updateSoundButton(b);if(soundOn)unlockSound()}
 function unlockSound(){
  if(!eligible()||!soundOn||document.visibilityState!=='visible'||navigator.userActivation?.hasBeenActive===false)return;
  try{
   if(!audioContext){const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)return;audioContext=new Audio()}
   if(audioContext.state==='suspended')void audioContext.resume().catch(()=>{});
   if(!soundLoading&&decodeSounds)soundLoading=decodeSounds(audioContext,soundFiles).then(x=>{soundBuffers=x;return x}).catch(()=>{soundLoading=null;return null});
  }catch{}
 }
 function clickSound(){
  if(!eligible()||!soundOn||!audioContext||document.visibilityState!=='visible')return;
  const now=performance.now();if(now-lastSound<110)return;lastSound=now;
  let index=Math.floor(Math.random()*soundFiles.length);if(index===lastSample)index=(index+1)%soundFiles.length;lastSample=index;
  function play(){
   if(!soundOn||!eligible()||!soundBuffers||audioContext.state!=='running'||performance.now()-now>200)return;
   try{const source=audioContext.createBufferSource(),gain=audioContext.createGain();source.buffer=soundBuffers[index];gain.gain.value=.42;source.connect(gain);gain.connect(audioContext.destination);source.onended=()=>{source.disconnect();gain.disconnect()};source.start()}catch{}
  }
  if(soundBuffers)play();else soundLoading?.then(play);
 }
 // Track direct controls separately. Their real click, never pointerdown or
 // a drag, can play a click. Suppress just the transient touch tint on small
 // direct links/reader toggles so a scroll that starts over one stays quiet.
 let directTap=null,directOrigin=null;
 function directControl(target){return target instanceof Element?target.closest('a,button,summary,[role=button]'):null}
 function resetDirectOrigin(){directOrigin?.removeAttribute('data-phone-direct-origin');directOrigin=null}
 function directEvent(e,focusAvailable,hit){
  if(e.type==='pointerdown'){
   directTap=null;resetDirectOrigin();
   const target=directControl(e.target);
   if(e.pointerType!=='touch'||!e.isPrimary||e.button!==0||!target||(focusAvailable&&hit))return;
   directTap={id:e.pointerId,target,x:e.clientX,y:e.clientY,start:performance.now(),scroll:scrollport.scrollTop,ready:false,cancelled:false};
   if(focusAvailable&&(target.matches('a')||target.matches('[data-reading-bit]'))){directOrigin=target;target.dataset.phoneDirectOrigin=''}
   return;
  }
  if(e.type==='click'){
   const tap=directTap;directTap=null;
   if(tap?.ready&&!tap.cancelled&&e.isTrusted&&e.detail!==0&&directControl(e.target)===tap.target&&performance.now()-tap.end<350&&scrollport.scrollTop===tap.scroll){
    resetDirectOrigin();clickSound();
   }
   return;
  }
  if(!directTap||e.pointerId!==directTap.id)return;
  if(e.type==='pointercancel'||Math.hypot(e.clientX-directTap.x,e.clientY-directTap.y)>9||scrollport.scrollTop!==directTap.scroll)directTap.cancelled=true;
  if(e.type==='pointerup'){directTap.end=performance.now();directTap.ready=!directTap.cancelled&&directTap.end-directTap.start<=280&&directControl(e.target)===directTap.target}
 }
 function disclosed(row){
  for(let f=row.closest('details');f;f=f.parentElement?.closest('details')){
   if(!f.open&&row!==f.querySelector(':scope > summary'))return false;
  }
  return row.isConnected&&getComputedStyle(row).visibility==='visible';
 }
 // A native browser/OS context menu cannot be redirected by a synthetic
 // event. Hold on the outlined action opens the existing accessible page
 // popover, with the selected disclosure or actual link as its owner.
 let holdTimer=0,held=null;
 function stopHold(){clearTimeout(holdTimer);holdTimer=0}
 function selectedLabel(row){
  const label=row.querySelector('h2,strong')??row.querySelector('[data-tree-label]')??row;
  return label.textContent.trim().replace(/\s+/g,' ');
 }
 function focusedMenu(row){
  if(!menu||!row?.isConnected||document.getSelection()?.isCollapsed===false)return false;
  const label=selectedLabel(row);if(!label)return false;
  return !!menu.open({row,label,soundOn,soundLabel:soundLabel(),toggleSound:button=>toggleSound(button),invoke:()=>{unlockSound();clickSound();row.click()},folder:row.matches('summary,button[data-field-toggle]'),expanded:row.matches('summary')?row.parentElement?.open:row.getAttribute('aria-expanded')==='true'});
 }
 function selectableAt(e){
  const target=e.target;if(!(target instanceof Element)||target.closest('summary,button[data-field-toggle],a.field-tree-action,a.field-opener'))return false;
  const caret=document.caretPositionFromPoint?.(e.clientX,e.clientY);
  const fallback=!caret&&document.caretRangeFromPoint?.(e.clientX,e.clientY);
  const node=caret?.offsetNode??fallback?.startContainer,offset=caret?.offset??fallback?.startOffset;
  if(node?.nodeType!==Node.TEXT_NODE||!node.data.trim()||getComputedStyle(node.parentElement).userSelect==='none')return false;
  const range=document.createRange();
  for(const i of [offset,offset-1]){
   if(i<0||i>=node.length||!/\S/.test(node.data[i]))continue;
   range.setStart(node,i);range.setEnd(node,i+1);
   const r=range.getBoundingClientRect();if(e.clientX>=r.left-1&&e.clientX<=r.right+1&&e.clientY>=r.top&&e.clientY<=r.bottom)return true;
  }
  return false;
 }
 // Idle selection is retained for hysteresis, not for invisible activation.
 // Do not redirect a gesture when the outline has faded, including a fade
 // that completes between the initial touch and the recognized tap/hold.
 function focusVisible(){return !!(selected&&outline&&!outline.hidden&&Number(getComputedStyle(outline).opacity)>.05)}
 function gestureTarget(tap){return tap.redirect&&selected===tap.row&&focusVisible()?tap.row:tap.hit}
 function validHold(tap){return gesture===tap&&tap.holdAllowed&&!tap.end&&!tap.cancelled&&(!tap.redirect||selected===tap.row)&&!!gestureTarget(tap)&&region().on&&!busy()&&scrollport.scrollTop===tap.scroll}
 function performHold(tap){
  stopHold();if(!validHold(tap))return false;
  held={id:tap.id,x:tap.x,y:tap.y,start:performance.now(),end:0};
  const row=gestureTarget(tap);tap.held=true;tap.cancelled=true;confirmPress(row);buzz(14);
  if(!focusedMenu(row)){held=null;clearPress();return false}
  clearPress();return true;
 }
 // Capture the platform context event before the page's ordinary bubble
 // handler. Never fake an OS link menu; direct controls keep that handler.
 on(document,'contextmenu',e=>{
  if(!eligible()||!e.isTrusted||!scrollport.contains(e.target))return;
  if(held&&Math.hypot(e.clientX-held.x,e.clientY-held.y)<28){blockClick(e);return}
  const tap=gesture;
  if(!tap?.holdAllowed||!scrollport.contains(e.target)||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>24||document.getSelection()?.isCollapsed===false)return;
  if(!tap.cancelled&&performance.now()-tap.start>=280&&performHold(tap)){blockClick(e);return}
  if(tap.cancelled&&!tap.end)blockClick(e);
 },true);
 // Some engines deliver a click after their long-press lifecycle. Suppress
 // only that trusted trailing release; the next deliberate pointerdown,
 // keyboard action or direct menu choice keeps normal semantics.
 on(document,'pointerdown',()=>{if(held)held=null},{capture:true,passive:true});
 for(const type of ['pointerup','pointercancel'])on(document,type,e=>{if(held&&held.id===e.pointerId){held.end=performance.now();held.x=e.clientX;held.y=e.clientY}},{capture:true,passive:true});
 on(document,'click',e=>{
  if(!held||!e.isTrusted||e.detail===0||!scrollport.contains(e.target))return;
  const prior=held;if(prior.end&&performance.now()-prior.end<500&&Math.hypot(e.clientX-prior.x,e.clientY-prior.y)<28){held=null;gesture=null;blockClick(e)}
 },true);
 function contentBox(rect){
  const v=scrollport.getBoundingClientRect();
  return {x:rect.left-v.left-scrollport.clientLeft+scrollport.scrollLeft,y:rect.top-v.top-scrollport.clientTop+scrollport.scrollTop,w:rect.width,h:rect.height};
 }
 function objectBox(row){
  if(!row||!disclosed(row))return null;
  const outer=row.getBoundingClientRect();let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  function add(rect){
   const x1=Math.max(outer.left,rect.left),y1=Math.max(outer.top,rect.top),x2=Math.min(outer.right,rect.right),y2=Math.min(outer.bottom,rect.bottom);
   if(x2-x1<1.5||y2-y1<2)return;
   l=Math.min(l,x1);t=Math.min(t,y1);r=Math.max(r,x2);b=Math.max(b,y2);
  }
  const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT),range=document.createRange();
  for(let n=walker.nextNode();n;n=walker.nextNode()){
   if(!n.data.trim()||getComputedStyle(n.parentElement).visibility!=='visible')continue;
   range.setStart(n,n.data.search(/\S/));range.setEnd(n,n.data.trimEnd().length);
   for(const rect of range.getClientRects())add(rect);
  }
  for(const icon of row.querySelectorAll('svg,img'))if(getComputedStyle(icon).visibility==='visible')for(const rect of icon.getClientRects())add(rect);
  if(!Number.isFinite(l))return null;
  l=Math.max(outer.left,l-3);r=Math.min(outer.right,r+3);t=Math.max(outer.top,t-3);b=Math.min(outer.bottom,b+3);
  if(r-l<4||b-t<4)return null;
  // Do not clip or recalculate to the viewport boundary as it scrolls. The
  // existing scrollport clips the outline together with the target itself.
  return contentBox({left:l,top:t,width:r-l,height:b-t});
 }
 function props(box){return {left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'}}
 function closeEnough(a,b){return !!(a&&b&&['x','y','w','h'].every(k=>Math.abs(a[k]-b[k])<.7))}
 function stopMotion(){motion?.cancel();motion=null}
 function hidden(){stopMotion();homeBox=null;if(outline)outline.hidden=true}
 function cancelIdle(){clearTimeout(idleTimer);idleTimer=0;idleMotion?.cancel();idleMotion=null;outline?.removeAttribute('data-phone-idle')}
 function scheduleIdle(){
  clearTimeout(idleTimer);idleTimer=setTimeout(()=>{
   idleTimer=0;if(!selected||!outline)return;
   outline.dataset.phoneIdle='';
   if(!reduce.matches&&!outline.hidden&&!outline.hasAttribute('data-phone-pressed'))idleMotion=outline.animate([{opacity:1},{opacity:0}],{duration:fadeDuration,easing:'ease-out'});
  },idleDelay);
 }
 function renderedBox(){return outline&&!outline.hidden?{box:contentBox(outline.getBoundingClientRect()),color:getComputedStyle(outline).borderTopColor,opacity:Number(getComputedStyle(outline).opacity)}:null}
 function draw(from=null){
  layoutDirty=false;
  if(!outline||!selected||selected.matches(':focus-visible')){hidden();return}
  const to=objectBox(selected);if(!to){hidden();return}
  // Same target: a native scroll moves both boxes together, without repeated
  // animation or subpixel rewrites. Repaint only after genuine layout changes.
  if(!from&&!outline.hidden&&closeEnough(homeBox,to))return;
  stopMotion();homeBox=to;outline.hidden=false;Object.assign(outline.style,props(to));
  if(from&&!reduce.matches&&(!closeEnough(from.box,to)||from.opacity<.95)){
   // Capture the current rendered pose before retargeting. Rapid reversal
   // starts exactly where the one visible outline is, rather than snapping
   // back to a stale start or leaving a second fading outline.
   const toColor=getComputedStyle(outline).borderTopColor;
   motion=outline.animate([{...props(from.box),borderColor:from.color,opacity:Math.max(.15,from.opacity)},{...props(to),borderColor:toColor,opacity:1}],{duration:165,easing:'cubic-bezier(.2,.8,.2,1)'});
  }
 }
 function clearPress(){
  clearTimeout(pressTimer);pressTimer=0;pressRow?.removeAttribute('data-phone-target-pressed');pressRow=null;outline?.removeAttribute('data-phone-pressed');
 }
 function showPress(row){
  clearPress();const acknowledgeOutline=row===selected&&focusVisible();pressRow=row;row.setAttribute('data-phone-target-pressed','');
  if(acknowledgeOutline){idleMotion?.cancel();idleMotion=null;outline?.setAttribute('data-phone-pressed','')}
 }
 function confirmPress(row){showPress(row);pressTimer=setTimeout(clearPress,115)}
 function origin(row){pressOrigin?.removeAttribute('data-phone-press-origin');pressOrigin=row;row?.setAttribute('data-phone-press-origin','')}
 function cancelGesture(){if(gesture)gesture.cancelled=true;stopHold();clearPress()}
 function clear(){selected?.removeAttribute('data-phone-focus');selected=null;scrollport.removeAttribute('data-phone-focus-active');cancelGesture();origin(null);cancelIdle();hidden()}
 function setSelected(next){
  if(next===selected){if(layoutDirty)draw();return}
  const previous=selected,from=renderedBox();
  previous?.removeAttribute('data-phone-focus');selected=next;if(gesture?.redirect&&gesture.row!==next)cancelGesture();clearPress();cancelIdle();
  if(!next){scrollport.removeAttribute('data-phone-focus-active');origin(null);hidden();return}
  next.setAttribute('data-phone-focus','');scrollport.dataset.phoneFocusActive='';
  outline.dataset.phoneDepth=next.dataset.phoneDepth;outline.dataset.phoneKind=next.dataset.phoneKind;
  draw(from);scheduleIdle();
  if(performance.now()-lastScroll<180){buzz(previous&&group(previous)!==group(next)?[8,18,6]:6);if(previous)clickSound()}
 }
 function pick(){
  frame=0;const v=region();if(!v.on||busy()){clear();return}
  const band=Math.min(120,v.height*.18);let nearest=null,best=Infinity,previous=Infinity;
  for(const row of visible){
   if(!disclosed(row))continue;
   const box=row.getBoundingClientRect(),shown=Math.min(box.bottom,v.bottom)-Math.max(box.top,v.top);
   if(!primary(row,box)||box.width<24||shown<Math.min(24,box.height*.5)||box.height<24)continue;
   const distance=Math.abs((box.top+box.bottom)/2-v.focus);
   if(row===selected)previous=distance;
   if(distance<best){nearest=row;best=distance}
  }
  setSelected(previous<=band+22&&previous<=best+22?selected:best<=band?nearest:null);
 }
 function queue(){if(eligible()&&!frame)frame=requestAnimationFrame(pick)}
 function reflow(){layoutDirty=true;queue()}
 function activateMode(){
  if(!eligible()){
   observer?.disconnect();observer=null;resize?.disconnect();resize=null;visible.clear();cancelAnimationFrame(frame);frame=0;regionOn=false;clear();gesture=null;
   outline?.remove();outline=null;resetDirectOrigin();directTap=null;held=null;stopHold();return;
  }
  if(!observer){
   outline=document.createElement('div');outline.className='blood-phone-focus-outline';outline.setAttribute('aria-hidden','true');outline.hidden=true;scrollport.append(outline);
   observer=new IntersectionObserver(entries=>{
    for(const entry of entries)entry.isIntersecting?visible.add(entry.target):visible.delete(entry.target);
    queue();
   },{root:scrollport,threshold:[0,.5,1]});
   for(const row of rows)observer.observe(row);
   if(typeof ResizeObserver==='function'){resize=new ResizeObserver(reflow);resize.observe(work)}
  }
  reflow();
 }
 function refreshRows(){
  if(disposed)return;
  const next=$$(rowsSelector,work).filter(r=>!r.hidden&&r.getAttribute('aria-hidden')!=='true'),set=new Set(next);
  for(const old of known)if(!set.has(old)){observer?.unobserve(old);visible.delete(old);old.removeAttribute('data-phone-focus');old.removeAttribute('data-phone-target-pressed');old.removeAttribute('data-phone-press-origin');if(selected===old){selected=null;scrollport.removeAttribute('data-phone-focus-active');hidden();cancelIdle();cancelGesture()}}
  for(const row of next)if(!known.has(row))observer?.observe(row);
  known.clear();for(const row of next)known.add(row);rows=next;indent=$$(branchSelector,work);palette();activateMode();reflow();
 }
 function scroll(){if(!eligible())return;lastScroll=performance.now();if(directTap&&!directTap.end)directTap.cancelled=true;if(gesture&&!gesture.end)cancelGesture();queue()}
 function blockClick(e){e.preventDefault();e.stopPropagation()}
 function gestureEvent(e){
  if(e.type==='pointerdown'&&e.isTrusted&&e.pointerType==='touch'&&isActive()&&innerWidth<=639&&innerHeight>=innerWidth&&!touchSeen){touchSeen=true;activateMode();queue()}
  if(!eligible())return;
  const v=region(),hitIntent=intent(e.target);
  if(e.type==='click'&&e.isTrusted&&e.detail!==0)unlockSound();
  directEvent(e,v.on&&!!selected&&!busy(),hitIntent);
  if(!v.on){gesture=null;clear();return}
  if(e.type==='click'){
   const tap=gesture;gesture=null;stopHold();const hit=hitIntent;
   if(!tap||!e.isTrusted||e.detail===0||!hit||!tap.end||performance.now()-tap.end>350)return;
   if(!tap.ready||tap.cancelled||busy()||(tap.redirect&&selected!==tap.row)||hit.row!==tap.hit||Math.hypot(e.clientX-tap.x,e.clientY-tap.y)>12||scrollport.scrollTop!==tap.scroll){
    clearPress();if(hit.row)blockClick(e);return;
   }
   const row=gestureTarget(tap);if(!row)return;
   buzz(14);confirmPress(row);clickSound();
   if(hit.row===row)return;
   blockClick(e);row.click();queue();return;
  }
  if(e.type==='pointerdown'){
   gesture=null;stopHold();clearPress();origin(null);
   const hit=hitIntent;
   if(e.pointerType!=='touch'||!e.isPrimary||e.button!==0||!selected||busy()||!hit)return;
   // An invisible logical selection must not steal a blank touch or a row.
   // Still track a real touched primary row to preserve deliberate-only tint.
   const redirect=focusVisible();if(!redirect&&!hit.row)return;
   origin(hit.row);
   gesture={id:e.pointerId,x:e.clientX,y:e.clientY,start:performance.now(),scroll:scrollport.scrollTop,row:redirect?selected:hit.row,redirect,hit:hit.row,ready:false,cancelled:performance.now()-lastScroll<90,holdAllowed:!selectableAt(e)};
   if(!gesture.cancelled&&gesture.holdAllowed){const tap=gesture;holdTimer=setTimeout(()=>performHold(tap),470)}
   return;
  }
  if(!gesture||e.pointerId!==gesture.id)return;
  if(e.type==='pointercancel'){cancelGesture();gesture.end=performance.now();return}
  if(Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>9||scrollport.scrollTop!==gesture.scroll)cancelGesture();
  if(e.type==='pointerup'){
   stopHold();gesture.end=performance.now();const hit=hitIntent;
   if(gesture.end-gesture.start>280||!hit||hit.row!==gesture.hit||busy())cancelGesture();
   gesture.ready=!gesture.cancelled;
   // A click is the recognition point; pointerup alone never paints a tap.
  }
 }
 on(scrollport,'scroll',scroll,{passive:true});
 for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])on(scrollport,type,gestureEvent,{capture:true,passive:true});
 on(scrollport,'click',gestureEvent,true);
 on(scrollport,'contextmenu',()=>{if(!held)cancelGesture()},{passive:true});
 for(const type of ['selectionchange','focusin','focusout','visibilitychange'])on(document,type,reflow,true);
 on(document,'toggle',refreshRows,true);on(window,'resize',refreshRows,{passive:true});document.fonts?.ready.then(()=>{if(!disposed)reflow()});
 on(reduce,'change',()=>{stopMotion();idleMotion?.cancel();idleMotion=null;reflow()});
 on(mobile,'change',refreshRows);on(window,'phone-focus-sound-change',e=>{soundOn=!!e.detail});
 refreshRows();
 return {refresh:refreshRows,clear(){clear();gesture=null;directTap=null;held=null;stopHold();menu?.close?.(false)},teardown(){disposed=true;abort.abort();observer?.disconnect();resize?.disconnect();visible.clear();known.clear();cancelAnimationFrame(frame);frame=0;clear();held=null;directTap=null;stopHold();resetDirectOrigin();outline?.remove();outline=null;audioContext?.close().catch(()=>{});menu?.close?.(false)}};
}
