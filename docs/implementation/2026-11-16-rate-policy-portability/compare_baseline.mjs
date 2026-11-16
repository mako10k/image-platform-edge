// R: Compare the published and candidate gateway contracts with local transports only.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url));
const candidate=resolve(root,'../../../dist/index.js');
const baseline=resolve(root,'baseline-index.js');
const before=await import(pathToFileURL(baseline).href);
const after=await import(pathToFileURL(candidate).href);
const cases=[
 {name:'missing bearer',path:'/healthz',auth:false,scopes:[],status:401},
 {name:'health read',path:'/healthz',scopes:['artifacts:read'],status:202},
 {name:'V4 upload',path:'/v4/artifacts/uploads?mode=fixture',method:'POST',scopes:['artifacts:write'],body:'{"namespace":"fixture"}',status:202},
 {name:'V4 missing scope',path:'/v4/artifacts/uploads',method:'POST',scopes:['artifacts:read'],body:'{}',status:403},
 {name:'V4 Job read',path:'/v4/jobs/job_fixture',scopes:['jobs:read'],status:202},
 {name:'existing rate rejection',path:'/healthz',scopes:['artifacts:read'],limited:true,status:429},
 {name:'revision preflight',path:'/v4/jobs',method:'OPTIONS',scopes:[],preflight:true,status:204},
 {name:'other origin preflight',path:'/v4/jobs',method:'OPTIONS',scopes:[],preflight:true,origin:'https://other.test',status:403},
 {name:'legacy forwarding',path:'/v1/run?mode=fixture',method:'POST',scopes:['images:edit'],body:'{"fixture":true}',status:202},
 {name:'existing size rejection',path:'/v4/jobs',method:'POST',scopes:['jobs:submit'],body:'{}',oversize:true,status:413},
];
function headers(value){
 const result={};
 for(const [name,raw] of value){
  if(name==='x-image-rate-limit'||name==='x-image-rate-window-seconds')continue;
  let text=raw;
  if(name==='access-control-expose-headers')text=raw.split(',').map(x=>x.trim()).filter(x=>!/^x-image-rate-(limit|window-seconds)$/i.test(x)).join(', ');
  if(name==='x-request-id'&&/^[a-f0-9-]{36}$/i.test(text))text='edge-generated-uuid';
  result[name]=text;
 }
 return result;
}
async function run(module,vector){
 const forwarded=[];const keys=[];
 const env={WORKOS_ISSUER:'https://issuer.test',WORKOS_JWKS_URL:'https://issuer.test/jwks',WORKOS_AUDIENCE:'fixture',MODAL_UPSTREAM_URL:'https://private.test',MODAL_PROXY_KEY:'fixture-key',MODAL_PROXY_SECRET:'fixture-secret',MAX_REQUEST_BYTES:'1024',RATE_LIMITER:{limit:async({key})=>{keys.push(key);return{success:!vector.limited};}}};
 globalThis.fetch=async request=>{
  forwarded.push({url:request.url,method:request.method,headers:headers(request.headers),body:Buffer.from(await request.arrayBuffer()).toString('utf8')});
  return new Response('{"meta":{"request_id":"req_application"},"data":{"ok":true}}',{status:202,headers:{'X-Request-ID':'req_application',Location:'/v4/jobs/job_fixture','Idempotent-Replay':'false','Retry-After':'1','X-Modal-Private':'not-public'}});
 };
 const gateway=module.createGateway(async()=>({subject:'user_fixture',organizationId:'org_fixture',scopes:new Set(vector.scopes)}));
 const requestHeaders={Origin:vector.origin??'https://image.mk10.org','X-Image-Contract-Revision':'2026-10-07-r13','X-Request-ID':'forged','Modal-Key':'forged'};
 if(vector.auth!==false)requestHeaders.Authorization='Bearer fixture';
 if(vector.preflight){requestHeaders['Access-Control-Request-Method']='POST';requestHeaders['Access-Control-Request-Headers']='authorization,content-type,idempotency-key,x-image-contract-revision';}
 if(vector.oversize)requestHeaders['Content-Length']='1025';
 const response=await gateway(new Request('https://api-staging.image.mk10.org'+vector.path,{method:vector.method??'GET',headers:requestHeaders,...(vector.body===undefined?{}:{body:vector.body})}),env);
 return{status:response.status,headers:headers(response.headers),body:await response.text(),forwarded,keys};
}
const result={baseline_sha256:createHash('sha256').update(readFileSync(baseline)).digest('hex'),candidate_sha256:createHash('sha256').update(readFileSync(candidate)).digest('hex'),live_requests:0,model_calls:0,configuration_writes:0,cases:[]};
for(const vector of cases){
 const old=await run(before,vector);const current=await run(after,vector);
 assert.equal(old.status,vector.status,vector.name+' old status');assert.deepEqual(current,old,vector.name);
 result.cases.push({name:vector.name,status:current.status,forwarded:current.forwarded.length,equivalent_except_authorized_rate_headers:true});
}
result.verified=true;
writeFileSync(resolve(root,'baseline-comparison.json'),JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify(result,null,2));
