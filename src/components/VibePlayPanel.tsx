import {playVibeSound,useExperience} from '../lib/experience';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Gamepad2,ChevronDown,Dices,Trophy,RefreshCw,X} from 'lucide-react';
import {GAME_NAMES,LUDO_TRACK,LUDO_SAFE,LUDO_FINISH,ludoPoint,type GameContext,type GameResponse,type GameAction,type GameView,type Seat,type Pick,type DiceValue,type LudoRoll} from '../../shared/vibeplay';
import {api,ApiError} from '../lib/api';
import './VibePlayPanel.css';

const picks:Record<Pick,string>={rock:'✊',paper:'✋',scissors:'✌️'};
const icon={tic_tac_toe:'✕ ○',rock_paper_scissors:'✊ ✋ ✌️',ludo:'🎲'};
// All three games share this brand header in the actual play panel.
export function VibePlayBrand({status}:{status:string}){
 return <header className="vp-brand">
   <img className="vp-brand-logo" src="/assets/brand/vibematch-home-logo.webp" alt="VibeMatch BD" width={1600} height={533} draggable={false}/>
   <div className="vp-head"><strong>VibePlay</strong><span>{status}</span></div>
 </header>;
}
const pipPositions:Record<DiceValue,readonly number[]>={
 1:[4],2:[0,8],3:[0,4,8],4:[0,2,6,8],5:[0,2,4,6,8],6:[0,2,3,5,6,8],
};
export function LudoDiceDisplay({lastRoll,you,rolling=false}:{lastRoll:LudoRoll|null;you:Seat;rolling?:boolean}){
 const value=lastRoll?.value;
 const result=value?'Rolled '+value:'No roll yet';
 return <div className="vp-die-result" role="status" aria-live="polite" aria-atomic="true">
   <div key={lastRoll?.sequence??0} className={'vp-die-face'+(value?' vp-die-landed':' vp-die-empty')+(rolling?' vp-die-pending':'')} role="img" aria-label={value?'Dice showing '+value:'Dice not rolled yet'} data-dice-value={value??''}>
     {value?Array.from({length:9},(_,i)=><span key={i} className={'vp-die-slot'+(pipPositions[value].includes(i)?' vp-die-pip':'')} aria-hidden="true"/>):<span className="vp-die-question" aria-hidden="true">?</span>}
   </div>
   <div className="vp-die-caption">
     <strong>{result}</strong>
     <span>{lastRoll?(lastRoll.seat===you?'You rolled':'Partner rolled'):'Roll to start'}</span>
   </div>
 </div>;
}
export function LudoBoard({board,you}:{board:Extract<GameView['board'],{kind:'ludo'}>;you:Seat}){
 const pointKey=(r:number,c:number)=>r+','+c;
 const track=new Map(LUDO_TRACK.map(([r,c],i)=>[pointKey(r,c),i]));
 const tokens=new Map<string,{seat:Seat;index:number}[]>();
 for(const seat of [0,1] as const)board.positions[seat].forEach((p,index)=>{
  let point:readonly[number,number];
  if(p<0)point=seat===0?[2+Math.floor(index/2)*2,2+index%2*2]:[10+Math.floor(index/2)*2,10+index%2*2];
  else point=ludoPoint(seat,p);
  const key=pointKey(...point);tokens.set(key,[...(tokens.get(key)||[]),{seat,index}]);
 });
 return <div className="vp-ludo" role="img" aria-label="Two-player Ludo board with V52 center logo">
  {Array.from({length:225},(_,index)=>{
   const r=Math.floor(index/15),c=index%15,key=pointKey(r,c),square=track.get(key),cellTokens=tokens.get(key)||[];
   const greenBase=r<6&&c<6,blueBase=r>8&&c>8,homeGreen=r===7&&c>=1&&c<=6,homeBlue=r===7&&c>=8&&c<=13;
   const cls=greenBase||homeGreen||square===0?'vp-ludo-green':blueBase||homeBlue||square===26?'vp-ludo-blue':square!==undefined?'vp-ludo-track':r>=6&&r<=8&&c>=6&&c<=8?'vp-ludo-center':'';
   // Explicit coordinates keep every square in place when the decorative
   // center image spans the same grid. The two home endpoints stay outlined.
   const finish=r===7&&(c===6||c===8);
   return <div key={key} style={{gridRow:r+1,gridColumn:c+1}} className={'vp-ludo-cell '+cls+(finish?' vp-ludo-home-finish':'')}>{square!==undefined&&LUDO_SAFE.has(square)&&!cellTokens.length&&<span className="vp-safe">★</span>}
     {cellTokens.map(t=><span key={t.seat+':'+t.index} className={'vp-token '+(t.seat===0?'vp-token-green':'vp-token-blue')} title={(t.seat===you?'Your':'Partner')+' token '+(t.index+1)}>{t.index+1}</span>)}
   </div>;
  })}
  <div className="vp-ludo-center-logo" aria-hidden="true">
   <img src="/assets/brand/vibex52-ludo-logo.webp" alt="" width={1254} height={1254} draggable={false}/>
  </div>
 </div>;
}
export function VibePlayPanel({context,proSessionId}:{context?:GameContext;proSessionId?:string}){
 const {t}=useExperience();
 const key=proSessionId?'pro:'+proSessionId:context?.roomId?'room:'+context.roomId:'friend:'+context?.friendshipId;
 // Context is fixed for this keyed component; reconstruct from the primitive.
 const ctx=useCallback(():GameContext=>key.startsWith('room:')?{roomId:key.slice(5)}:{friendshipId:key.slice(7)},[key]);
 const [data,setData]=useState<GameResponse|null>(null),[open,setOpen]=useState(false),[mutating,setBusy]=useState(false),[recovering,setRecovering]=useState(false),[error,setError]=useState('');
 const busy=mutating||recovering;
 const [rolling,setRolling]=useState(false);
 const [mode,setMode]=useState<'classic'|'quick'>('classic');
 const current=useRef<GameResponse|null>(null),alive=useRef(true),seq=useRef(0),loading=useRef(false),actionPending=useRef(false);
 const retryAt=useRef(0),refreshNeeded=useRef(false),lastRead=useRef(0),refreshTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const apply=(response:GameResponse)=>{
   const previous=current.current?.game,next=response.game;
   if(previous&&next&&previous.id===next.id&&previous.revision>next.revision)return;
   if(next&&(!previous||next.id!==previous.id||next.revision!==previous.revision))playVibeSound(next.status==='finished'?'reward':'game');
   current.current=response;setData(response);
   if(next&&["invited","playing","finished"].includes(next.status)&&(previous?.id!==next.id||previous?.status!==next.status))setOpen(true);
 };
 const pause=(e:unknown)=>{
   const rate=e instanceof ApiError&&e.status===429;
   retryAt.current=Date.now()+Math.max(1000,rate?(e.retryAfterMs??15000):5000);
   setRecovering(true);
   setError(rate?'Game syncing paused briefly. Your current board stays visible; syncing will resume automatically.':'Game connection interrupted. Reconnecting automatically…');
 };
 const load=useCallback(async()=>{
   if(!alive.current||document.hidden||Date.now()<retryAt.current)return;
   if(loading.current||actionPending.current){refreshNeeded.current=true;return;}
   const remaining=750-(Date.now()-lastRead.current);
   if(remaining>0){
     if(!refreshTimer.current)refreshTimer.current=setTimeout(()=>{refreshTimer.current=null;void load();},remaining);
     return;
   }
   loading.current=true;lastRead.current=Date.now();refreshNeeded.current=false;const request=++seq.current;
   try{
     const r=await (proSessionId?api.proGameState(proSessionId,AbortSignal.timeout(8000)):api.gameState(ctx(),AbortSignal.timeout(8000)));
     if(alive.current&&request===seq.current){apply(r);setRecovering(false);setError('');retryAt.current=0;}
   }catch(e){
     if(alive.current&&request===seq.current){
       if(e instanceof ApiError&&[400,401,403,410].includes(e.status)){
         current.current=null;setData(null);setRecovering(false);setError(e.message);retryAt.current=Date.now()+10000;
       }else pause(e);
     }
   }finally{
     loading.current=false;
     if(alive.current&&refreshNeeded.current&&!actionPending.current){refreshNeeded.current=false;void load();}
   }
 },[ctx,proSessionId]);
 useEffect(()=>{
   alive.current=true;void load();
   const refresh=()=>void load();
   // The peer's WebSocket update is immediate; this slower poll is recovery
   // for missed notifications, tab switches and reconnects.
   const interval=window.setInterval(refresh,10000);
   window.addEventListener('vibeplay:update',refresh);
   document.addEventListener('visibilitychange',refresh);
   window.addEventListener('online',refresh);
   return()=>{alive.current=false;seq.current++;window.clearInterval(interval);if(refreshTimer.current){clearTimeout(refreshTimer.current);refreshTimer.current=null;}window.removeEventListener('vibeplay:update',refresh);document.removeEventListener('visibilitychange',refresh);window.removeEventListener('online',refresh);};
 },[load]);
 async function act(command:GameAction){
   if(actionPending.current||recovering||Date.now()<retryAt.current)return;
   actionPending.current=true;setBusy(true);if(command.action==='roll')setRolling(true);setError('');const request=++seq.current;
   let resync=false;
   try{
     const r=await (proSessionId?api.proGameAction(proSessionId,command):api.gameAction(ctx(),command));
     if(alive.current&&request===seq.current){apply(r);setRecovering(false);retryAt.current=0;}
   }catch(e){
     if(alive.current){
       if(e instanceof ApiError&&e.status===409){setError(e.message);resync=true;}
       else if(e instanceof ApiError&&[400,401,403,410].includes(e.status)){setError(e.message);current.current=null;setData(null);resync=true;}
       else pause(e);
     }
   }finally{
     actionPending.current=false;if(alive.current){setBusy(false);setRolling(false);if(resync||refreshNeeded.current){refreshNeeded.current=false;void load();}}
   }
 }
 const g=data?.game,active=g?.status==='invited'||g?.status==='playing',incoming=g?.status==='invited'&&g.inviter!==g.you;
 const expanded=open||incoming;
 const send=(action:'accept'|'decline'|'exit'|'rematch'|'roll')=>{if(g)void act({action,id:g.id,revision:g.revision});};
 const canMove=!!g&&g.status==='playing'&&g.peerOnline&&!busy;
 const b=g?.board;
 if(!data&&!open)return <div className="vp-wrap"><button type="button" className="vp-trigger" onClick={()=>{setOpen(true);void load();}}><Gamepad2 size={19}/> Play Together</button></div>;
 return <section className="vp-wrap" aria-label="VibePlay">
   <button type="button" className="vp-trigger" aria-expanded={!!expanded} onClick={()=>setOpen(v=>!v)}><Gamepad2 size={20}/><span>{t("Play Together")}</span><span className="vp-sub">{incoming?'New invitation':g?.status==='playing'?GAME_NAMES[g.kind]:'VibePlay'}</span><ChevronDown size={16}/></button>
   {expanded&&<div className="vp-panel">
    <VibePlayBrand status={recovering?'Reconnecting…':data?.peerOnline?(proSessionId?'VibeMate Pro · AI':'Partner online'):data?'Partner offline':'Connecting…'}/>
    {error&&<p className="vp-error" role="status">{error}</p>}
    {(!g||g.status==='closed')&&<>
     {g?.reason&&<p className="vp-muted">{g.reason}</p>}
     <div className="vp-games">{data?.enabled.map(kind=><button key={kind} className="vp-game-tile" disabled={busy||!data.peerOnline} onClick={()=>void act({action:'invite',kind,mode:kind==='ludo'?mode:'classic'})}><span aria-hidden="true">{icon[kind]}</span>{GAME_NAMES[kind]}</button>)}</div>
     {!!data?.enabled.includes('ludo')&&<label className="vp-muted">Ludo mode <select value={mode} onChange={e=>setMode(e.target.value as typeof mode)} className="vp-select"><option value="classic">Classic (4 tokens)</option><option value="quick">Quick (2 tokens)</option></select></label>}
     {!data?.enabled.length&&<p className="vp-muted">Games are currently unavailable.</p>}
    </>}
    {g?.status==='invited'&&<div className="vp-invitation"><strong>{incoming?'Your partner invited you to':'Waiting for your partner:'} {GAME_NAMES[g.kind]}{g.kind==='ludo'?' · '+g.mode:''}</strong><div className="vp-actions">{incoming?<><button disabled={busy||!g.peerOnline} onClick={()=>send('accept')}>{t('Accept')}</button><button disabled={busy} onClick={()=>send('decline')}>{t('Decline')}</button></>:<button disabled={busy} onClick={()=>send('exit')}>Cancel invitation</button>}</div></div>}
    {g&&(g.status==='playing'||g.status==='finished')&&<>
      <div className="vp-head"><strong>{GAME_NAMES[g.kind]}</strong>{g.status==='playing'&&<button className="vp-small" disabled={busy} onClick={()=>send('exit')}><X size={14}/> Exit game</button>}</div>
      {g.status==='finished'&&<div className="vp-result" role="status"><Trophy size={23}/>{t(g.winner===null?'Draw':g.winner===g.you?'You won!':'Partner won!')}<span>{g.reason}</span></div>}
      {g.status==='playing'&&!g.peerOnline&&<p className="vp-muted">Waiting for your partner to reconnect.</p>}
      {b?.kind==='tic_tac_toe'&&<><p className="vp-muted">You: {g.you===0?'X':'O'} · {g.status==='playing'?(b.turn===g.you?'Your turn':'Partner’s turn'):'Game ended'}</p><div className="vp-ttt">{b.cells.map((cell,index)=><button key={index} aria-label={'Square '+(index+1)+(cell===null?', empty':cell===0?', X':', O')} disabled={!canMove||b.turn!==g.you||cell!==null} onClick={()=>void act({action:'move',id:g.id,revision:g.revision,index})} className={cell===0?'vp-x':'vp-o'}>{cell===null?'':cell===0?'X':'O'}</button>)}</div></>}
      {b?.kind==='rock_paper_scissors'&&<><p className="vp-score">You {b.scores[g.you]} · {b.scores[g.you===0?1:0]} Partner</p><p className="vp-muted">First to 2 wins · Round {b.round}{b.peerReady?' · Partner ready':''}</p><div className="vp-actions vp-rps">{(Object.keys(picks) as Pick[]).map(p=><button key={p} disabled={!canMove||!!b.myPick} onClick={()=>void act({action:'pick',id:g.id,revision:g.revision,pick:p})} className={b.myPick===p?'vp-chosen':''}><span>{picks[p]}</span>{p}</button>)}</div>{b.myPick&&<p className="vp-muted">Choice locked. Waiting for both players.</p>}{b.lastRound&&<p className="vp-muted">Last round: {picks[b.lastRound.picks[g.you]]} vs {picks[b.lastRound.picks[g.you===0?1:0]]} · {b.lastRound.winner===null?'Tie':b.lastRound.winner===g.you?'You won':'Partner won'}</p>}</>}
      {b?.kind==='ludo'&&<><p className="vp-muted">You are {g.you===0?'green':'cyan'} · {b.mode==='classic'?'4':'2'} tokens · {b.turn===g.you?'Your turn':'Partner’s turn'}</p><div className="vp-dice">
        <LudoDiceDisplay key={g.id} lastRoll={b.lastRoll??null} you={g.you} rolling={rolling}/>
        <button type="button" className="vp-roll-button" disabled={!canMove||b.turn!==g.you||b.dice!==null} onClick={()=>send('roll')}><Dices size={19}/> {t(rolling?'Rolling…':b.dice!==null?(b.turn===g.you?'Choose a token':'Partner moving'):b.turn===g.you?'Roll dice':'Partner’s turn')}</button>
      </div><LudoBoard board={b} you={g.you}/>{g.reason&&<p className="vp-muted vp-ludo-message" role="status">{g.reason}</p>}<div className="vp-actions">{b.positions[g.you].map((p,index)=><button key={index} disabled={!canMove||b.turn!==g.you||!b.legalMoves.includes(index)} onClick={()=>void act({action:'move',id:g.id,revision:g.revision,index})}>Token {index+1} · {p<0?'Base':p===LUDO_FINISH?'Home':p+1}</button>)}</div><details className="vp-muted"><summary>Rules</summary>Roll a 6 to leave base. A 6 or capture grants another turn; safe squares cannot be captured. Reach home by exact roll. No legal move passes the turn. First to bring all tokens home wins.</details></>}
      {g.status==='finished'&&<button className="vp-small" disabled={busy||!g.peerOnline} onClick={()=>send('rematch')}><RefreshCw size={15}/> Invite rematch</button>}
    </>}
    <p className="vp-muted">Play for fun. Normal chat safety rules remain active.</p>
   </div>}
 </section>;
}
