export const GAME_KINDS = ['tic_tac_toe','rock_paper_scissors','ludo'] as const;
export type GameKind = typeof GAME_KINDS[number];
export type GameMode = 'classic'|'quick';
export type Seat = 0|1;
export type Pick = 'rock'|'paper'|'scissors';
export type DiceValue = 1|2|3|4|5|6;
// Display history is independent of the pending move's dice.
export type LudoRoll = {value:DiceValue;seat:Seat;sequence:number};
export type GameContext = {roomId:string;friendshipId?:never}|{friendshipId:string;roomId?:never};
export const GAME_NAMES:Record<GameKind,string> = {tic_tac_toe:'Tic Tac Toe',rock_paper_scissors:'Rock Paper Scissors',ludo:'Ludo'};
export type Board = {kind:'tic_tac_toe';cells:(Seat|null)[];turn:Seat}
 | {kind:'rock_paper_scissors';scores:[number,number];round:number;myPick:Pick|null;peerReady:boolean;lastRound:{picks:[Pick,Pick];winner:Seat|null}|null}
 | {kind:'ludo';positions:[number[],number[]];turn:Seat;dice:DiceValue|null;lastRoll:LudoRoll|null;legalMoves:number[];mode:GameMode};
export interface GameView {
 id:string;kind:GameKind;mode:GameMode;status:'invited'|'playing'|'finished'|'closed';you:Seat;inviter:Seat;
 revision:number;winner:Seat|null;reason:string;board:Board;peerOnline:boolean;
}
export interface GameResponse {game:GameView|null;enabled:GameKind[];peerOnline:boolean}
export type GameAction = {action:'invite';kind:GameKind;mode?:GameMode}|{action:'accept'|'decline'|'exit'|'rematch'|'roll';id:string;revision:number}|{action:'move';id:string;revision:number;index:number}|{action:'pick';id:string;revision:number;pick:Pick};
export const LUDO_TRACK:ReadonlyArray<readonly[number,number]> = [
 [6,1],[6,2],[6,3],[6,4],[6,5],[5,6],[4,6],[3,6],[2,6],[1,6],[0,6],[0,7],[0,8],[1,8],[2,8],[3,8],[4,8],[5,8],[6,9],[6,10],[6,11],[6,12],[6,13],[6,14],[7,14],[8,14],
 [8,13],[8,12],[8,11],[8,10],[8,9],[9,8],[10,8],[11,8],[12,8],[13,8],[14,8],[14,7],[14,6],[13,6],[12,6],[11,6],[10,6],[9,6],[8,5],[8,4],[8,3],[8,2],[8,1],[8,0],[7,0],[6,0],
];
export const LUDO_FINISH=56;
export const LUDO_SAFE=new Set([0,8,13,21,26,34,39,47]);
export function ludoPoint(seat:Seat,progress:number):readonly[number,number] {
 if(progress<0)throw Error('Token in base');
 if(progress<=50)return LUDO_TRACK[(seat*26+progress)%52];
 return [7,seat===0?progress-50:64-progress];
}
