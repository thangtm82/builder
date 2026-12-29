// Optional real Chromium fixture; no third-party site, API or credentials.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {openWebsiteExplorer} from './website-explorer.mjs';
import {inspectDOM,publicURL} from './website-inspector.mjs';
const posts=[];
const server=createServer((req,res)=>{
    if(req.method==='POST')posts.push(req.url);
    if(req.url.startsWith('/api/')){
        const body=JSON.stringify({items:[{title:'private fixture value',price:22}],count:1});
        res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)});return res.end(body);
    }
    res.setHeader('Content-Type','text/html');
    if(req.url==='/products')return res.end('<h1>Products</h1><button id="filter" type="button">Filters</button><div id="panel" hidden><select aria-label="Filter category"><option>All</option><option>Books</option></select></div><button>Delete item</button><a href="/logout">Log out</a><a href="https://outside.example/">External</a><script>filter.onclick=()=>{panel.hidden=false;fetch("/api/products?q=private-query");const post=(url,data)=>fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)}).catch(()=>{});post("/api/products/pageList",{page:2,pageSize:20,filters:{category:"private-filter"}});post("/api/products/deleteItem",{page:2});post("/api/products/search",{page:1,action:"delete"});post("/api/products",{page:1});post("/api/catalog/data",{customCriteria:"private-criteria"});};document.querySelector("select").onchange=()=>fetch("/api/products?category=books");</script>');
    res.end('<h1>Home</h1><nav><a href="/products">Products</a></nav><input value="private-form-value">');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port+'/';
let browser,explorer;
try{
    const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));const port=probe.address().port;await new Promise(r=>probe.close(r));
    browser=await chromium.launch({headless:true,...(process.env.INSPECTOR_CHROMIUM_PATH?{executablePath:process.env.INSPECTOR_CHROMIUM_PATH}:{}),args:['--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1']});
    const original=await browser.newPage();await original.goto(url);
    explorer=await openWebsiteExplorer({url,mode:'cdp',port,consent:true,schemas:true,screenshots:true},{inspectDOM,publicURL});
    const start=await explorer.perform('inspect');
    assert.match(start.page.data.text,/Home/);
    const link=start.page.actions.find(x=>x.label==='Products');assert.ok(link);
    const products=await explorer.perform('click',link.id);
    assert.match(products.page.data.text,/Products/);
    assert.equal(products.page.actions.some(x=>/Delete|Log out|External/.test(x.label)),false);
    await assert.rejects(()=>explorer.perform('click',link.id));
    const filter=products.page.actions.find(x=>x.label==='Filters');assert.ok(filter);
    const filtered=await explorer.perform('click',filter.id);
    const select=filtered.page.actions.find(x=>x.tag==='select');assert.ok(select);
    await explorer.perform('select',select.id,1);
    const network=await explorer.perform('network');
    const get=network.network.find(x=>x.method==='GET'&&x.url.endsWith('/api/products')&&x.status===200);assert.ok(get);
    assert.equal(get.responseSchema.properties.items.items.properties.title,'string');
    assert.doesNotMatch(JSON.stringify(network),/private fixture value|private-query|category=books/);
    assert.ok(network.network.some(x=>x.method==='POST'&&x.blocked==='policy'));
    assert.equal(posts.length,0);
    assert.ok((await explorer.perform('screenshot')).base64.length>100);
    const end=await explorer.perform('finish');assert.equal(end.finished,true);
    assert.equal(explorer.isClosed(),true);
    assert.equal(original.url(),url);
    assert.match(await original.locator('h1').innerText(),/Home/);
    explorer=await openWebsiteExplorer({url,mode:'cdp',port,consent:true,schemas:true,networkPolicy:'smart',postAllowlist:'/api/catalog/data'},{inspectDOM,publicURL});
    const smartStart=await explorer.perform('inspect');
    const smartProducts=await explorer.perform('click',smartStart.page.actions.find(x=>x.label==='Products').id);
    await explorer.perform('click',smartProducts.page.actions.find(x=>x.label==='Filters').id);
    const smartNetwork=await explorer.perform('network');
    assert.deepEqual(posts.sort(),['/api/catalog/data','/api/products/pageList']);
    const listing=smartNetwork.network.find(x=>x.url.endsWith('/pageList')&&x.status===200);
    assert.equal(listing.requestSchema.properties.page,'number');
    assert.equal(listing.requestSchema.properties.filters.properties.category,'string');
    assert.equal(listing.responseSchema.properties.items.items.properties.title,'string');
    assert.ok(smartNetwork.network.some(x=>x.url.endsWith('/search')&&x.blocked==='mutation-like-post'));
    assert.ok(smartNetwork.network.some(x=>x.url.endsWith('/deleteItem')&&x.blocked==='unsafe-post'));
    assert.ok(smartNetwork.network.some(x=>x.url.endsWith('/products')&&x.blocked==='unapproved-post-endpoint'));
    assert.doesNotMatch(JSON.stringify(smartNetwork),/private-filter|private-criteria|private fixture value|private-query/);
    await explorer.perform('finish');
    console.log('Smart Exploration passed: query POST, approved endpoint, mutation denied, request and response schemas, value privacy.');
    console.log('Real Chrome explorer passed: scoped tab, menu navigation, filter click/select, stale handle refusal, network JSON schema, POST blocked, screenshot, finish and original tab preserved.');
}finally{await explorer?.stop();if(browser)await browser.close();await new Promise(r=>server.close(r));}
