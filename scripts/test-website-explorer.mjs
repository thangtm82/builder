import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {controlAllowed,permittedRequest,jsonShape,safePath,networkRecord,MAX_STEPS} from './website-explorer.mjs';
import {inspectorMiddleware} from './website-inspector.mjs';
const origin='https://site.example';
const button={tag:'button',label:'Filters',role:'button',disabled:false,download:false,target:'',type:'button',inForm:false,expanded:null,popup:''};
assert.equal(controlAllowed(button,origin),true);
assert.equal(controlAllowed({...button,label:'Delete product'},origin),false);
assert.equal(controlAllowed({...button,label:'Save changes'},origin),false);
assert.equal(controlAllowed({...button,label:'Xóa sản phẩm'},origin),false);
assert.equal(controlAllowed({...button,inForm:true},origin),false);
assert.equal(controlAllowed({...button,tag:'a',href:origin+'/products'},origin),true);
assert.equal(controlAllowed({...button,tag:'a',href:'https://other.example/products'},origin),false);
assert.equal(controlAllowed({...button,tag:'a',href:origin+'/logout'},origin),false);
assert.equal(controlAllowed({...button,tag:'a',target:'_blank',href:origin+'/products'},origin),false);
assert.equal(permittedRequest({url:origin+'/api/products',method:'GET',navigation:true},origin),true);
assert.equal(permittedRequest({url:origin+'/api/products',method:'POST',navigation:false},origin),false);
assert.equal(permittedRequest({url:'https://other.example/',method:'GET',navigation:true},origin),false);
assert.equal(permittedRequest({url:origin+'/api/delete',method:'GET',navigation:false},origin),false);
assert.deepEqual(JSON.parse(JSON.stringify(jsonShape({items:[{name:'private-value',price:123}],token:'my-secret'}))),{type:'object',properties:{items:{type:'array',items:{type:'object',properties:{name:'string',price:'number'}}},token:'string'}});
assert.equal(safePath(origin+'/api/123456?token=secret#frag'),origin+'/api/[redacted]');
assert.deepEqual(networkRecord({url:()=>origin+'/api/products?q=secret',method:()=> 'GET',resourceType:()=> 'xhr'},200),{method:'GET',url:origin+'/api/products',type:'xhr',status:200});
assert.equal(MAX_STEPS,35);

let starts=0,stops=0,steps=0;
const id='12345678-1234-1234-1234-123456789abc';
const middleware=inspectorMiddleware({explore:async opts=>{
    starts++;assert.equal(opts.port,9999);assert.equal(opts.schemas,true);assert.equal(opts.consent,true);
    let closed=false;
    return {id,origin,initial:{page:{actions:[]}},isClosed:()=>closed,stop:async()=>{closed=true;stops++;},perform:async(action,target)=>{steps++;return {action,target};}};
}});
const server=createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end();}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
    const host='http://127.0.0.1:'+server.address().port;
    let cookie='';
    async function post(route,payload,override={}){
        const res=await fetch(host+'/__website-inspector/'+route,{method:'POST',headers:{Origin:host,Cookie:cookie,'Content-Type':'application/json',...override},body:JSON.stringify(payload)});
        if(!cookie&&res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0];
        return {status:res.status,body:await res.json()};
    }
    const opts={url:origin,mode:'cdp-explore',port:9999,consent:true,exploreConsent:true,schemas:true};
    assert.equal((await post('explore-start',{...opts,exploreConsent:false})).status,400);
    assert.equal((await post('explore-start',opts,{Origin:'https://evil.example'})).status,403);
    assert.equal(starts,0);
    assert.equal((await post('explore-start',opts)).body.id,id);
    assert.equal((await post('explore-step',{id,action:'evaluate'})).status,400);
    assert.equal((await post('explore-step',{id,action:'click',target:'c1'},{Cookie:''})).status,404);
    assert.equal(steps,0);
    assert.equal((await post('explore-step',{id,action:'click',target:'c1'})).body.target,'c1');
    assert.equal((await post('explore-stop',{id})).status,200);
    assert.equal(stops,1);
    assert.equal((await post('explore-step',{id,action:'inspect'})).status,404);
}finally{await new Promise(r=>server.close(r));}

let calls=0,active=id;
const ctx={window:{tools:[],WebsiteInspector:{local:true,activeExplorer:()=>active,request:async(route,args)=>{calls++;assert.equal(route,'explore-step');return args.action==='finish'?{finished:true}:{page:{actions:[]}};},finished:()=>{active=null;}}}};
vm.runInNewContext(readFileSync(new URL('../src/tools/external_info/website_explorer.js',import.meta.url),'utf8'),ctx);
const tool=ctx.window.tools.find(t=>t.function.name==='ExploreWebsite');
assert.equal(tool.available(),true);
const args={explorerId:id,action:'inspect',target:'',option:0};
await assert.rejects(()=>tool.exec(args,{chatHistory:[{role:'assistant',content:'Explorer ID: '+id}]}),/Attach/);
await assert.rejects(()=>tool.exec({...args,action:'evaluate'},{chatHistory:[{role:'user',content:'Explorer ID: '+id}]}));
assert.equal(calls,0);
const state={chatHistory:[{role:'user',content:'Explorer ID: '+id}]};
assert.ok((await tool.exec(args,state)).page);
assert.equal((await tool.exec({...args,action:'finish'},state)).finished,true);
assert.equal(tool.available(),false);
console.log('Website Explorer tests passed: consent, origin, action policy, JSON schema privacy, session isolation, stop and tool authorization.');
