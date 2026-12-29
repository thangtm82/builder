import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import vm from 'node:vm';
import { customAIMiddleware, validateSettings } from './custom-ai-proxy.mjs';

const coreContext = { window: {}, TextDecoder };
vm.runInNewContext(readFileSync(new URL('../src/js/custom-ai-core.js', import.meta.url), 'utf8'), coreContext);
const core = coreContext.window.CustomAICore;
const plain = x => JSON.parse(JSON.stringify(x));
const chat = { protocol: 'chat', revision: 'r' };
const responses = { protocol: 'responses', revision: 'r', reasoning: 'high' };
const history = [
    { role: 'system', content: 'Build apps.' },
    { role: 'user', content: 'Read file' },
    { role: 'assistant', content: 'Reading.' },
    { role: 'assistant', content: [{type:'tool_use', id:'call_1', name:'read', input:{path:'index.html'}}] },
    { role: 'user', content: [{type:'tool_result', tool_use_id:'call_1', content:'file contents'}] },
];
const options = {stream:true, tools:[{type:'function', function:{name:'read', parameters:{type:'object'}}}]};
const cp = plain(core.payload(history, options, chat));
assert.equal(cp.messages[2].content, 'Reading.');
assert.equal(cp.messages[2].tool_calls[0].function.arguments, '{"path":"index.html"}');
assert.equal(cp.messages[3].role, 'tool');
assert.equal(cp.tools[0].function.name, 'read');
const rp = plain(core.payload(history, options, responses));
assert.equal(rp.input[3].type, 'function_call');
assert.equal(rp.input[4].type, 'function_call_output');
assert.equal(rp.tools[0].strict, false);
assert.equal(rp.store, false);
assert.deepEqual(rp.include, ['reasoning.encrypted_content']);
const reasoning = {type:'reasoning', id:'rs_1', encrypted_content:'encrypted'};
assert.equal(core.responsesInput([{role:'assistant', content:[{type:'custom_reasoning', revision:'r', item:reasoning}]}], responses)[0], reasoning);
assert.equal(core.responsesInput([{role:'assistant', content:[{type:'custom_reasoning', revision:'old', item:reasoning}]}], responses).length, 0);
const collect = async stream => {const result=[]; for await(const e of stream) result.push(e); return plain(result);};
const wire = events => {
    const data = events.map(e => 'data: '+(e === '[DONE]' ? e : JSON.stringify(e))+'\r\n\r\n').join('');
    const bytes = new TextEncoder().encode(data);
    return new ReadableStream({start(c){ for(let i=0;i<bytes.length;i+=7)c.enqueue(bytes.slice(i,i+7)); c.close(); }});
};
const chatEvents = [
    {choices:[{delta:{content:'Xin chào'}}]},
    {choices:[{delta:{tool_calls:[{index:0,id:'call_1',function:{name:'read',arguments:'{"path":'}}]}}]},
    {choices:[{delta:{tool_calls:[{index:0,function:{arguments:'"index.html"}'}}]},finish_reason:'tool_calls'}]},
    {usage:{prompt_tokens:11,completion_tokens:9},choices:[]}, '[DONE]',
];
const result = await collect(core.normalize(core.sse(wire(chatEvents)), chat));
assert.equal(result[0].text, 'Xin chào');
assert.deepEqual(result.find(x=>x.type==='tool_use').input,{path:'index.html'});
assert.equal(result.at(-1).stopReason,'tool_use');
assert.equal(result.at(-1).usage.input_tokens,11);
const responseEvents = [
    {type:'response.output_text.delta',delta:'Hello'},
    {type:'response.output_item.added',output_index:1,item:{type:'function_call',call_id:'call_1',name:'read',arguments:''}},
    {type:'response.function_call_arguments.delta',output_index:1,delta:'{"path":"index.html"}'},
    {type:'response.completed',response:{status:'completed',output:[reasoning,{type:'function_call',call_id:'call_1',name:'read',arguments:'{"path":"index.html"}'}],usage:{input_tokens:3,output_tokens:5}}},
];
const rr = await collect(core.normalize(core.sse(wire(responseEvents)), responses));
assert.equal(rr.find(x=>x.type==='custom_reasoning').item.encrypted_content,'encrypted');
assert.equal(rr.find(x=>x.type==='tool_use').id,'call_1');
assert.equal(rr.at(-1).usage.output_tokens,5);
for (const events of [chatEvents.slice(0,2), [{choices:[{delta:{tool_calls:[{index:0,id:'x',function:{name:'read',arguments:'{'}}]},finish_reason:'tool_calls'}]},'[DONE]'], [{error:{message:'secret'}}]]) {
    const emitted=[];
    await assert.rejects(async()=>{for await(const x of core.normalize(core.sse(wire(events)),chat)) emitted.push(x);});
    assert.equal(emitted.some(x=>x.type==='tool_use'),false);
}
assert.equal(core.extract({choices:[{message:{content:'OK'}}]},chat).text,'OK');
assert.equal(core.extract({status:'completed',output:[{content:[{type:'output_text',text:'OK'}]}]},responses).text,'OK');

