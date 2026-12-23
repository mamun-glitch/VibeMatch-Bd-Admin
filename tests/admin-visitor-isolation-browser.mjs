import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createServer} from 'node:net';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const dir=await fs.mkdtemp(path.join(os.tmpdir(),'vm-browser-isolation-'));
async function port(){const s=createServer();await new Promise(r=>s.listen(0,'127.0.0.1',r));const p=s.address().port;await new Promise(r=>s.close(r));return p;}
const webPort=await port(),debugPort=await port(),origin='http://127.0.0.1:'+webPort;
const secret='browser-isolation-test-secret-0000000000000';
const server=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:String(webPort),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:'test@example.invalid',VISITOR_SESSION_SECRET:secret,DATA_DIR:path.join(dir,'data'),COUNTRY_IP_LOOKUP:'false',LOCAL_SELFIE_SCREEN:'false'},stdio:['ignore','pipe','pipe']});
const chrome=spawn(process.env.CHROMIUM_BIN||'chromium',['--headless','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+path.join(dir,'chrome'),'--remote-debugging-port='+debugPort,'about:blank'],{stdio:['ignore','pipe','pipe']});
let logs='';for(const child of [server,chrome]){child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function retry(fn,label){for(let i=0;i<80;i++){try{const value=await fn();if(value)return value;}catch{}await wait(125);}throw Error('Timeout: '+label);}
let ws;try{
 await retry(async()=> (await fetch(origin+'/api/health')).ok,'web server');
 const tab=await retry(async()=> (await (await fetch('http://127.0.0.1:'+debugPort+'/json/list')).json()).find(x=>x.type==='page'),'chromium');
 ws=new WebSocket(tab.webSocketDebuggerUrl);await once(ws,'open');
 let next=0;const pending=new Map(),requests=[];
 ws.addEventListener('message',ev=>{const m=JSON.parse(ev.data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}if(m.method==='Network.requestWillBeSent')requests.push(m.params.request.url);});
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{const id=++next;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}));});
 const body=async()=> (await cdp('Runtime.evaluate',{expression:'document.body?.innerText || ""',returnByValue:true})).result.value;
 await cdp('Network.enable');await cdp('Page.enable');
 const removed='vm_1234567890abcdef';
 const signed=removed+'.'+createHmac('sha256',secret).update(removed).digest('base64url');
 await cdp('Network.setCookie',{name:'vm_visitor',value:signed,url:origin,path:'/',httpOnly:true});
 await cdp('Page.navigate',{url:origin+'/admin'});
 await retry(async()=> (await body()).includes('Visitor site'),'admin shell');
 await wait(1500);
 assert.ok(!(await body()).includes('Your visitor account was removed'));
 assert.ok(!requests.some(u=>u.includes('/api/session/bootstrap')),'Admin must not bootstrap visitor identity');
 await cdp('Page.navigate',{url:origin+'/'});
 await retry(async()=> (await body()).includes('Your visitor account was removed by an administrator.'),'removed visitor banner');
 assert.ok((await body()).includes('Check access again'));
 assert.ok(requests.some(u=>u.includes('/api/session/bootstrap')));
 console.log('PASS: admin page has no visitor bootstrap or removal banner; genuine removed visitor shows warning and retry control.');
}catch(error){console.error(logs);throw error;}finally{ws?.close();await Promise.all([chrome,server].map(async child=>{if(child.exitCode===null&&child.signalCode===null){const stopped=once(child,'close');child.kill();await stopped.catch(()=>{});}}));await fs.rm(dir,{recursive:true,force:true});}
