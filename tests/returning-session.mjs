import assert from 'node:assert/strict';
import {restoredSessionView} from '../src/lib/session-entry.ts';
const approved={verified:true,verificationStatus:'approved',banned:false};
assert.equal(restoredSessionView(approved),'chat');
assert.equal(restoredSessionView({...approved,banned:true}),'landing');
for(const status of ['pending','reupload_required'])assert.equal(restoredSessionView({...approved,verified:false,verificationStatus:status}),'verify');
for(const status of ['not_submitted','rejected'])assert.equal(restoredSessionView({...approved,verified:false,verificationStatus:status}),'landing');
assert.equal(restoredSessionView({...approved,verified:false}),'landing');
console.log('PASS: returning approved browser opens chat, no bypass for new/pending/rejected/reupload/banned visitors.');
