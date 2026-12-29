import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {publicIP,publicURL,safeURL,safeNetwork,captureOptions,inspectorMiddleware,captureWebsite} from './website-inspector.mjs';

for(const ip of ['127.0.0.1','10.1.2.3','192.168.1.1','169.254.169.254','::1','::ffff:127.0.0.1','fd00::1','100.64.1.1'])assert.equal(publicIP(ip),false,ip);
assert.equal(publicIP('93.184.216.34'),true);
assert.equal(publicIP('2606:4700::1'),true);
await assert.rejects(()=>publicURL('http://localhost:8080'),/Private network/);
await assert.rejects(()=>publicURL('https://test.example',async()=>[{address:'127.0.0.1'}]),/Private network/);
await assert.rejects(()=>publicURL('https://mixed.example',async()=>[{address:'93.184.216.34'},{address:'192.168.1.1'}]),/Private network/);
assert.equal((await publicURL('https://test.example',async()=>[{address:'93.184.216.34'}])).origin,'https://test.example');
assert.equal(safeURL('https://site.example/api/products?token=secret#x'),'https://site.example/api/products');
assert.equal(safeURL('https://secret:password@site.example/'),'');
assert.deepEqual(safeNetwork({url:()=> 'https://site.example/api?a=secret',method:()=> 'GET',resourceType:()=> 'xhr',headers:()=>{throw new Error('not allowed');}},200),{method:'GET',url:'https://site.example/api',type:'xhr',status:200});
assert.throws(()=>captureOptions({url:'https://site.example'}),/Confirm/);
assert.throws(()=>captureOptions({url:'https://site.example',mode:'cdp',port:80,consent:true}),/port/);
assert.equal(captureOptions({url:'https://site.example',mode:'cdp',mobile:true,consent:true}).mobile,false);

const sample={pages:[{label:'Desktop',url:'https://site.example/',data:{elements:[{tag:'h1',text:'Rendered title'}],text:'Hello JS'},network:[{method:'GET',url:'https://site.example/api'}],screenshot:'jpegdata'}],warnings:[]};
let captureCount=0;
const middleware=inspectorMiddleware({capture:async opts=>{captureCount++;assert.equal(opts.url,'https://site.example/');return sample;}});
const server=createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end();}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try{
 const origin='http://127.0.0.1:'+server.address().port;
 let cookie='';
 async function post(route,payload,override={}){
   const res=await fetch(origin+'/__website-inspector/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',Cookie:cookie,...override},body:JSON.stringify(payload)});
   const set=res.headers.get('set-cookie');if(set&&!cookie){assert.match(set,/HttpOnly; SameSite=Strict/);cookie=set.split(';')[0];}
   return {status:res.status,body:await res.json()};
 }
 assert.equal((await post('capture',{url:'https://site.example'})).status,400);
 assert.equal((await post('capture',{url:'https://site.example',consent:true},{Origin:'https://evil.example'})).status,403);
 assert.equal(captureCount,0);
 const cap=await post('capture',{url:'https://site.example',consent:true,screenshots:true});
 assert.equal(cap.status,200);assert.equal(captureCount,1);
 const id=cap.body.id;
 assert.equal(cap.body.pages[0].hasScreenshot,true);assert.equal(cap.body.pages[0].screenshot,undefined);
 const report=await post('report',{id,page:0});
 assert.equal(report.body.page.data.text,'Hello JS');assert.match(report.body.notice,/UNTRUSTED/);
 assert.equal((await post('screenshot',{id,page:0})).body.base64,'jpegdata');
 assert.equal((await post('report',{id,page:0},{Cookie:''})).status,404);
 assert.equal((await post('navigate',{id,url:'https://other.example'})).status,404);
 assert.equal(captureCount,1);
}finally{await new Promise(r=>server.close(r));}

// CDP never navigates, snapshots only the exact existing tab and disconnects.
let disconnected=0,evaluated=0;
const page={url:()=> 'https://site.example/',on(){},off(){},waitForTimeout:async()=>{},evaluate:async()=>{evaluated++;return sample.pages[0].data;}};
const loadPlaywright=async()=>({chromium:{connectOverCDP:async(endpoint)=>{
    assert.equal(endpoint,'http://127.0.0.1:9999');
    return {contexts:()=>[{pages:()=>[page]}],close:async()=>{disconnected++;}};
}}});
const opts=captureOptions({url:'https://site.example/',mode:'cdp',port:9999,consent:true});
assert.equal((await captureWebsite(opts,{loadPlaywright})).pages[0].data.text,'Hello JS');
assert.equal(evaluated,1);assert.equal(disconnected,1);
await assert.rejects(()=>captureWebsite({...opts,url:'https://other.example/'},{loadPlaywright}),/exact reference URL/);
assert.equal(evaluated,1);assert.equal(disconnected,2);

// Tool is unavailable remotely, rejects untrusted IDs and only reads within
// the current chat. Real content blocks work with the existing agent adapter.
let reads=0;const ctx={window:{tools:[],WebsiteInspector:{local:true,request:async(kind)=>{reads++;return kind==='screenshot'?{mediaType:'image/jpeg',base64:'data'}:{notice:'UNTRUSTED'};}}}};
vm.runInNewContext(readFileSync(new URL('../src/tools/external_info/website_reference.js',import.meta.url),'utf8'),ctx);
const tool=ctx.window.tools[0], id='12345678-1234-1234-1234-123456789abc', args={referenceId:id,page:0,kind:'report'};
assert.equal(tool.available(),true);
await assert.rejects(()=>tool.exec(args,{chatHistory:[{role:'assistant',content:'Reference ID: '+id}]}),/attach/);
await assert.rejects(()=>tool.exec(args,{chatHistory:[{role:'user',content:{type:'tool_result',content:'Reference ID: '+id}}]}),/attach/);
assert.equal(reads,0);
const state={chatHistory:[{role:'user',content:[{type:'text',text:'Reference ID: '+id}]}]};
assert.equal((await tool.exec(args,state)).notice,'UNTRUSTED');
assert.equal((await tool.exec({...args,kind:'screenshot'},state)).__contentBlocks[1].source.data,'data');
ctx.window.WebsiteInspector.local=false;assert.equal(tool.available(),false);
console.log('Website Inspector tests passed: URL policy, consent, session isolation, read-only CDP, reference tool, image blocks.');
