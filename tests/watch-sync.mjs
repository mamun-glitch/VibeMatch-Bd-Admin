import assert from 'node:assert/strict';
import {detectPlaybackChange,stablePlayer,WatchRevisionGate} from '../src/lib/watch-sync.ts';
const sample=(time,state=1,at=0,duration=200,rate=1)=>({time,state,at,duration,rate});
assert.equal(detectPlaybackChange(sample(10),sample(10.35,1,350),true),null);
assert.equal(detectPlaybackChange(sample(10),sample(10,3,350),true),null);
assert.equal(stablePlayer(sample(10,3)),false);
assert.deepEqual(detectPlaybackChange(sample(10),sample(100,1,350),true),{playing:true,position:100});
assert.deepEqual(detectPlaybackChange(sample(100),sample(25,1,350),true),{playing:true,position:25});
assert.deepEqual(detectPlaybackChange(sample(30,2),sample(80,2,350),false),{playing:false,position:80});
assert.deepEqual(detectPlaybackChange(sample(30,1),sample(30.2,2,350),true),{playing:false,position:30.2});
assert.deepEqual(detectPlaybackChange(sample(30,2),sample(30.3,1,350),false),{playing:true,position:30.3});
assert.equal(detectPlaybackChange(sample(30,2),sample(30,2,350),true),null); // autoplay blocked, not a peer pause
assert.equal(detectPlaybackChange(sample(30,1),sample(31,1,8000),true),null); // buffering is not seeking
assert.equal(detectPlaybackChange(sample(30),sample(0,1,350,15),true),null); // different duration/ad transition
assert.equal(detectPlaybackChange(null,sample(100),true),null); // suppressed remote baseline
console.log('PASS: native play/pause, forward/backward seek, paused seek, buffering, autoplay rejection and remote baseline handling.');

// Revisions, rather than repeated reads of current playback time, drive seeks.
const sender=new WatchRevisionGate(),receiver=new WatchRevisionGate();
assert.equal(sender.accept(2,false,0),'apply');
assert.equal(receiver.accept(2,false,0),'apply');
sender.noteLocal(2,true,4);
assert.equal(sender.accept(3,true,4),'local'); // already played locally
assert.equal(receiver.accept(3,true,4),'apply');
assert.equal(receiver.accept(3,true,4),'duplicate'); // WS event + poll overlap
// Shared timeline seek is performed once on both acknowledged clients.
for(const gate of [sender,receiver]){
 assert.equal(gate.accept(4,true,95),'apply');
 for(let i=0;i<10;i++)assert.equal(gate.accept(4,true,95),'duplicate');
 assert.equal(gate.accept(3,true,4),'duplicate');
 gate.begin(100,1800,95);
 assert.equal(gate.suppress(sample(4,1,150)),true);
 assert.equal(gate.suppress(sample(4.4,1,2400)),true); // old playback position, seek still pending
 assert.equal(gate.suppress(sample(4.4,3,3100)),true);
 assert.equal(gate.suppress(sample(4.4,3,40000)),true); // very long buffer
 assert.equal(gate.suppress(sample(95,1,40350)),true); // actual remote seek
 assert.equal(gate.suppress(sample(96.2,1,41600)),true); // settle, baseline
 assert.equal(gate.suppress(sample(96.6,1,42000)),false);
}
sender.noteLocal(4,true,12);
assert.equal(sender.accept(5,true,12),'local'); // native rewind, no repeat seek
assert.equal(receiver.accept(5,true,12),'apply');
receiver.noteLocal(5,false,12);
assert.equal(receiver.accept(6,true,75),'apply'); // conflicting peer revision cannot be suppressed
console.log('PASS: duplicate-revision suppression, local acknowledgement suppression, one shared seek per client, long buffering and delayed seek re-baselining.');
