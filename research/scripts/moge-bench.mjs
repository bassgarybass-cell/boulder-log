import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mime={'.mjs':'application/javascript','.js':'application/javascript','.html':'text/html','.wasm':'application/wasm'};
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  const s=fs.createReadStream(file);s.on('error',()=>res.writeHead(404).end());s.pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--enable-unsafe-webgpu',`--disk-cache-dir=${root}/research/.cache/chrome-moge`]});
try{
  const page=await browser.newPage();page.on('console',m=>console.log(m.type(),m.text()));page.on('pageerror',e=>console.log(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/research/moge-bench.html`);await page.waitForFunction(()=>window.ready);
  const results=[];
  for(const device of ['webgpu','wasm']){
    try{
      const result=await page.evaluate(device=>window.runMoge(device),device);
      fs.writeFileSync(root+`/research/moge-browser-${device}.png`,Buffer.from(result.png.split(',')[1],'base64'));delete result.png;results.push(result);
    }catch(e){results.push({device,error:String(e)});}
    fs.writeFileSync(root+'/research/moge-browser-results.json',JSON.stringify(results,null,2));
  }
  await page.screenshot({path:root+'/research/moge-bench.png',fullPage:true});
}finally{await browser.close();server.close();}
