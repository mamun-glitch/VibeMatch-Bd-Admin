import assert from 'node:assert/strict';
import {NoticeDismissalQueue,POPUP_LIFETIME_MS,shouldAutoDismiss,startPopupTimer} from '../src/lib/notice-dismissal.ts';
const popup={id:'notice-popup1',kind:'message',placement:'popup',title:'Admin message',text:'Private message',createdAt:new Date().toISOString()};
const second={...popup,id:'notice-popup2'};
const warning={...popup,id:'notice-warning',kind:'warning',placement:'top'};
const top={...popup,id:'notice-top',placement:'top'};
assert.equal(POPUP_LIFETIME_MS,5000);
assert.equal(shouldAutoDismiss(popup),true);
assert.equal(shouldAutoDismiss(top),false);
assert.equal(shouldAutoDismiss(warning),false);
assert.equal(shouldAutoDismiss({...warning,placement:'popup'}),false);
const realSet=globalThis.setTimeout,realClear=globalThis.clearTimeout;
try{
  // Simulated timer: expire the first popup only after the configured 5s.
  const timers=new Map();let seq=0,now=0;
  globalThis.setTimeout=(fn,ms)=>{const id=++seq;timers.set(id,{fn,due:now+ms});return id;};
  globalThis.clearTimeout=id=>timers.delete(id);
  const tick=ms=>{now+=ms;for(const[id,t]of timers)if(t.due<=now){timers.delete(id);t.fn();}};
  const fired=[];
  startPopupTimer(popup.id,id=>fired.push(id));
  tick(4999);assert.deepEqual(fired,[]);
  tick(1);assert.deepEqual(fired,[popup.id]);
  const cancel=startPopupTimer(second.id,id=>fired.push(id));
  tick(1000);cancel();tick(5000);
  assert.deepEqual(fired,[popup.id]);
}finally{globalThis.setTimeout=realSet;globalThis.clearTimeout=realClear;}

const map=new Map();
const storage={getItem:key=>map.get(key)??null,setItem:(key,value)=>map.set(key,value),removeItem:key=>map.delete(key)};
let now=1000;
const queue=new NoticeDismissalQueue('visitor1',storage,()=>now);
assert.equal(queue.hide(popup.id),true);
assert.equal(queue.hide(popup.id),false);
assert.deepEqual(queue.visible([popup,second,warning,top]).map(n=>n.id),[second.id,warning.id,top.id]);
let sends=0;
await queue.flush(async()=>{sends++;throw Object.assign(Error('rate limit'),{retryAfterMs:30000});});
assert.equal(sends,1);
assert.ok(!JSON.stringify([...map.values()]).includes(popup.text));
await queue.flush(async()=>sends++);
assert.equal(sends,1);
const reloadedWhileOffline=new NoticeDismissalQueue('visitor1',storage,()=>now);
assert.deepEqual(reloadedWhileOffline.visible([popup,second]).map(n=>n.id),[second.id]);
const otherVisitor=new NoticeDismissalQueue('visitor2',storage,()=>now);
assert.equal(otherVisitor.visible([popup]).length,1);
now+=30000;
const sent=[];
await queue.flush(async id=>{sent.push(id);});
assert.deepEqual(sent,[popup.id]);
assert.equal(map.has(queue.key),false);
// A stale GET in the current mount must not bring back an acknowledged popup.
assert.deepEqual(queue.visible([popup,second]).map(n=>n.id),[second.id]);
// Multiple notifications and manual warning dismissal remain independent.
queue.hide(second.id);queue.hide(warning.id);
let release;
const first=new Promise(resolve=>{release=resolve;});
const flushing=queue.flush(async id=>{sent.push(id);if(id===second.id)await first;});
queue.hide(top.id);
await queue.flush(async()=>{throw Error('must not overlap');});
release();await flushing;
assert.deepEqual(sent,[popup.id,second.id,warning.id,top.id]);
assert.equal(queue.visible([popup,second,warning,top]).length,0);
assert.equal(map.has(queue.key),false);
console.log('PASS: 5-second timer, cancellation, independent notice IDs, instant local hide, persistent offline queue, Retry-After, serial acknowledgements, stale GET suppression and visitor isolation.');
