import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Client,StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {localD1} from './local-d1.mjs';
import {createViewModel} from '../worker/view-model.js';
import {build} from 'esbuild';
const rendered=await build({entryPoints:[new URL('../worker/detail-view.js',import.meta.url).pathname],bundle:true,platform:'node',format:'esm',write:false});
const {quickCapacity,computerDetail}=await import('data:text/javascript;base64,'+Buffer.from(rendered.outputFiles[0].contents).toString('base64'));

const synthetic=(title,offset=0)=>{
  const stamp=new Date(Date.now()+offset).toISOString();
  return {version:1,observedAt:stamp,projects:[{id:'sample-review',title,kind:'project',icon:'WORK',tint:'stone',summary:'A fictional design review for the release rehearsal.',state:'planned',observedAt:stamp,waitingOn:null,run:null,end:null,workers:[],milestones:[{id:'review',title:'Review a fictional layout',state:'planned',detail:'Compare two example layouts.',next:'Read the proposed design.',owners:[],links:[]}],links:[{label:'Example source',url:'https://example.invalid/review'}]}] ,native:null,system:null,attention:[],workTake:null};
};
const args=process.argv.slice(2);
if(args.length!==3)throw Error('Use two independently configured synthetic built source directories and the updated build directory for the first owner.');
const modulePath=(dir)=>pathToFileURL(resolve(dir,'dist/server/index.js')).href;
const load=async(dir)=>(await import(modulePath(dir))).default;
const owner=async(dir)=>JSON.parse(await readFile(resolve(dir,'worker/owner.json'),'utf8')).email;
const A=await load(args[0]),B=await load(args[1]),A2=await load(args[2]);
const emailA=await owner(args[0]),emailB=await owner(args[1]);
assert.match(emailA,/@example\.invalid$/);assert.match(emailB,/@example\.invalid$/);assert.notEqual(emailA,emailB);assert.equal(emailA,await owner(args[2]));
const dbA=localD1(),dbB=localD1();
async function connect(worker,env,email){
  const c=new Client({name:'portable-native-rehearsal',version:'1.0.0'},{capabilities:{}});
  const transport=new StreamableHTTPClientTransport(new URL('https://native-fixture.invalid/mcp'),{fetch:async(url,init)=>{const h=new Headers(init?.headers);if(email){h.set('oai-authenticated-user-id','synthetic-native-owner');h.set('oai-authenticated-user-email',email)}return worker.fetch(new Request(url,{...init,headers:h}),env)}});
  await c.connect(transport);return c;
}
const call=(c,name,arguments_={})=>c.callTool({name,arguments:arguments_});
const a=await connect(A,dbA.env,emailA),b=await connect(B,dbB.env,emailB),wrong=await connect(A,dbA.env,emailB),anonymous=await connect(A,dbA.env,null);
for(const c of [a,b])assert.deepEqual((await call(c,'read_work_snapshot')).structuredContent,{revision:0,snapshot:null});
assert.equal((await call(wrong,'read_work_snapshot')).isError,true);assert.equal((await call(anonymous,'read_work_snapshot')).isError,true);assert.equal((await call(wrong,'get_inbox_release')).isError,true);
const first=synthetic('Fictional owner A work'),second=synthetic('Fictional owner B work');
first.projects.push({id:'sample-finished-thread',title:'Fictional completed reading',kind:'thread',icon:'TERMINAL',tint:'stone',summary:'Reading ended normally.',state:'done',observedAt:first.observedAt,waitingOn:null,run:null,end:{at:first.observedAt,acknowledgedAt:null,message:'Completed normally.',handoff:null},workers:[],milestones:[],links:[]});
for(const [c,s] of [[a,first],[b,second]]){const put=await call(c,'write_work_snapshot',{expectedRevision:0,snapshot:s});assert.equal(put.structuredContent?.revision,1,JSON.stringify(put));assert.deepEqual((await call(c,'read_work_snapshot')).structuredContent,{revision:1,snapshot:s});}
assert.equal((await call(wrong,'write_work_snapshot',{expectedRevision:1,snapshot:second})).isError,true);
const s=synthetic('Fictional updated owner A work',1000);
assert.equal((await call(a,'write_work_snapshot',{expectedRevision:0,snapshot:s})).isError,true);
assert.deepEqual((await call(b,'read_work_snapshot')).structuredContent,{revision:1,snapshot:second});
// Actual render projection, no made-up machine rows or capacity counts.
const vm=createViewModel(first);
assert.equal(vm.hasCapacity,false);assert.equal(vm.pendingEnd(first.projects[1]),false);assert.equal(quickCapacity(vm,{context:'fixture'}),'');assert.ok(computerDetail(vm).includes('No machine measurements recorded.'));
for(const c of [a,b]){
  const tools=(await c.listTools()).tools;
  for(const [name,placement] of [['show_dashboard','global'],['show_dashboard_in_thread','thread']]){
    const t=tools.find(t=>t.name===name);assert.deepEqual(t._meta['openai/ui'].entrypoints,[{type:placement}]);
    const html=(await c.readResource({uri:t._meta.ui.resourceUri})).contents[0].text;
    assert.ok(html.includes('<title>Inbox</title>'));assert.ok(!html.includes(first.projects[0].title)&&!html.includes(second.projects[0].title)&&!html.includes(emailA)&&!html.includes(emailB));
    assert.equal((await call(c,name)).structuredContent?.revision,1);
  }
  assert.equal((await call(c,'get_inbox_release')).structuredContent?.snapshotSchema,1);
}
const before=(await call(a,'get_inbox_release')).structuredContent;
const updated=await connect(A2,dbA.env,emailA);
const after=(await call(updated,'get_inbox_release')).structuredContent;
assert.notEqual(before.build,after.build);assert.notEqual(before.version,after.version);
assert.deepEqual((await call(updated,'read_work_snapshot')).structuredContent,{revision:1,snapshot:first});
assert.deepEqual((await call(b,'read_work_snapshot')).structuredContent,{revision:1,snapshot:second});
console.log(JSON.stringify({coldStart:2,ownerAccessIsolation:true,anonymousDenied:true,realSDK:true,revisionConflict:true,globalAndThreadResources:true,noInlineOwnerOrSnapshot:true,missingCapacityHidden:true,existingDatabasePreservedAfterUpdate:true,ordinaryFinishedThreadNoOwnerRequest:true,oldBuild:before,newBuild:after}));
for(const c of [a,b,wrong,anonymous,updated])await c.close();
dbA.db.close();dbB.db.close();