const calls=[];
const middleware = customAIMiddleware({fetchImpl:async(url,init)=>{
    calls.push({url, init, body:init.body && JSON.parse(init.body)});
    if(url.endsWith('/models')) return Response.json({data:[{id:'my-model'}]});
    if(url.includes('failed')) return Response.json({error:'secret-leak'}, {status:401});
    if(JSON.parse(init.body).stream) return new Response(wire(url.endsWith('/responses')?responseEvents:chatEvents), {headers:{'Content-Type':'text/event-stream'}});
    return Response.json({choices:[{message:{content:'OK'}}]});
}});
const server=createServer((req,res)=>middleware(req,res,()=>{res.statusCode=404;res.end();}));
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try {
    const origin='http://127.0.0.1:'+server.address().port;
    let cookie='';
    async function request(route, data, headers={}){
        const res=await fetch(origin+'/__custom-ai/'+route,{method:data===undefined?'GET':'POST',headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(data!==undefined?{body:JSON.stringify(data)}:{})});
        const set=res.headers.get('set-cookie');
        if(set) { assert.match(set,/HttpOnly; SameSite=Strict/); if(!cookie)cookie=set.split(';')[0]; }
        return res;
    }
    assert.equal((await (await request('config')).json()).config,null);
    const settings={baseUrl:'http://localhost:1234/v1/',apiKey:'mock-key',protocol:'chat',model:'my-model',reasoning:'high'};
    const res=await request('config',settings); assert.equal(res.status,200);
    const {config}=await res.json();
    assert.equal(config.hasKey,true); assert.equal(config.apiKey,undefined);
    assert.equal((await (await request('config')).json()).config.apiKey,undefined);
    assert.deepEqual((await (await request('models')).json()).models,['my-model']);
    assert.equal(calls.at(-1).url,'http://localhost:1234/v1/models');
    assert.equal(calls.at(-1).init.headers.Authorization,'Bearer mock-key');
    let streamed=await request('chat',{revision:config.revision,payload:{...cp,model:'ignored',reasoning_effort:'low'}});
    assert.equal(streamed.status,200);
    assert.equal(calls.at(-1).body.model,'my-model'); assert.equal(calls.at(-1).body.reasoning_effort,'high');
    assert.equal(calls.at(-1).init.redirect,'error');
    assert.equal((await collect(core.normalize(core.sse(streamed.body),chat))).at(-1).stopReason,'tool_use');
    assert.equal((await request('chat',{revision:'stale',payload:cp})).status,409);
    assert.equal((await request('config',undefined,{Cookie:''})).status,200);
    assert.equal((await (await request('config',undefined,{Cookie:''})).json()).config,null);
    assert.equal((await request('config',settings,{Origin:'http://evil.example'})).status,403);
    assert.equal((await request('config',{...settings,baseUrl:'http://example.com/v1'})).status,400);
    assert.equal((await request('config',{...settings,baseUrl:'https://api.example.com/v1',apiKey:''})).status,400);
    const rc=(await (await request('config',{...settings,apiKey:'',protocol:'responses'})).json()).config;
    streamed=await request('chat',{revision:rc.revision,payload:rp});
    assert.equal(calls.at(-1).url,'http://localhost:1234/v1/responses');
    assert.deepEqual(calls.at(-1).body.reasoning,{effort:'high'});
    assert.equal((await collect(core.normalize(core.sse(streamed.body),responses))).at(-1).stopReason,'tool_use');
    const fc=(await (await request('config',{...settings,baseUrl:'https://failed.example/v1',apiKey:'new-key'})).json()).config;
    const fail=await request('chat',{revision:fc.revision,payload:cp});
    assert.equal(fail.status,401); assert.doesNotMatch(await fail.text(),/secret-leak|new-key/);
} finally {await new Promise(r=>server.close(r));}
assert.throws(()=>validateSettings({baseUrl:'https://user:key@example.com/v1',protocol:'chat'}));

let puterCalls=0;
const browser={window:{CustomAICore:core}, location:{hostname:'localhost'}, localStorage:{getItem:()=> 'true'}, document:{querySelector:()=>null,addEventListener:()=>{}}, puter:{ai:{chat:()=>{puterCalls++;return 'Puter';}}}, fetch:async route=>route.endsWith('config')?Response.json({config:{...chat,model:'m'}}):Response.json({error:'Custom API failed (HTTP 401)'},{status:401})};
vm.runInNewContext(readFileSync(new URL('../src/js/custom-ai.js',import.meta.url),'utf8'),browser);
const app=browser.window.CustomAI;
assert.equal(app.isCustom(),true);
await assert.rejects(()=>app.chat(history,options,app.capture()),/HTTP 401/);
assert.equal(puterCalls,0);
assert.equal(await app.chat(history,options,null),'Puter');
assert.equal(puterCalls,1);
console.log('Custom AI tests passed: both protocols, SSE, tool calls, reasoning, local proxy, credentials, session isolation, no fallback.');
