import assert from 'node:assert/strict';
import {RateLimiter,CHAT_MESSAGE_LIMIT,WS_EVENT_LIMIT,REPORT_SUBMISSION_LIMIT,POLL_PER_VISITOR_LIMIT,POLL_PER_NETWORK_LIMIT} from '../server/rate-limit.ts';

const now=1000;
const limiter=new RateLimiter();
limiter.within('recent',1,60000,now);
limiter.within('stale',1,60000,now);
limiter.prune(now+3600001);
assert.equal(limiter.size,0);
const cleanup=new RateLimiter();
cleanup.within('recent',1,60000,now);
cleanup.within('stale',1,60000,now);
cleanup.prune(now+3600000);
assert.equal(cleanup.size,2);
for(let i=0;i<CHAT_MESSAGE_LIMIT;i++)assert.equal(limiter.within('chat:visitor',CHAT_MESSAGE_LIMIT,10000,now),true);
assert.equal(limiter.within('chat:visitor',CHAT_MESSAGE_LIMIT,10000,now),false);
assert.equal(limiter.within('chat:visitor',CHAT_MESSAGE_LIMIT,10000,now),false);

for(let i=0;i<WS_EVENT_LIMIT;i++)assert.equal(limiter.within('ws:visitor',WS_EVENT_LIMIT,10000,now),true);
assert.equal(limiter.within('ws:visitor',WS_EVENT_LIMIT,10000,now),false);

for(let i=0;i<REPORT_SUBMISSION_LIMIT;i++)assert.equal(limiter.within('report:visitor',REPORT_SUBMISSION_LIMIT,60000,now),true);
assert.equal(limiter.within('report:visitor',REPORT_SUBMISSION_LIMIT,60000,now),false);

for(let visitor=0;visitor<10;visitor++){
  for(let i=0;i<240;i++)assert.equal(limiter.within('session:visitor:'+visitor,240,60000,now),true);
}
for(let i=0;i<POLL_PER_VISITOR_LIMIT;i++)assert.equal(limiter.within('poll:visitor',POLL_PER_VISITOR_LIMIT,60000,now),true);
assert.equal(limiter.within('poll:visitor',POLL_PER_VISITOR_LIMIT,60000,now),false);
for(let i=0;i<POLL_PER_NETWORK_LIMIT;i++)assert.equal(limiter.within('poll:network',POLL_PER_NETWORK_LIMIT,60000,now),true);
assert.equal(limiter.within('poll:network',POLL_PER_NETWORK_LIMIT,60000,now),false);

assert.equal(limiter.retryAfter('report:visitor',60000,now+1000),59);
console.log('PASS: controlled 100 chat/friend, 500 WebSocket, 10 report, separate poll and shared-network load limits.');
