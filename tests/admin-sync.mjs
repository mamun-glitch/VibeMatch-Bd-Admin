import assert from 'node:assert/strict';
import {adminSyncFailure,retryAfterMs} from '../src/lib/admin-sync.ts';
import {api,ApiError} from '../src/lib/api.ts';
assert.deepEqual(adminSyncFailure(401,60000),{kind:'denied',delayMs:0});
assert.deepEqual(adminSyncFailure(403,undefined),{kind:'denied',delayMs:0});
assert.deepEqual(adminSyncFailure(429,45000),{kind:'temporary',delayMs:45000});
assert.equal(adminSyncFailure(503,undefined,20000).delayMs,40000);
assert.equal(adminSyncFailure(undefined,undefined,300000).delayMs,300000);
assert.equal(retryAfterMs('22'),22000);
assert.equal(retryAfterMs(null,15),15000);
assert.equal(retryAfterMs('Wed, 21 Oct 2015 07:28:00 GMT',undefined,Date.parse('Wed, 21 Oct 2015 07:27:45 GMT')),15000);
const realFetch=globalThis.fetch,realNow=Date.now;
let now=1000000,calls=0;
Date.now=()=>now;
let adminStatus=429;
globalThis.fetch=async(url)=>{
  calls++;
  if(url.startsWith('/api/admin/'))return Response.json(adminStatus===200?{metrics:{}}:{error:'test',retryAfter:30},{status:adminStatus,headers:adminStatus===429?{'Retry-After':'30'}:{}});
  return Response.json({onlineVisitors:1});
};
try{
  await assert.rejects(()=>api.getAdminDashboard('token'),e=>e instanceof ApiError&&e.status===429&&e.retryAfterMs===30000);
  assert.equal(calls,1);
  await assert.rejects(()=>api.getAdminSupportThreads('token'),e=>e.status===429);
  await assert.rejects(()=>api.fetchVisitorPhotoBlob('token','visitor'),e=>e.status===429);
  assert.equal(calls,1);
  await api.getPublicStats();assert.equal(calls,2);
  now+=30001;adminStatus=200;
  await api.getAdminDashboard('token');assert.equal(calls,3);
  adminStatus=401;
  await assert.rejects(()=>api.getAdminDashboard('token'),e=>e.status===401);
  assert.equal(calls,4);
}finally{globalThis.fetch=realFetch;Date.now=realNow;}
console.log('PASS: admin retry/backoff classification, Retry-After parsing, shared cooldown including photos, public traffic unaffected, recovery and auth denial.');
