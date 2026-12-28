/* Exact worker route token: use the actual stable identity, not a display
   name or array order. JSON UTF-8 keeps even escaped Unicode identity text
   round-trippable; base64url is app-path safe. Reject noncanonical tokens. */
export function encodeWorkerToken(identity){
 if(typeof identity!=='string'||!identity||identity.length>180)return null;
 const bytes=new TextEncoder().encode(JSON.stringify(identity));let binary='';for(const b of bytes)binary+=String.fromCharCode(b);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/g,'');
}
export function decodeWorkerToken(token){
 if(typeof token!=='string'||!token||token.length>2048||!/^[A-Za-z0-9_-]+$/.test(token)||token.length%4===1)return null;
 try{const b64=token.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(token.length/4)*4,'='),bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0)),identity=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));return encodeWorkerToken(identity)===token?identity:null}catch{return null;}
}
