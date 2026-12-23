import {randomUUID} from 'node:crypto';
import {LOBBY_PHRASES,type LobbyPhraseId,type LobbySnapshot} from '../shared/limited-lobby.ts';

type Entry={id:string;phraseId:LobbyPhraseId;visitorId:string;at:number};
export const LOBBY_TTL=5*60_000;
const MAX_MESSAGES=40;
export class LimitedLobby {
  private entries:Entry[]=[];
  prune(now=Date.now()){this.entries=this.entries.filter(e=>e.at+LOBBY_TTL>now);}
  clear(){this.entries=[];}
  dropVisitor(id:string){this.entries=this.entries.filter(e=>e.visitorId!==id);}
  append(visitorId:string,phraseId:unknown,now=Date.now()){
    this.prune(now);
    // Never display arbitrary input, even if the UI or network request is modified.
    const phrase=LOBBY_PHRASES.find(p=>p.id===phraseId);
    if(!phrase)return false;
    if(this.entries.some(e=>e.visitorId===visitorId&&e.at+8000>now))return false;
    this.entries.push({id:randomUUID(),phraseId:phrase.id,visitorId,at:now});
    this.entries=this.entries.slice(-MAX_MESSAGES);
    return true;
  }
  snapshot(visitorId?:string,now=Date.now()):LobbySnapshot{
    this.prune(now);
    return {messages:this.entries.map(e=>({id:e.id,phraseId:e.phraseId,mine:e.visitorId===visitorId}))};
  }
}
