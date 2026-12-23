import {randomBytes,randomInt} from 'node:crypto';
import {GAME_KINDS,LUDO_FINISH,LUDO_SAFE,type GameKind,type GameMode,type GameAction,type GameView,type Board,type Seat,type Pick,type DiceValue} from '../shared/vibeplay';
type InternalBoard = Exclude<Board,{kind:'rock_paper_scissors'}>|{kind:'rock_paper_scissors';scores:[number,number];round:number;picks:[Pick|null,Pick|null];lastRound:{picks:[Pick,Pick];winner:Seat|null}|null};
type Game = Omit<GameView,'you'|'peerOnline'|'board'> & {members:[string,string];board:InternalBoard;updated:number};
export class GameError extends Error {}
const opposite=(s:Seat):Seat=>s===0?1:0;
const winLines=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function initial(kind:GameKind,mode:GameMode):InternalBoard{
 if(kind==='tic_tac_toe')return {kind,cells:Array(9).fill(null),turn:0};
 if(kind==='rock_paper_scissors')return {kind,scores:[0,0],round:1,picks:[null,null],lastRound:null};
 const count=mode==='quick'?2:4;
 return {kind,positions:[Array(count).fill(-1),Array(count).fill(-1)],turn:0,dice:null,lastRoll:null,legalMoves:[],mode};
}
export class VibePlay {
 private games=new Map<string,Game>();
 constructor(private rng=(max:number)=>randomInt(max),private now=()=>Date.now()){}
 private close(g:Game,reason:string){g.status='closed';g.reason=reason;g.revision++;g.updated=this.now();}
 private finish(g:Game,winner:Seat|null,reason:string){g.status='finished';g.winner=winner;g.reason=reason;}
 private get(key:string,members:[string,string]){
  let g=this.games.get(key);
  if(g&&(!members.every(id=>g!.members.includes(id))||this.now()-g.updated>(g.status==='invited'?60000:g.status==='playing'?30*60000:10*60000))){this.games.delete(key);g=undefined;}
  return g;
 }
 private view(g:Game,id:string,online:boolean):GameView{
  const you=g.members.indexOf(id) as Seat,b=g.board;
  const board:Board=b.kind==='rock_paper_scissors'?{kind:b.kind,scores:[...b.scores],round:b.round,myPick:b.picks[you],peerReady:b.picks[opposite(you)]!==null,lastRound:b.lastRound}:structuredClone(b);
  return {id:g.id,kind:g.kind,mode:g.mode,status:g.status,you,inviter:g.inviter,revision:g.revision,winner:g.winner,reason:g.reason,board,peerOnline:online};
 }
 state(key:string,members:[string,string],id:string,online:boolean,enabled:GameKind[]){
  const g=this.get(key,members);
  if(g&&!enabled.includes(g.kind)&&['invited','playing'].includes(g.status))this.close(g,'Game disabled by administrator.');
  return g?this.view(g,id,online):null;
 }
 action(key:string,members:[string,string],id:string,online:boolean,enabled:GameKind[],a:GameAction):GameView{
  let g=this.get(key,members);const seat=members.indexOf(id) as Seat;
  if(seat!==0&&seat!==1)throw new GameError('Conversation unavailable.');
  if(g&&!enabled.includes(g.kind)&&['invited','playing'].includes(g.status))this.close(g,'Game disabled by administrator.');
  if(a.action==='invite'||a.action==='rematch'){
   if(a.action==='rematch'&&(!g||g.id!==a.id||g.revision!==a.revision||g.status!=='finished'))throw new GameError('Game changed. Refresh and try again.');
   if(g&&['invited','playing'].includes(g.status))throw new GameError('An invitation or game is already active.');
   const kind=a.action==='invite'?a.kind:g!.kind,mode=a.action==='invite'?(a.mode??'classic'):g!.mode;
   if(!GAME_KINDS.includes(kind)||!enabled.includes(kind)||!online)throw new GameError('Game or partner unavailable.');
   this.sweep();if(this.games.size>=2000&&!this.games.has(key))throw new GameError('Game capacity reached. Try again later.');
   // Players can have only one active or pending game across conversations.
   for(const [k,x] of this.games)if(k!==key&&['invited','playing'].includes(x.status)&&x.members.some(p=>members.includes(p)))throw new GameError('One player already has a game.');
   g={id:'game_'+randomBytes(12).toString('hex'),kind,mode,status:'invited',inviter:seat,revision:1,winner:null,reason:'',members:[...members],board:initial(kind,mode),updated:this.now()};
   this.games.set(key,g);return this.view(g,id,online);
  }
  if(!g||g.id!==a.id)throw new GameError('Game no longer exists.');
  // In RPS simultaneous submissions for one round use the same revision. A
  // completed round always increments revision; a first choice does not.
  if(g.revision!==a.revision)throw new GameError('Game changed. Refresh and try again.');
  if(a.action==='exit'){
   if(g.status==='invited'||g.status==='playing')this.close(g,'A player left the game.');
   return this.view(g,id,online);
  }
  if(g.status==='invited'){
   if(seat===g.inviter||!['accept','decline'].includes(a.action))throw new GameError('Wait for your partner to respond.');
   if(a.action==='decline')this.close(g,'Invitation declined.');
   else {if(!online||!enabled.includes(g.kind))throw new GameError('Partner or game unavailable.');g.status='playing';g.revision++;g.updated=this.now();}
   return this.view(g,id,online);
  }
  if(g.status!=='playing'||!online||!enabled.includes(g.kind))throw new GameError('Game or partner unavailable.');
  const b=g.board;
  if(b.kind==='tic_tac_toe'){
   if(a.action!=='move'||!Number.isInteger(a.index)||a.index<0||a.index>8||b.turn!==seat||b.cells[a.index]!==null)throw new GameError('Invalid move.');
   b.cells[a.index]=seat;
   if(winLines.some(line=>line.every(i=>b.cells[i]===seat)))this.finish(g,seat,'Three in a row!');
   else if(b.cells.every(x=>x!==null))this.finish(g,null,'Draw.');
   else b.turn=opposite(seat);
  }else if(b.kind==='rock_paper_scissors'){
   if(a.action!=='pick'||!['rock','paper','scissors'].includes(a.pick)||b.picks[seat]!==null)throw new GameError('Choice already locked or invalid.');
   b.picks[seat]=a.pick;
   if(b.picks[0]===null||b.picks[1]===null){g.updated=this.now();return this.view(g,id,online);}
   const p=b.picks as [Pick,Pick];
   const winner:Seat|null=p[0]===p[1]?null:((p[0]==='rock'&&p[1]==='scissors')||(p[0]==='paper'&&p[1]==='rock')||(p[0]==='scissors'&&p[1]==='paper'))?0:1;
   b.lastRound={picks:[...p],winner};if(winner!==null)b.scores[winner]++;
   b.picks=[null,null];
   if(winner!==null&&b.scores[winner]>=2)this.finish(g,winner,'Best of three won!');
   else b.round++;
  }else{
   if(b.turn!==seat)throw new GameError('Wait for your turn.');
   if(a.action==='roll'){
    if(b.dice!==null)throw new GameError('Move a token first.');
    const dice=(1+this.rng(6)) as DiceValue;b.dice=dice;
    b.lastRoll={value:dice,seat,sequence:(b.lastRoll?.sequence||0)+1};
    b.legalMoves=b.positions[seat].flatMap((p,i)=>(p<0?dice===6:p<LUDO_FINISH&&p+dice<=LUDO_FINISH)?[i]:[]);
    if(!b.legalMoves.length){b.dice=null;b.turn=opposite(seat);g.reason='Rolled '+dice+' — no legal move.';}
    else g.reason='Rolled '+dice+'. Choose a token.';
   }else if(a.action==='move'&&b.dice!==null&&b.legalMoves.includes(a.index)){
    const dice=b.dice,p=b.positions[seat][a.index],next=p<0?0:p+dice;
    b.positions[seat][a.index]=next;
    let capture=false;
    if(next<=50){
     const square=(next+seat*26)%52,other=opposite(seat);
     if(!LUDO_SAFE.has(square))b.positions[other]=b.positions[other].map(q=>{if(q>=0&&q<=50&&(q+other*26)%52===square){capture=true;return -1;}return q;});
    }
    b.dice=null;b.legalMoves=[];g.reason=capture?'Token captured!':next===LUDO_FINISH?'Token reached home!':'Token moved.';
    if(b.positions[seat].every(x=>x===LUDO_FINISH))this.finish(g,seat,'All tokens reached home!');
    else if(dice!==6&&!capture)b.turn=opposite(seat);
   }else throw new GameError('Invalid roll or token.');
  }
  g.revision++;g.updated=this.now();return this.view(g,id,online);
 }
 endKey(key:string){this.games.delete(key);}
 endVisitor(id:string){for(const [k,g]of this.games)if(g.members.includes(id))this.games.delete(k);}
 sweep(valid?:(key:string,members:[string,string],kind:GameKind)=>boolean){for(const [k,g]of this.games){if(this.now()-g.updated>(g.status==='invited'?60000:g.status==='playing'?30*60000:10*60000)||(valid&&!valid(k,g.members,g.kind)))this.games.delete(k);}}
}
