import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {recordReciprocalText,recordConnectedHeartbeat,durationProgress,TRUST_DURATION_MS} from '../server/trust-rewards.ts';
const work=await fs.mkdtemp(path.join(os.tmpdir(),'vm-trust-unit-'));
process.env.DATA_DIR=work;
const {store}=await import('../server/store.ts');
const {UNKNOWN_COUNTRY}=await import('../server/geo.ts');
const a=store.createVisitor(UNKNOWN_COUNTRY),b=store.createVisitor(UNKNOWN_COUNTRY);
for(const v of [a,b]){v.verified=true;v.verificationStatus='approved';v.trustScore=50;}
const aid=a.visitorId,bid=b.visitorId;
const legacyReward=store.addVisitorNotice(bid,{kind:'reward',placement:'top',title:'Positive feedback reward',text:'Legacy reward',delta:3,score:53});
const unrelatedName=store.addVisitorNotice(bid,{kind:'name',placement:'top',title:'Your nickname has been updated',text:'Name changed'});
assert.ok(legacyReward&&unrelatedName);
assert.ok(!store.getVisitorNotices(bid).some(n=>n.kind==='reward'));
assert.ok(store.getVisitorNotices(bid).some(n=>n.id===unrelatedName.id));
for(let i=0;i<40;i++)store.recordPairText(aid,bid);
assert.equal(store.getCallPair(aid,bid).exchanges,0);
store.recordPairText(bid,aid);
assert.equal(store.getCallPair(aid,bid).exchanges,1);
for(let i=0;i<38;i++){store.recordPairText(aid,bid);store.recordPairText(bid,aid);}
assert.equal(store.getCallPair(aid,bid).exchanges,39);
assert.equal(store.isPairReady(aid,bid),false);
store.recordPairText(bid,aid);store.recordPairText(bid,aid);
assert.equal(store.getCallPair(aid,bid).exchanges,39);
store.recordPairText(aid,bid);
assert.equal(store.getCallPair(aid,bid).exchanges,40);
assert.equal(store.isPairReady(aid,bid),true);
const activity={activeMs:0};
assert.equal(recordReciprocalText(activity,aid,0),false);
assert.equal(recordReciprocalText(activity,bid,TRUST_DURATION_MS),false);
assert.equal(activity.activeMs,0);
assert.deepEqual(durationProgress({textMs:activity.activeMs}),{targetSeconds:600,textSeconds:0,callSeconds:null,status:'tracking',awardedPoints:null});
assert.equal(durationProgress({textMs:123456}).textSeconds,123);
assert.equal(durationProgress({callMs:900000,checked:true,awardedPoints:0}).textSeconds,null);
assert.equal(durationProgress({callMs:900000,checked:true,awardedPoints:0}).callSeconds,600);
assert.equal(durationProgress({callMs:900000,checked:true,awardedPoints:0}).status,'earned');
assert.equal(durationProgress({textMs:600000,checked:true}).status,'unavailable');
assert.equal(durationProgress({}).status,'idle');

let t=TRUST_DURATION_MS;
for(let i=0;i<10;i++){t+=60000;assert.equal(recordReciprocalText(activity,i%2===0?aid:bid,t),i===9);}
const call={lastSeen:new Map(),activeMs:0};
for(let t=0;t<=TRUST_DURATION_MS;t+=10000){recordConnectedHeartbeat(call,aid,aid,bid,t);recordConnectedHeartbeat(call,bid,aid,bid,t);}
assert.equal(call.activeMs,TRUST_DURATION_MS);
const oneSided={lastSeen:new Map(),activeMs:0};for(let t=0;t<=TRUST_DURATION_MS;t+=10000)recordConnectedHeartbeat(oneSided,aid,aid,bid,t);
assert.equal(oneSided.activeMs,0);
const earned=store.rewardConversation(aid,bid,'room:synthetic');
assert.equal(earned.length,2);assert.equal(store.getTrustScore(aid),60);assert.equal(store.getTrustScore(bid),60);
assert.deepEqual(store.rewardConversation(aid,bid,'room:synthetic'),[]);
assert.equal(store.getDurationReward(aid,'room:synthetic').appliedDelta,10);
assert.equal(store.getDurationReward(bid,'room:synthetic').appliedDelta,10);
assert.equal(store.getDurationReward('unrelated','room:synthetic'),undefined);
assert.equal(store.getDurationReward(aid,'room:other'),undefined);

const prompt=store.registerChatFeedback('synthetic',aid,bid).find(p=>p.visitorId===aid).prompt;
assert.equal(store.submitChatFeedback(bid,prompt.id,'yes',''),null);
assert.equal(store.submitChatFeedback(aid,prompt.id,'yes','').reward.appliedDelta,3);
assert.equal(store.getTrustScore(bid),63);
assert.equal(store.submitChatFeedback(aid,prompt.id,'yes','').reward,null);
assert.equal(store.getTrustScore(bid),63);
store.reviewTrust(bid,36,'Test score near limit','test');
const next=store.registerChatFeedback('synthetic2',aid,bid).find(p=>p.visitorId===aid).prompt;
assert.equal(store.submitChatFeedback(aid,next.id,'yes','').reward.appliedDelta,1);
assert.equal(store.getTrustScore(bid),100);
assert.ok(!store.getVisitorNotices(bid).some(n=>n.kind==='reward'));
store.close();await fs.rm(work,{recursive:true,force:true});
console.log('PASS: one-way flooding ignored; 40 nonoverlapping exchanges; 10 active minutes excluding idle; once-per-room grant; feedback authorization, dedup and score cap.');
