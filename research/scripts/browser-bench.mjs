import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const mime={'.js':'application/javascript','.mjs':'application/javascript','.html':'text/html','.wasm':'application/wasm','.png':'image/png','.json':'application/json'};
const server=http.createServer((req,res)=>{
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
  if(!file.startsWith(root+'/')){res.writeHead(403).end();return;}
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  const stream=fs.createReadStream(file);stream.on('error',()=>res.writeHead(404).end());stream.pipe(res);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--enable-unsafe-webgpu',`--disk-cache-dir=${root}/research/.cache/chrome`]});
const page=await browser.newPage();
page.on('console',m=>console.log(m.type(),m.text()));
page.on('pageerror',e=>console.error('pageerror',e.message));
const results=[];
try{
  await page.goto(`http://127.0.0.1:${server.address().port}/research/browser-bench.html`);
  await page.waitForFunction(()=>window.ready);
  for(const [device,dtype] of [['wasm','q8'],['webgpu','fp16']]){
    try{
      const result=await page.evaluate(([device,dtype])=>window.runBench(device,dtype),[device,dtype]);
      const folder=path.join(root,'research/methods/browser-'+device);
      fs.mkdirSync(folder,{recursive:true});
      for(const run of result.runs){
        fs.writeFileSync(path.join(folder,run.name+'.png'),Buffer.from(run.png.split(',')[1],'base64'));
        delete run.png;
      }
      results.push(result);
    }catch(e){results.push({device,dtype,error:String(e)});}
    fs.writeFileSync(path.join(root,'research/browser-results.json'),JSON.stringify(results,null,2));
  }
  await page.screenshot({path:path.join(root,'research/browser-bench.png'),fullPage:true});
}finally{await browser.close();server.close();}
