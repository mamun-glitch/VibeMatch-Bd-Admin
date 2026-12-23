// Render the actual dashboard with different presence states.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const temp=mkdtempSync(join(root,'.friends-ui-'));
try{
 const out=join(temp,'friends.mjs');
 await build({absWorkingDir:root,entryPoints:['src/components/FriendsDashboard.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},jsx:'automatic',outfile:out});
 const {FriendsDashboard}=await import(pathToFileURL(out).href);
 const noop=()=>{};
 const profile={visitorId:'self',verified:true,verificationStatus:'approved',trustScore:50,banned:false,voiceAvailable:false,videoAvailable:false};
 const friend={friendshipId:'friend-id',visitorId:'peer',displayHandle:'Test Friend',gender:'prefer_not_to_say',online:true,badges:[],country:{name:'Unknown',flag:''}};
 const props={profile,friends:[friend],wsConnected:true,selectedId:friend.friendshipId,onSelectFriend:noop,unreadFriends:{'friend-id':true},sendErrors:{},messagesByFriendship:{'friend-id':[{id:'m1',friendshipId:'friend-id',senderId:'peer',text:'Hello friend',createdAt:new Date().toISOString()}]},blockedNoticesByFriendship:{},incomingCall:null,activeCall:null,signalHandlerRef:{current:null},onLoadMessages:noop,onSendFriendMessage:()=>true,onStartMatching:noop,onFriendRemoved:noop,onCallAction:noop,onSendSignal:noop};
 const render=(overrides={})=>renderToStaticMarkup(createElement(FriendsDashboard,{...props,...overrides}));
 const online=render();
 assert.match(online,/>Chat<\/span>/);assert.match(online,/Online now/);assert.match(online,/New message/);assert.match(online,/Hello friend/);assert.match(online,/Live private chat/);
 const onlineInput=online.match(/<input[^>]+aria-label="Friend message"[^>]*>/)[0];assert.doesNotMatch(onlineInput,/disabled/);
 assert.ok(online.indexOf('aria-label="Friend message"')<online.indexOf('VibeWatch'));
 const offline=render({friends:[{...friend,online:false}]});
 assert.match(offline,/>History<\/span>/);assert.match(offline,/Your friend is offline/);assert.match(offline,/Hello friend/);
 assert.match(offline.match(/<input[^>]+aria-label="Friend message"[^>]*>/)[0],/disabled/);
 const reconnect=render({wsConnected:false});
 assert.match(reconnect,/Reconnecting/);assert.match(reconnect.match(/<input[^>]+aria-label="Friend message"[^>]*>/)[0],/disabled/);
 assert.match(render({sendErrors:{'friend-id':'Your friend went offline.'}}),/Your friend went offline/);
 console.log('PASS: visible Chat/History controls, status, unread hint, chat before VibeWatch, offline history, disabled composer, reconnect and scoped errors.');
}finally{rmSync(temp,{recursive:true,force:true});}
