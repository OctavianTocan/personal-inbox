import {z} from 'zod/v4';
import canonical from "../data/snapshot.schema.json";
// One reviewed wire schema drives both model tool discovery and the exact
// server-side validation in store.js. Do not fork worker evidence enums.
function make(s){
 let types=Array.isArray(s.type)?s.type:[s.type], nullable=types.includes('null'), t=types.find(x=>x!=='null'),x;
 if(Object.hasOwn(s,'const'))x=z.literal(s.const);
 else if(s.enum)x=z.enum(s.enum.filter(v=>v!==null));
 else if(t==='object'){
  const shape=Object.fromEntries(Object.entries(s.properties).map(([k,v])=>[k,(s.required||[]).includes(k)?make(v):make(v).optional()]));x=z.strictObject(shape);
 }else if(t==='array'){x=z.array(make(s.items));if(s.minItems!=null)x=x.min(s.minItems);if(s.maxItems!=null)x=x.max(s.maxItems)}
 else if(t==='string'){x=z.string();if(s.minLength!=null)x=x.min(s.minLength);if(s.maxLength!=null)x=x.max(s.maxLength);if(s.pattern)x=x.regex(new RegExp(s.pattern))}
 else if(t==='integer'||t==='number'){x=t==='integer'?z.number().int():z.number();if(s.minimum!=null)x=x.min(s.minimum);if(s.maximum!=null)x=x.max(s.maximum);if(s.exclusiveMinimum!=null)x=x.gt(s.exclusiveMinimum)}
 else throw Error('Unsupported reviewed schema type '+t);
 if(nullable)x=x.nullable();if(s.description)x=x.describe(s.description);return x
}
export const snapshotSchema=make(canonical);
