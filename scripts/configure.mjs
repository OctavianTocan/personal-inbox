import {mkdir,readFile,writeFile,chmod} from 'node:fs/promises';
import {validateConfig} from './check-config.mjs';
// Private config comes from stdin, not a command line or the public checkout.
// Use in a dedicated per-owner private working copy after verifying native project ownership.
let input='';for await (const chunk of process.stdin) input+=chunk;
const config=JSON.parse(input);
if(Object.keys(config).sort().join()!=='email,project_id')throw Error('Provide exactly verified email and native project_id via private stdin');
const owner={email:config.email.trim().toLowerCase()},hosting={project_id:config.project_id,capabilities:['mcp'],d1:'DB'};
validateConfig(owner,hosting);
const root=new URL('../',import.meta.url);
const files=[[new URL('worker/owner.json',root),owner],[new URL('.openai/hosting.json',root),hosting]];
// Preflight both paths before any change, so a mismatched account/project is never overwritten.
for(const [url,value] of files){
  try{const before=JSON.parse(await readFile(url,'utf8'));if(JSON.stringify(before)!==JSON.stringify(value))throw Error('Private configuration differs; stop rather than rebind an existing app')}
  catch(e){if(e.code!=='ENOENT')throw e;}
}
await mkdir(new URL('.openai/',root),{recursive:true,mode:0o700});
for(const [url,value] of files){
  try{await writeFile(url,JSON.stringify(value)+'\n',{flag:'wx',mode:0o600})}
  catch(e){if(e.code!=='EEXIST')throw e;const before=JSON.parse(await readFile(url,'utf8'));if(JSON.stringify(before)!==JSON.stringify(value))throw Error('Private configuration unexpectedly changed')}
  await chmod(url,0o600);
}
console.log('Native owner configuration verified and retained locally.');
