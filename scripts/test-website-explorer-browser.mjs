// Optional real Chromium fixture; no third-party site, API or credentials.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {openWebsiteExplorer} from './website-explorer.mjs';
import {inspectDOM,publicURL} from './website-inspector.mjs';
let posts=0;
const server=createServer((req,res)=>{
    if(req.method==='POST'){posts++;return res.end('unexpected');}
    if(req.url.startsWith('/api/products')){
        const body=JSON.stringify({items:[{title:'private fixture value',price:22}],count:1});
        res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)});return res.end(body);
    }
    res.setHeader('Content-Type','text/html');
    if(req.url==='/products')return res.end('<h1>Products</h1><button id="filter" type="button">Filters</button><div id="panel" hidden><select aria-label="Filter category"><option>All</option><option>Books</option></select></div><button>Delete item</button><a href="/logout">Log out</a><a href="https://outside.example/">External</a><script>filter.onclick=()=>{panel.hidden=false;fetch("/api/products?q=private-query");fetch("/api/products",{method:"POST",body:"blocked"}).catch(()=>{});};document.querySelector("select").onchange=()=>fetch("/api/products?category=books");</script>');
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
    assert.equal(get.schema.properties.items.items.properties.title,'string');
    assert.doesNotMatch(JSON.stringify(network),/private fixture value|private-query|category=books/);
    assert.ok(network.network.some(x=>x.method==='POST'&&x.blocked==='policy'));
    assert.equal(posts,0);
    assert.ok((await explorer.perform('screenshot')).base64.length>100);
    const end=await explorer.perform('finish');assert.equal(end.finished,true);
    assert.equal(explorer.isClosed(),true);
    assert.equal(original.url(),url);
    assert.match(await original.locator('h1').innerText(),/Home/);
    console.log('Real Chrome explorer passed: scoped tab, menu navigation, filter click/select, stale handle refusal, network JSON schema, POST blocked, screenshot, finish and original tab preserved.');
}finally{await explorer?.stop();if(browser)await browser.close();await new Promise(r=>server.close(r));}
