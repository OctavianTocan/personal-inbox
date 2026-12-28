// Reproducible, non-secret identity of authored candidate inputs. An artifact
// gets a separate SHA-256 after build; neither is an authenticated user ID.
import {createHash} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=process.argv[2]||fileURLToPath(new URL('../',import.meta.url));
const files=(await readdir(resolve(root,'worker'))).filter(f=>!['owner.json'].includes(f)).map(f=>'worker/'+f);
files.push('shared/reading/reading.blood','shared/reading/navigation.blood','data/snapshot.schema.json','package.json','package-lock.json','scripts/build.sh','scripts/runtime-fingerprint.mjs');
const hash=createHash('sha256');hash.update('inbox-runtime-fingerprint/v1\\0');
for(const name of files.sort()){let bytes;try{bytes=await readFile(resolve(root,name))}catch(e){if(e.code!=='ENOENT')throw e;bytes=Buffer.from('<not part of this source version>')}hash.update(name+'\\0'+bytes.byteLength+'\\0');hash.update(bytes)}
console.log(hash.digest('hex').slice(0,16));
