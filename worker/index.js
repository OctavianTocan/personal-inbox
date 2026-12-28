import {McpServer,createMcpHandler} from '@modelcontextprotocol/server';
import {OpenAIUiToolMetadataSchema,OpenAIUiResourceMetadataSchema} from '@openai/mcp-extensions';
import {z} from 'zod/v4';
import PACKAGE from '../package.json';
import {htmlTemplate} from './html.js';
import {readPublic,writeSnapshot} from './store.js';
import {snapshotSchema} from './schema.js';
import OWNER from './owner.json';
import appScript from '../dist/app.bundle.txt';
import officialStyles from '@openai/mcp-extensions/app/styles.css';
import dashboardStyles from './dashboard.css';
import detailStyles from './detail-view.css';
import motionStyles from './motion.css';
import readerStyles from './reader.css';
import fieldStyles from './field.css';
import websiteFonts from './website-fonts.css';
import focusStyles from './phone-focus.css';
const html=htmlTemplate.replace('__APP_SCRIPT__',()=>appScript.replace(/<\/script/gi,'<\\/script')).replace('__OFFICIAL_STYLES__',()=>officialStyles).replace('__DASHBOARD_STYLES__',()=>dashboardStyles+'\n'+detailStyles+'\n'+readerStyles+'\n'+motionStyles+'\n'+fieldStyles+'\n'+websiteFonts+'\n'+focusStyles);
const runtimeStamp=typeof __INBOX_RUNTIME_STAMP__==='string'?__INBOX_RUNTIME_STAMP__:'unbuilt';
const globalUri='ui://parts/inbox-'+runtimeStamp+'.html',threadUri='ui://parts/inbox-thread-'+runtimeStamp+'.html';
const iconSource=stroke=>'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="none" stroke="${stroke}" stroke-width="1.33" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11.5 5.2 4.7A1.5 1.5 0 0 1 6.7 3.6h6.6a1.5 1.5 0 0 1 1.5 1.1l2.2 6.8v3.2a1.7 1.7 0 0 1-1.7 1.7H4.7A1.7 1.7 0 0 1 3 14.7z"/><path d="M3 11.5h4.2l1.1 2h3.4l1.1-2H17"/></svg>`);
const entryIcons=['light','dark'].map(theme=>({src:iconSource(theme==='light'?'#222':'#eee'),mimeType:'image/svg+xml',sizes:['20x20'],theme}));
const securitySchemes=[{type:'oauth2',scopes:['resource.invoke']}];
const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
const readOutput=z.strictObject({revision:z.number().int(),snapshot:snapshotSchema.nullable()});
const writeOutput=z.strictObject({revision:z.number().int(),observedAt:z.string(),unchanged:z.boolean().optional(),projects:z.number().int().optional()});
const empty=z.strictObject({});
const deny=()=>({isError:true,content:[{type:'text',text:'Only the verified dashboard owner can access this snapshot.'}]});
const ok=(val,text)=>({content:[{type:'text',text}],structuredContent:val});
const error=e=>({isError:true,content:[{type:'text',text:e?.message?.startsWith('D1')?'Storage unavailable; read again before retrying.':String(e?.message||'Storage unavailable').slice(0,250)}]});
const auth=request=>Boolean(request.headers.get('oai-authenticated-user-id'))&&request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase()===OWNER.email.trim().toLowerCase();
function handler(env,owner){
 return createMcpHandler(async({requestInfo})=>{
  if(!requestInfo)throw Error('HTTP context is required');
  const server=new McpServer({name:'personal-inbox',title:'Inbox',version:PACKAGE.version},{maxToolInputElements:100000});
  const read=async()=>{if(!owner)return deny();try{const v=await readPublic(env);return ok(v,v.snapshot?`Work snapshot revision ${v.revision}, checked ${v.snapshot.observedAt}`:'No snapshot saved yet.')}catch(e){return error(e)}};
  for(const [name,uri,entrypoint] of [['show_dashboard',globalUri,'global'],['show_dashboard_in_thread',threadUri,'thread']]){
   server.registerTool(name,{title:'Inbox',description:'Open Inbox to see tasks, working threads, finished work and their source links.',icons:entryIcons,inputSchema:empty,outputSchema:readOutput,annotations,_meta:{'openai/iconStyle':'monochrome',ui:{resourceUri:uri,...(entrypoint==='global'?{visibility:['app']}: {})},'openai/ui':OpenAIUiToolMetadataSchema.parse({entrypoints:[{type:entrypoint}]}),securitySchemes}},read);
  }
  server.registerTool('get_inbox_release',{title:'Inbox version',description:'Read the authenticated, deployed source build and schema version.',inputSchema:empty,outputSchema:z.strictObject({version:z.string(),build:z.string(),snapshotSchema:z.literal(1)}),annotations,_meta:{securitySchemes}},async()=>owner?ok({version:PACKAGE.version,build:runtimeStamp,snapshotSchema:1},'Inbox version '+PACKAGE.version+' ('+runtimeStamp+')'):deny());
  server.registerTool('read_work_snapshot',{title:'Read work snapshot',description:'Read the private current revision and complete dashboard snapshot. Read before and after each update.',inputSchema:empty,outputSchema:readOutput,annotations,_meta:{securitySchemes}},read);
  server.registerTool('write_work_snapshot',{title:'Update work snapshot',description:'Atomically save a verified work snapshot to the native app’s own store. Read its revision first; use actual observations; read back the result. Revision 0 with null snapshot allows the first owner-authorized seed.',inputSchema:z.strictObject({expectedRevision:z.number().int().min(0),snapshot:snapshotSchema}),outputSchema:writeOutput,annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:{securitySchemes}},async args=>{if(!owner)return deny();try{const v=await writeSnapshot(env,args);return ok(v,`Saved work snapshot revision ${v.revision}.`)}catch(e){return error(e)}});
  for(const [name,resourceUri,surface] of [['dashboard-global',globalUri,'global'],['dashboard-thread',threadUri,'thread']])
   server.registerResource(name,resourceUri,{title:'Inbox',mimeType:'text/html;profile=mcp-app'},async uri=>({contents:[{uri:uri.href,mimeType:'text/html;profile=mcp-app',text:html,_meta:{'openai/ui':OpenAIUiResourceMetadataSchema.parse({preferredDisplayMode:'fullscreen',availableDisplayModes:['fullscreen']}),ui:{prefersBorder:false,csp:{connectDomains:[],resourceDomains:[]}}}}]}));
  return server;
 },{legacy:'stateless'})
}
export default {async fetch(request,env){
 const path=new URL(request.url).pathname;
 if(path==='/'&&request.method==='GET')return new Response(html,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'private, no-store','X-Robots-Tag':'noindex, nofollow'}});
 if(path==='/mcp'){
  if(Number(request.headers.get('content-length'))>200000)return new Response('Request too large',{status:413});
  return handler(env,auth(request)).fetch(request)
 }
 return new Response('Not found',{status:404});
}};
