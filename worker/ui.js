import ICONS from './icons.json';
import {timeAt} from './view-model.js';
export const html=s=>String(s??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
export const ico=k=>ICONS[k]||'';
export const keyAttr=k=>`data-ui-key="${html(k)}"`;
export const preserveAttr=k=>`data-preserve-key="${html(k)}"`;
export const disclosureAttr=k=>`${preserveAttr(k)} data-disclosure-key="${html(k)}"`;
// The reconciliation layer compares exact source (not formatted DOM). Store a
// stable small hash, never serialize a duplicate long private passage to markup.
export function textKey(value){let h=2166136261;const s=String(value??'');for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return `${s.length}:${(h>>>0).toString(36)}`}
export const proseAttr=value=>`data-blood-prose${/[\r\n\t]/.test(String(value))?' data-verbatim-lines':''} data-prose-key="${textKey(value)}"`;
export function prose(value,cls='',key='',compact=false){return value?`<p${cls?` class="${html(cls)}"`:''} ${proseAttr(value)}${compact?' data-compact-reading':''}${key?' '+preserveAttr(key):''}>${html(value)}</p>`:''}
export function timeTag(iso,vm,full=false){return iso?`<time datetime="${html(iso)}">${html(timeAt(iso,vm.now,full))}</time>`:''}
export function sourceLink(l,key,cls=''){return l?.url?`<a class="source-link${cls?' '+html(cls):''}" ${keyAttr(key)} href="${html(l.url)}" target="_blank" rel="noopener noreferrer">${html(l.label)}</a>`:''}
export const routeLink=(href,label,key,cls='')=>`<a class="route-link${cls?' '+html(cls):''}" href="${html(href)}" ${keyAttr(key)}>${html(label)}${ico('CHEVRON_RIGHT')}</a>`;
export const mark=(p,expanded=false)=>`<span class="work-mark${expanded?' expanded-mark':''}" data-project-shape-key="${html(p.id)}" aria-hidden="true">${ico(p.icon)}</span>`;
