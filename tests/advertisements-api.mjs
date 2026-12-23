// Advertisement API integration; synthetic admin identity only.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { once } from 'node:events';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-concurrent-'));
const probe=createServer();await new Promise(r=>probe.listen(0,'127.0.0.1',r));
const port=probe.address().port;await new Promise(r=>probe.close(r));
const email='test-admin@example.invalid', key='test-assurance-key-only-for-this-test-00000000';
const token='test-header.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.test-signature';
await fs.writeFile(path.join(work,'firebase-applet-config.json'),JSON.stringify({apiKey:'test-placeholder'}));
await fs.writeFile(path.join(work,'mock-auth.mjs'),`const original=globalThis.fetch;globalThis.fetch=async(url,init)=>String(url).startsWith('https://identitytoolkit.googleapis.com/v1/accounts:lookup?')?Response.json({users:JSON.parse(init.body).idToken===${JSON.stringify(token)}?[{localId:'test-admin',email:${JSON.stringify(email)},emailVerified:true}]:[]}):original(url,init);`);
await fs.mkdir(path.join(work,'server'));
// Intentional isolated test double executed with Node; .py is just the expected
// entrypoint suffix. Production script and classifier remain unchanged.
await fs.writeFile(path.join(work,'server','selfie_screen.py'),"process.stdin.resume();process.stdin.on('end',()=>console.log('passed'));");
const start=()=>spawn(process.execPath,['--import',pathToFileURL(path.join(work,'mock-auth.mjs')).href,path.join(root,'server.js')],{cwd:work,env:{...process.env,PORT:String(port),NODE_ENV:'production',ADMIN_ALLOWED_EMAILS:email,VISITOR_SESSION_SECRET:'test-session-secret-123456789',DATA_DIR:path.join(work,'data'),LOCAL_SELFIE_SCREEN:'false',LOCAL_SELFIE_PYTHON:process.execPath,VERIFICATION_ASSURANCE_SECRET:'',VERIFICATION_PROVIDER_URL:'',COUNTRY_IP_LOOKUP:'false'},stdio:['ignore','pipe','pipe']});
let child=start(),logs='';
const wire=()=>{child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);};wire();
async function request(route,{method='GET',body,cookie='',admin=false}={}){
  const r=await fetch('http://127.0.0.1:'+port+route,{method,headers:{'Content-Type':'application/json','X-Requested-With':'VibeMatch',...(cookie?{Cookie:cookie}:{}),...(admin?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:r.status,data:r.headers.get('content-type')?.includes('application/json')?await r.json():await r.arrayBuffer(),cookie:r.headers.get('set-cookie')?.split(';')[0]};
}

async function ready(){for(let i=0;i<100;i++){try{if((await request('/api/health')).status===200)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error('Test server did not start');}
const adminPath='/api/admin/advertisements',publicPath='/api/advertisements';
const getPublic=()=>request(publicPath);
const create=(body,admin=true)=>request(adminPath,{method:'POST',body,admin});
const patch=(id,body,admin=true)=>request(adminPath+'/'+id,{method:'PATCH',body,admin});
try {
 await ready();
 assert.equal((await getPublic()).data.advertisements.length,0);
 assert.equal((await request(adminPath)).status,401);
 const body={title:'Book fair',message:'Explore the next local book fair.',durationMinutes:2,allAudiencesConfirmed:true};
 assert.equal((await create(body,false)).status,401);
 for(const invalid of [{...body,durationMinutes:0},{...body,durationMinutes:525601},{...body,durationMinutes:1.5},{...body,allAudiencesConfirmed:false},{...body,startsAt:0},{...body,title:' '},{...body,message:'x'.repeat(301)}])assert.equal((await create(invalid)).status,400);
 const a=await create(body);assert.equal(a.status,201);
 const ad=a.data.advertisements[0],id=ad.id;
 assert.equal(ad.endsAt-ad.startsAt,120000);
 let pub=await getPublic();assert.deepEqual(Object.keys(pub.data.advertisements[0]).sort(),['endsAt','id','message','title']);
 assert.equal(pub.data.advertisements[0].title,body.title);
 assert.equal((await patch(id,{action:'stop'},false)).status,401);
 assert.equal((await request(adminPath+'/'+id,{method:'DELETE'})).status,401);
 const edit=await patch(id,{action:'edit',title:'Book fair updated',message:'New text.',allAudiencesConfirmed:true});assert.equal(edit.status,200);assert.equal(edit.data.advertisements[0].endsAt,ad.endsAt);
 assert.equal((await getPublic()).data.advertisements[0].title,'Book fair updated');
 // Persist active campaigns across a genuine server restart.
 const closed=once(child,'close');child.kill();await closed;child=start();wire();await ready();
 assert.equal((await getPublic()).data.advertisements[0].endsAt,ad.endsAt);
 assert.equal((await patch(id,{action:'stop'})).status,200);
 assert.equal((await getPublic()).data.advertisements.length,0);
 const restart=await patch(id,{action:'publish',durationMinutes:3,allAudiencesConfirmed:true});
 assert.equal(restart.status,200);assert.equal(restart.data.advertisements[0].endsAt-restart.data.advertisements[0].startsAt,180000);
 assert.equal((await getPublic()).data.advertisements.length,1);
 assert.equal((await request('/api/admin/config',{method:'PATCH',admin:true,body:{maintenanceMode:true}})).status,200);
 assert.equal((await getPublic()).data.advertisements.length,0);
 assert.equal((await request('/api/admin/config',{method:'PATCH',admin:true,body:{maintenanceMode:false}})).status,200);
 assert.equal((await getPublic()).data.advertisements.length,1);
 const deleted=await request(adminPath+'/'+id,{method:'DELETE',admin:true});assert.equal(deleted.status,200);
 assert.equal((await getPublic()).data.advertisements.length,0);
 assert.equal((await patch(id,{action:'stop'})).status,404);
 // Creative upload, public access only during an active campaign, safe links, analytics, restart persistence and deletion.
 const base='http://127.0.0.1:'+port;
 const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jJt8AAAAASUVORK5CYII=','base64');
 const upload=(bytes,type,admin=true)=>fetch(base+adminPath+'/media',{method:'POST',headers:{'Content-Type':type,'X-Requested-With':'VibeMatch',...(admin?{Authorization:'Bearer '+token}:{})},body:bytes});
 assert.equal((await upload(png,'image/png',false)).status,401);
 assert.equal((await upload(Buffer.from('<svg onload="alert(1)"/>'),'image/svg+xml')).status,400);
 assert.equal((await upload(Buffer.from('not a valid png file'),'image/png')).status,400);
 const uploaded=await upload(png,'image/png');assert.equal(uploaded.status,201);const {media}=await uploaded.json();assert.equal(media.kind,'image');
 const mediaPath=publicPath+'/media/'+media.assetId;
 assert.equal((await request(mediaPath)).status,404);
 assert.equal((await request(adminPath+'/media/'+media.assetId)).status,401);
 assert.equal((await request(adminPath+'/media/'+media.assetId,{admin:true})).status,200);
 assert.equal((await create({...body,destination:'javascript:alert(1)'})).status,400);
 assert.equal((await create({...body,media:{kind:'image',assetId:'f'.repeat(32)+'.png'}})).status,400);
 const rich=await create({...body,media,destination:'https://example.com/promo'});assert.equal(rich.status,201);const rid=rich.data.advertisements[0].id;
 assert.equal((await getPublic()).data.advertisements[0].media.assetId,media.assetId);
 const asset=await fetch(base+mediaPath);assert.equal(asset.status,200);assert.equal(asset.headers.get('content-type'),'image/png');assert.deepEqual(Buffer.from(await asset.arrayBuffer()),png);
 const visitor=(await request('/api/session/bootstrap',{method:'POST',body:{timezone:'Asia/Dhaka'}})).cookie;
 assert.ok(visitor);
 assert.equal((await request(publicPath+'/interaction',{method:'POST',cookie:visitor,body:{id:rid,kind:'click'}})).status,200);
 assert.equal((await request(publicPath+'/interaction',{method:'POST',cookie:visitor,body:{id:rid,kind:'media'}})).status,200);
 assert.equal((await request(adminPath,{admin:true})).data.advertisements[0].clicks,1);
 assert.equal((await request(adminPath,{admin:true})).data.advertisements[0].mediaViews,1);
 assert.equal((await patch(rid,{action:'pause'})).status,200);assert.equal((await request(mediaPath)).status,404);
 assert.equal((await patch(rid,{action:'resume'})).status,200);assert.equal((await request(mediaPath)).status,200);
 const exited=once(child,'close');child.kill();await exited;child=start();wire();await ready();
 assert.equal((await request(mediaPath)).status,200);assert.equal((await request(adminPath,{admin:true})).data.advertisements[0].clicks,1);
 assert.equal((await patch(rid,{action:'edit',title:'Video campaign',message:'Watch now',media:{kind:'youtube',videoId:'AaBbCcDdEeF'},destination:null,allAudiencesConfirmed:true})).status,200);
 assert.equal((await request(mediaPath)).status,404);assert.equal((await request(adminPath+'/media/'+media.assetId,{admin:true})).status,404);
 assert.equal((await getPublic()).data.advertisements[0].media.kind,'youtube');
 // MP4 ftyp sample tests file validation and HTTP range transport, not codec playback.
 const mp4=Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypisom'),Buffer.alloc(12)]);
 const vidUpload=await upload(mp4,'video/mp4');assert.equal(vidUpload.status,201);const video=(await vidUpload.json()).media;
 assert.equal((await patch(rid,{action:'edit',title:'Uploaded video',message:'Watch now',media:video,allAudiencesConfirmed:true})).status,200);
 const range=await fetch(base+publicPath+'/media/'+video.assetId,{headers:{Range:'bytes=0-7'}});assert.equal(range.status,206);assert.equal((await range.arrayBuffer()).byteLength,8);
 assert.equal((await request(adminPath+'/'+rid,{method:'DELETE',admin:true})).status,200);
 assert.equal((await request(adminPath+'/media/'+video.assetId,{admin:true})).status,404);
 console.log('PASS: authorized image/MP4 upload, invalid media/link rejection, creative visibility, clicks/media counters, persistence, range serving and file cleanup.');
 console.log('PASS: admin-only ad management, duration and consent validation, public-field isolation, edit, server restart persistence, stop, restart, maintenance, delete.');
}catch(e){console.error(logs);throw e;}finally{if(child.exitCode===null&&child.signalCode===null){child.kill();await once(child,'close').catch(()=>{});}await fs.rm(work,{recursive:true,force:true});}
