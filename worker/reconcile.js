/** Reconcile the current private view in place. Stable keys refer to source
 * records, not array positions or names. A new snapshot can move a record
 * between shelves without replacing its open subtree. The reader owns the
 * formatted contents of a paragraph until its actual source text changes. */
const key=node=>node.nodeType===1?(node.getAttribute('data-preserve-key')||node.getAttribute('data-ui-key')):null;
const sameKind=(a,b)=>a&&a.nodeType===b.nodeType&&(a.nodeType!==1||a.tagName===b.tagName);
const special=new Set(['data-motion','data-motion-closing','data-motion-press']);
function attrs(current,wanted){
  for(const a of [...current.attributes]){
    if(special.has(a.name)||a.name==='open'&&current.tagName==='DETAILS'||a.name==='style'&&current.hasAttribute('data-motion')||a.name==='inert'&&current.closest('[data-motion-closing]')||a.name==='aria-expanded'&&current.parentElement?.hasAttribute('data-motion'))continue;
    if(!wanted.hasAttribute(a.name))current.removeAttribute(a.name);
  }
  for(const a of wanted.attributes){if(a.name==='open'&&current.tagName==='DETAILS'||a.name==='style'&&current.hasAttribute('data-motion'))continue;if(current.getAttribute(a.name)!==a.value)current.setAttribute(a.name,a.value)}
}
export function patchHTML(container,markup){
  const template=document.createElement('template');template.innerHTML=markup;
  const keyed=new Map();for(const n of container.querySelectorAll('[data-preserve-key],[data-ui-key]')){const k=key(n);if(k&&!keyed.has(k))keyed.set(k,n)}
  const used=new Set();
  function morph(current,wanted){
    if(current.nodeType!==1){if(current.nodeValue!==wanted.nodeValue)current.nodeValue=wanted.nodeValue;return current}
    if(current.hasAttribute('data-blood-prose')||wanted.hasAttribute('data-blood-prose')){
      // Text hash identifies a render source. Confirm the full original text
      // if the renderer has built a hidden original; collisions cannot retain
      // stale private prose. The new paragraph is plain source markup.
      const original=current.querySelector('[data-reader-original]')?.textContent??current.textContent;
      if(current.getAttribute('data-prose-key')!==wanted.getAttribute('data-prose-key')||original!==wanted.textContent){const n=wanted.cloneNode(true);current.replaceWith(n);return n}
      attrs(current,wanted);return current;
    }
    if(current.tagName==='INPUT'){
      attrs(current,wanted);if(current!==document.activeElement&&current.value!==wanted.value)current.value=wanted.value;return current;
    }
    attrs(current,wanted);children(current,wanted);return current;
  }
  function children(parent,wantedParent){
    let pointer=parent.firstChild;const keep=new Set();
    for(const wanted of [...wantedParent.childNodes]){
      const k=key(wanted);let node=k?keyed.get(k):null;
      if(node&&(!sameKind(node,wanted)||used.has(node)))node=null;
      if(!node&&!k&&pointer&&!key(pointer)&&sameKind(pointer,wanted)&&!used.has(pointer))node=pointer;
      if(node){used.add(node);if(node.parentNode!==parent||node!==pointer)parent.insertBefore(node,pointer);node=morph(node,wanted)}
      else{
        // A newly materialized shelf/overflow ancestor may contain a record
        // already mounted elsewhere. Build only that ancestor shallowly and
        // reconcile its keyed descendants, preserving actual focus/reader
        // nodes across source state movement. Cold markup still deep-clones.
        const reuse=keyed.size&&wanted.nodeType===1&&[...wanted.querySelectorAll('[data-preserve-key],[data-ui-key]')].some(w=>{const n=keyed.get(key(w));return n&&sameKind(n,w)&&!used.has(n)});
        node=wanted.cloneNode(!reuse);parent.insertBefore(node,pointer);if(reuse)children(node,wanted);
      }
      keep.add(node);pointer=node.nextSibling;
    }
    for(const child of [...parent.childNodes])if(!keep.has(child))child.remove();
  }
  children(container,template.content);
}
