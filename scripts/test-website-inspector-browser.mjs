// Optional browser smoke test. The fixture is local and synthetic; no external
// URL or user session is needed. Run after installing Playwright Chromium.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {captureWebsite,captureOptions} from './website-inspector.mjs';
const server=createServer((req,res)=>{
    if(req.url==='/api/products'){res.setHeader('Content-Type','application/json');return res.end('{"name":"Rendered product"}');}
    res.setHeader('Content-Type','text/html');
    res.end('<html><body><main><h1>Loading</h1><input value="private-form-value"><a href="/details?token=secret">Details</a></main><script>fetch("/api/products").then(r=>r.json()).then(x=>document.querySelector("h1").textContent=x.name)</script></body></html>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const testUrl='http://127.0.0.1:'+server.address().port+'/';
let browser;
try{
    // Get an unused port for the test's dedicated Chrome only.
    const portServer=createServer();
    await new Promise(r=>portServer.listen(0,'127.0.0.1',r));
    const port=portServer.address().port;await new Promise(r=>portServer.close(r));
    browser=await chromium.launch({headless:true,...(process.env.INSPECTOR_CHROMIUM_PATH?{executablePath:process.env.INSPECTOR_CHROMIUM_PATH}:{}),args:['--remote-debugging-port='+port,'--remote-debugging-address=127.0.0.1']});
    const page=await browser.newPage({viewport:{width:1000,height:700}});
    await page.goto(testUrl);
    await page.getByRole('heading',{name:'Rendered product'}).waitFor();
    const result=await captureWebsite(captureOptions({url:testUrl,mode:'cdp',port,consent:true,screenshots:true}));
    assert.match(result.pages[0].data.text,/Rendered product/);
    assert.doesNotMatch(JSON.stringify(result.pages[0].data),/private-form-value|token=secret/);
    assert.ok(result.pages[0].data.elements.some(e=>e.tag==='h1'&&e.style.color));
    assert.ok(result.pages[0].screenshot?.length>100);
    // A connected client's close must not close the original user's browser.
    assert.equal(await page.title(),'');
    // Exercise the real isolated browser using a locally fulfilled HTTP fixture.
    // The injected test transport avoids external DNS/network requirements;
    // production uses route.continue() and the real DNS resolver.
    const fixtureChromium={launch:async options=>{
        const b=await chromium.launch(options);
        return {
            close:()=>b.close(),
            newContext:async options=>{
                const c=await b.newContext(options);
                const route=c.route.bind(c);
                c.route=(pattern,handler)=>route(pattern,r=>handler({
                    request:()=>r.request(),abort:()=>r.abort(),
                    continue:async()=>{
                        const u=new URL(r.request().url());
                        const response=await fetch(testUrl.replace(/\/$/,'')+u.pathname);
                        await r.fulfill({status:response.status,contentType:response.headers.get('content-type'),body:await response.text()});
                    }
                }));
                return c;
            }
        };
    }};
    const isolated=await captureWebsite(captureOptions({url:'http://reference.test:'+server.address().port+'/',mobile:true,screenshots:true,consent:true}),{
        resolve:async()=>[{address:'93.184.216.34'}],
        loadPlaywright:async()=>({chromium:fixtureChromium}),
        launchOptions:{...(process.env.INSPECTOR_CHROMIUM_PATH?{executablePath:process.env.INSPECTOR_CHROMIUM_PATH}:{})}
    });
    assert.equal(isolated.pages.length,2);
    assert.match(isolated.pages[0].data.text,/Rendered product/);
    assert.ok(isolated.pages[0].network.some(n=>n.url.endsWith('/api/products')&&n.status===200));
    assert.deepEqual(isolated.pages[1].data.viewport,[390,844]);
    assert.ok(isolated.pages[1].screenshot);
    console.log('Real Chromium smoke passed: rendered JavaScript, DOM/style, screenshot, network, desktop/mobile and non-destructive CDP.');
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
