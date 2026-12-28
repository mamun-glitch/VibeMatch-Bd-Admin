import {randomInt,randomUUID} from 'node:crypto';
import {VibePlay,GameError} from './vibeplay';
import {GAME_NAMES,LUDO_FINISH,LUDO_SAFE,type GameAction,type GameKind,type GameView,type Pick} from '../shared/vibeplay';
import type {ProSnapshot,ProPersona,ProMessage,ProHealth} from '../shared/vibemate-pro';
export const PRO_WAIT_MS=15_000;
export const PRO_MODEL='qwen2.5:1.5b';
const MODEL_URL='http://127.0.0.1:11434';
const INSTRUCTION='You are VibeMate Pro, a clearly disclosed AI companion, never a real human. Be friendly, playful, respectful and brief, in the user’s language (Bangla, Banglish or English). Do not pretend to have a real age, body, personal location, contact information or romantic relationship. Never request or share private information, links, numbers, social accounts, sexual content, abuse or harmful instructions. Do not claim to perform actions. Games and human matching are handled by the application. Reply in 1-3 short sentences.';
export function proPersona(gender:unknown):ProPersona{return gender==='male'?'female':gender==='female'?'male':'neutral';}
export function proGameIntent(text:string):GameKind|null{
 if(/\b(?:not|don.t|no|never)\b|খেলব না|খেলতে চাই না|khelbo na|khelte chai na/iu.test(text))return null;
 const direct=/^(?:ludo|rps|tic[\s-]*tac[\s-]*toe|rock[\s-]*paper[\s-]*scissors|লুডু|টিক ট্যাক টো)[!.?\s]*$/iu.test(text.trim());
 if(!direct&&!/(?:play|khel|খেল|challenge|start|চলো|cholo|চল)/iu.test(text))return null;
 if(/\bludo\b|লুডু/iu.test(text))return 'ludo';
 if(/tic[\s-]*tac[\s-]*toe|টিক ট্যাক|টিকট্যাক/iu.test(text))return 'tic_tac_toe';
 if(/rock[\s-]*paper[\s-]*scissors|\brps\b|রক পেপার/iu.test(text))return 'rock_paper_scissors';
 return null;
}
function fallback(t:string):string{
 if(/কেমন|kemon|how are you/iu.test(t))return 'ভালো আছি! তুমি কেমন আছো?';
 if(/bored|boring|বোর/iu.test(t))return 'চলো একটা game খেলি! Tic Tac Toe, RPS অথবা Ludo?';
 if(/^(hi|hello|hey|salam)\b|হ্যালো|সালাম/iu.test(t))return 'Hey! আজকের দিনটা কেমন গেল?';
 if(/game|play|khel|খেল/iu.test(t))return 'Tic Tac Toe, Rock Paper Scissors, অথবা Ludo বেছে নাও।';
 return 'Local AI model এখন ব্যস্ত অথবা offline। চাইলে আমরা game খেলতে পারি!';
}
type Session={id:string;userId:string;persona:ProPersona;messages:ProMessage[];recentInput:string[];recentOutput:string[];busy:boolean;abort:AbortController;last:number;nudged:boolean;error:string|null;};
type Options={eligible:(id:string)=>boolean;moderate:(text:string,history:string[],id:string,direction:'input'|'output')=>Promise<boolean>;send:(id:string,event:Record<string,unknown>)=>void;games:()=>GameKind[];fetcher?:typeof fetch;now?:()=>number;};
const wins=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function score(c:(0|1|null)[],turn:0|1):number{if(wins.some(w=>w.every(i=>c[i]===1)))return 1;if(wins.some(w=>w.every(i=>c[i]===0)))return -1;if(c.every(x=>x!==null))return 0;const vals=c.flatMap((x,i)=>{if(x!==null)return [];const next=c.slice();next[i]=turn;return [score(next,turn===0?1:0)]});return turn===1?Math.max(...vals):Math.min(...vals);}
export class VibeMatePro{
 private sessions=new Map<string,Session>();private games=new VibePlay();private fetcher:typeof fetch;private now:()=>number;private generating=false;private healthState:ProHealth['modelState']='unknown';private lastProbe=0;private probing=false;
 constructor(private o:Options){this.fetcher=o.fetcher??fetch;this.now=o.now??Date.now;}
 health():ProHealth{return {model:PRO_MODEL,modelState:this.generating?'busy':this.healthState,activeSessions:this.sessions.size,generationBusy:this.generating};}
 async probe(){if(this.probing||this.now()-this.lastProbe<15000)return;this.lastProbe=this.now();this.probing=true;try{const r=await this.fetcher(MODEL_URL+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(1500)});const data=r.ok?await r.json():null;this.healthState=data?.models?.some((m:{name?:string;model?:string})=>m.name===PRO_MODEL||m.model===PRO_MODEL)?'ready':'offline';}catch{this.healthState='offline';}finally{this.probing=false;}}
 private append(s:Session,role:ProMessage['role'],content:string){s.messages.push({id:randomUUID(),role,content});s.messages=s.messages.slice(-24);}
 private valid(s:Session){return this.sessions.get(s.userId)===s&&this.o.eligible(s.userId)&&!s.abort.signal.aborted;}
 private snapshot(s:Session):ProSnapshot{return {sessionId:s.id,persona:s.persona,messages:s.messages.slice(),busy:s.busy,modelState:this.generating?'busy':this.healthState,error:s.error};}
 private publish(s:Session){if(this.valid(s))this.o.send(s.userId,{type:'pro:state',state:this.snapshot(s)});}
 start(id:string,gender:unknown){if(this.sessions.has(id)||!this.o.eligible(id)||this.sessions.size>=100)return;const s:Session={id:randomUUID(),userId:id,persona:proPersona(gender),messages:[],recentInput:[],recentOutput:[],busy:false,abort:new AbortController(),last:this.now(),nudged:false,error:null};this.sessions.set(id,s);this.append(s,'assistant','Hi! আমি VibeMate Pro, তোমার '+(s.persona==='neutral'?'':s.persona+' ')+'AI companion. গল্প করব, নাকি game খেলব?');this.publish(s);void this.probe();}
 has(id:string){return this.sessions.has(id);}
 sendState(id:string){const s=this.sessions.get(id);if(s)this.publish(s);}
 end(id:string){const s=this.sessions.get(id);if(!s)return;s.abort.abort();this.games.endKey('pro:'+s.id);this.sessions.delete(id);this.o.send(id,{type:'pro:ended',sessionId:s.id});}
 endAll(){for(const id of this.sessions.keys())this.end(id);}
 tick(){for(const [id,s] of this.sessions){if(!this.valid(s)){this.end(id);continue;}if(!s.nudged&&!s.busy&&this.now()-s.last>=45000){const game=this.gameView(s);if(game?.status!=='playing'&&game?.status!=='invited'){s.nudged=true;this.append(s,'assistant','চাইলে আমরা একটা game খেলতে পারি, বা গল্প করতে পারি!');this.publish(s);}}}}
 private require(id:string,sessionId:unknown){const s=this.sessions.get(id);if(!s||s.id!==sessionId||!this.valid(s))throw new GameError('AI companion session ended.');return s;}
 private touch(s:Session){s.last=this.now();s.nudged=false;}
 private members(s:Session):[string,string]{return [s.userId,'ai:'+s.id];}
 private gameView(s:Session,bot=false){const members=this.members(s);return this.games.state('pro:'+s.id,members,members[bot?1:0],true,this.o.games());}
 private action(s:Session,cmd:GameAction,bot=false){const members=this.members(s);return this.games.action('pro:'+s.id,members,members[bot?1:0],true,this.o.games(),cmd);}
 private playBot(s:Session):GameView|null{
  // The original VibePlay engine, not the language model, controls every legal move.
  for(let i=0;i<24;i++){const g=this.gameView(s,true);if(!g||g.status!=='playing')break;const b=g.board,base={id:g.id,revision:g.revision};
   if(b.kind==='tic_tac_toe'){if(b.turn!==1)break;let best=-2,at=-1;for(const j of [4,0,2,6,8,1,3,5,7])if(b.cells[j]===null){const c=b.cells.slice();c[j]=1;const v=score(c,0);if(v>best){best=v;at=j;}}if(at<0)break;this.action(s,{action:'move',...base,index:at},true);}
   else if(b.kind==='rock_paper_scissors'){if(b.myPick)break;this.action(s,{action:'pick',...base,pick:(['rock','paper','scissors'] as Pick[])[randomInt(3)]},true);break;}
   else{if(b.turn!==1)break;if(b.dice===null){this.action(s,{action:'roll',...base},true);continue;}const d=b.dice;const scores=b.legalMoves.map(index=>{const p=b.positions[1][index],n=p<0?0:p+d,sq=(26+n)%52,capture=n<=50&&!LUDO_SAFE.has(sq)&&b.positions[0].some(q=>q>=0&&q<=50&&q===sq);return {index,score:Number(capture)*100+Number(n===LUDO_FINISH)*80+Number(p<0)*25+n/60};});scores.sort((a,b)=>b.score-a.score);if(!scores.length)break;this.action(s,{action:'move',...base,index:scores[0].index},true);}
  }
  return this.gameView(s);
 }
 gameState(id:string,sid:unknown){const s=this.require(id,sid);return {game:this.playBot(s),enabled:this.o.games(),peerOnline:true};}
 gameAction(id:string,sid:unknown,cmd:GameAction){const s=this.require(id,sid);this.touch(s);let g=this.action(s,cmd);if(g.status==='invited'&&g.inviter===0&&(cmd.action==='invite'||cmd.action==='rematch'))this.action(s,{action:'accept',id:g.id,revision:g.revision},true);g=this.playBot(s)??g;this.o.send(id,{type:'game:update'});return {game:g,enabled:this.o.games(),peerOnline:true};}
 refreshGames(){for(const s of this.sessions.values()){this.gameView(s);this.o.send(s.userId,{type:'game:update'});}}
 async chat(id:string,sid:unknown,raw:unknown){
  const s=this.require(id,sid);
  if(s.busy){s.error='Please wait for the previous reply.';this.publish(s);return;}
  const text=typeof raw==='string'?raw.trim():'';if(!text||text.length>500){s.error='Write a message of up to 500 characters.';this.publish(s);return;}
  s.busy=true;s.error=null;this.touch(s);this.publish(s);
  try{
   const allowed=await this.o.moderate(text,s.recentInput,id,'input');s.recentInput=[...s.recentInput,text].slice(-10);
   if(!this.valid(s))return;
   if(!allowed){s.error='Message blocked by VibeMatch safety rules.';return;}
   this.append(s,'user',text);
   const game=proGameIntent(text);
   if(game){if(!this.o.games().includes(game)){this.append(s,'assistant','এই game এখন available নয়। অন্য game খেলবে?');return;}
    try{this.gameAction(id,sid,{action:'invite',kind:game});this.append(s,'assistant','Challenge accepted! চলো '+GAME_NAMES[game]+' খেলি।');}catch{this.append(s,'assistant','আগের game শেষ করে আবার শুরু করো।');}return;
   }
   let answer=fallback(text);
   // Single bounded generation, no remote API, no model-selected URLs/models.
   if(!this.generating){
    this.generating=true;
    try{const response=await this.fetcher(MODEL_URL+'/api/chat',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},signal:AbortSignal.any([s.abort.signal,AbortSignal.timeout(25000)]),body:JSON.stringify({model:PRO_MODEL,stream:false,keep_alive:'30s',options:{num_ctx:1024,num_predict:80,num_thread:1,temperature:0.7},messages:[{role:'system',content:INSTRUCTION+' Virtual persona: '+s.persona+'.'},...s.messages.slice(-10).map(({role,content})=>({role,content}))]})});if(!response.ok)throw Error('Local model unavailable');const result=await response.json();if(typeof result.message?.content!=='string'||!result.message.content.trim()||result.message.content.length>500)throw Error('Invalid local reply');answer=result.message.content.trim();this.healthState='ready';}catch{if(!s.abort.signal.aborted)this.healthState='offline';}finally{this.generating=false;}
   }
   if(!this.valid(s))return;
   const outputAllowed=await this.o.moderate(answer,s.recentOutput,id,'output');
   if(!this.valid(s))return;
   if(!outputAllowed)answer='চলো অন্য কোনো বিষয় নিয়ে কথা বলি, অথবা game খেলি।';
   s.recentOutput=[...s.recentOutput,answer].slice(-10);this.append(s,'assistant',answer);
  }catch{if(this.valid(s))s.error='AI companion is temporarily unavailable. Try a game.';}
  finally{s.busy=false;this.publish(s);}
 }
}
