// Toca de verdade em cada botão do menu (em pé e de lado) e confere se ele responde.
// Com o servidor local ligado (python -m http.server 5173): node scripts/test-toques.mjs
// Um .click() por código não serve: ele funciona até em botão que não recebe toque.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const pr = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new','--remote-debugging-port=9392',`--user-data-dir=${mkdtempSync(join(tmpdir(),'t-'))}`,'--no-first-run','--mute-audio','about:blank'],{stdio:'ignore'});
const z=(m)=>new Promise(r=>setTimeout(r,m)); let a; while(!a){try{a=await(await fetch('http://127.0.0.1:9392/json/new?about:blank',{method:'PUT'})).json()}catch{await z(200)}}
const w=new WebSocket(a.webSocketDebuggerUrl); await new Promise(r=>w.onopen=r); let n=0, ruins=0; const p=new Map(); w.onmessage=e=>{const m=JSON.parse(e.data); if(m.id){p.get(m.id)(m.result);p.delete(m.id)}};
const c=(method,params={})=>new Promise(r=>{p.set(++n,r);w.send(JSON.stringify({id:n,method,params}))}); const js=async e=>(await c('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true})).result?.value;
await c('Page.enable'); await c('Network.enable'); await c('Network.setCacheDisabled',{cacheDisabled:true}); await c('Network.setBlockedURLs',{urls:['*google-analytics*','*googletagmanager*']});
await c('Page.addScriptToEvaluateOnNewDocument',{source:`window.__NP={getPurchases:async()=>({purchases:[]}),getProducts:async()=>({products:[{priceString:'R$ 29,90',price:29.9,currencyCode:'BRL'}]}),restorePurchases:async()=>{}}`});
await c('Emulation.setTouchEmulationEnabled',{enabled:true});
for (const [W,H] of [[384,832],[832,384]]) {
  await c('Emulation.setDeviceMetricsOverride',{width:W,height:H,deviceScaleFactor:1,mobile:true});
  for (const s of ['[data-go="rank"]','[data-go="stats"]','[data-go="skinsScr"]','[data-go="help"]','#maisBtn','#semAdsMenu','#orientBtn','#muteBtn','#playBtn']) {
    await c('Page.navigate',{url:'http://localhost:5173/?debug&bots=20&lang=pt'}); await z(600);
    while(!(await js(`window.__fdd?.state==='ready' && !document.getElementById('loading')`))) await z(100); await z(700);
    const r=JSON.parse(await js(`(()=>{const e=document.querySelector('${s}');window.__ok=false;e.addEventListener('click',()=>__ok=true,true);const b=e.getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2,e.hidden])})()`));
    await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:r[0],y:r[1]}]}); await z(60); await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]}); await z(350);
    if (!(await js('__ok'))) { ruins++; console.log(W>H?'de lado':'em pé', s, 'não responde ao toque'); }
  }
}
w.close(); pr.kill();
console.log(ruins ? `toques: ${ruins} com problema` : 'toques: tudo certo');
process.exitCode = ruins ? 1 : 0;
