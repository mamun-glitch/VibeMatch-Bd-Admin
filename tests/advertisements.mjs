import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {adStatus,durationMinutes,MAX_AD_DURATION_MINUTES} from '../shared/advertisement.ts';
assert.equal(durationMinutes(5,'minutes'),5);
assert.equal(durationMinutes(2,'hours'),120);
assert.equal(durationMinutes(3,'days'),4320);
assert.equal(durationMinutes(366,'days'),null);
assert.equal(durationMinutes(1.5,'days'),null);
assert.equal(durationMinutes(365,'days'),MAX_AD_DURATION_MINUTES);
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-ads-unit-'));
process.env.DATA_DIR=work;
const {store}=await import('../server/store.ts');
const now=Date.now();
try{
 const ad=store.createAdvertisement('Test','Message',1,now);assert.ok(ad);
 assert.equal(adStatus(ad,now),'active');assert.equal(store.activeAdvertisements(now+59999).length,1);
 assert.equal(adStatus(ad,now+60000),'expired');assert.equal(store.activeAdvertisements(now+60000).length,0);
 store.changeAdvertisement(ad.id,{action:'edit',title:'Changed',message:'New message',allAudiencesConfirmed:true},now+1000);
 assert.equal(ad.endsAt,now+60000);
 store.changeAdvertisement(ad.id,{action:'publish',durationMinutes:2,allAudiencesConfirmed:true},now+61000);
 assert.equal(ad.endsAt,now+181000);assert.equal(store.activeAdvertisements(now+62000).length,1);
 store.changeAdvertisement(ad.id,{action:'stop'},now+63000);
 assert.equal(adStatus(ad,now+63000),'stopped');assert.equal(store.activeAdvertisements(now+64000).length,0);
 assert.equal(store.deleteAdvertisement(ad.id),true);assert.equal(store.getAdvertisements().length,0);
 for(let i=0;i<10;i++)assert.ok(store.createAdvertisement('Test','Message',5,now));
 assert.equal(store.createAdvertisement('Extra','Message',5,now),null);
 console.log('PASS: minute/hour/day conversion, exact expiry boundary, text edit preserves expiry, restart, stop, delete and active campaign cap.');
}finally{
 store.close();await fs.rm(work,{recursive:true,force:true});
}
