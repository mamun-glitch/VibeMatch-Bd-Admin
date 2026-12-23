/** Derive intentional-looking player actions from official iframe API samples.
 * Buffering, unstarted and cued states aren't shared pause commands.
 * A remote-command suppression interval prevents feedback loops.
 */
export type PlayerSample={at:number;time:number;state:number;rate:number;duration:number};
export type PlaybackChange={playing:boolean;position:number};
export function stablePlayer(sample:PlayerSample){return (sample.state===0||sample.state===1||sample.state===2)&&Number.isFinite(sample.time)&&sample.time>=0&&Number.isFinite(sample.duration)&&sample.duration>0;}
export function detectPlaybackChange(previous:PlayerSample|null,next:PlayerSample,sharedPlaying:boolean):PlaybackChange|null{
 if(!previous||!stablePlayer(previous)||!stablePlayer(next)||Math.abs(previous.duration-next.duration)>2)return null;
 const elapsed=Math.max(0,(next.at-previous.at)/1000),delta=next.time-previous.time;
 const playing=next.state===1;
 // State changes from a stable playing/paused state are shared. Do not treat
 // an unchanged paused player after blocked autoplay as a new pause.
 if(previous.state!==next.state&&((previous.state===1&&next.state===2)||(previous.state!==1&&next.state===1)||(previous.state===1&&next.state===0))){
  if(playing!==sharedPlaying)return {playing,position:next.time};
 }
 const expectedMax=previous.state===1?elapsed*Math.max(1,previous.rate,next.rate):0;
 // Buffering can reduce forward progress; it must not look like a rewind.
 const jumped=delta < -1.8 || delta > expectedMax+1.8;
 if(jumped&&next.state!==0)return {playing:sharedPlaying,position:next.time};
 return null;
}

/** One application per authoritative revision. A native action or a direct
 * user-gesture play/pause has already happened on the originating player.
 * Swallow only its matching server acknowledgement, not a partner's change.
 * Keep the observation gate closed through a remote seek's whole buffering
 * period and re-baseline on stable samples, even after a very long buffer.
 */
export class WatchRevisionGate {
 private revision=-1;
 private local:{revision:number;playing:boolean;position:number}|null=null;
 private settling=false;
 private stableAt:number|null=null;
 private earliest=0;
 private target:number|undefined;
 private deadline=0;
 noteLocal(baseRevision:number,playing:boolean,position:number){this.local={revision:baseRevision+1,playing,position};}
 clearLocal(){this.local=null;}
 accept(revision:number,playing:boolean,position:number):'duplicate'|'local'|'apply'{
  if(revision<=this.revision)return 'duplicate';
  this.revision=revision;
  const local=this.local;
  if(local&&revision>=local.revision)this.local=null;
  return local?.revision===revision&&local.playing===playing&&Math.abs(local.position-position)<0.05?'local':'apply';
 }
 begin(at:number,minimumMs=1800,target?:number){this.settling=true;this.stableAt=null;this.earliest=at+minimumMs;this.target=target;this.deadline=at+15000;}
 suppress(sample:PlayerSample){
  if(!this.settling)return false;
  if(!stablePlayer(sample)){this.stableAt=null;return true;}
  if(this.target!==undefined&&sample.at<this.deadline&&Math.abs(sample.time-this.target)>3){this.stableAt=null;return true;}
  if(this.stableAt===null)this.stableAt=sample.at;
  if(sample.at>=this.earliest&&sample.at-this.stableAt>=1050){this.settling=false;this.stableAt=null;}
  return true;
 }
}
