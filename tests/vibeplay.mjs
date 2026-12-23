import assert from 'node:assert/strict';
import {VibePlay,GameError} from '../server/vibeplay.ts';
import {GAME_KINDS,LUDO_TRACK,LUDO_FINISH,ludoPoint} from '../shared/vibeplay.ts';
import {DisplayMonitor} from '../server/display-monitor.ts';
const members=['a','b'],key='friend:test',enabled=[...GAME_KINDS];
let now=1_000_000;
const g=new VibePlay(()=>5,()=>now);
const state=(id='a')=>g.state(key,members,id,true,enabled);
const command=(id,action,extra={})=>g.action(key,members,id,true,enabled,{action,id:state(id)?.id,revision:state(id)?.revision,...extra});
const invite=(kind,mode='classic')=>g.action(key,members,'a',true,enabled,{action:'invite',kind,mode});
const start=(kind,mode)=>{invite(kind,mode);assert.throws(()=>command('a','accept'),GameError);command('b','accept');};
start('tic_tac_toe');
assert.throws(()=>command('b','move',{index:0}),GameError);
command('a','move',{index:0});command('b','move',{index:3});command('a','move',{index:1});command('b','move',{index:4});command('a','move',{index:2});
assert.equal(state().winner,0);assert.equal(state().status,'finished');
command('b','rematch');assert.equal(state().status,'invited');assert.equal(state().inviter,1);command('a','decline');
start('rock_paper_scissors');let first=command('a','pick',{pick:'rock'});assert.equal(first.board.myPick,'rock');assert.equal(state('b').board.myPick,null);assert.equal(state('b').board.peerReady,true);assert.equal('picks' in state('b').board,false);
assert.throws(()=>command('a','pick',{pick:'paper'}),GameError);
command('b','pick',{pick:'scissors'});assert.deepEqual(state().board.scores,[1,0]);command('a','pick',{pick:'paper'});command('b','pick',{pick:'paper'});assert.deepEqual(state().board.scores,[1,0]);command('a','pick',{pick:'scissors'});command('b','pick',{pick:'paper'});assert.equal(state().winner,0);
start('ludo','quick');assert.deepEqual(state().board.positions,[[-1,-1],[-1,-1]]);assert.equal(state().board.lastRoll,null);
assert.throws(()=>command('a','move',{index:0}),GameError);command('a','roll');assert.equal(state().board.dice,6);assert.deepEqual(state().board.lastRoll,{value:6,seat:0,sequence:1});assert.deepEqual(state('b').board.lastRoll,state().board.lastRoll);assert.deepEqual(state().board.legalMoves,[0,1]);assert.throws(()=>command('a','roll'),GameError);
command('a','move',{index:0});assert.equal(state().board.positions[0][0],0);assert.equal(state().board.turn,0);assert.equal(state().board.dice,null);assert.deepEqual(state().board.lastRoll,{value:6,seat:0,sequence:1});
command('a','roll');assert.deepEqual(state().board.lastRoll,{value:6,seat:0,sequence:2});command('a','move',{index:0});
for(let i=0;i<8;i++){command('a','roll');command('a','move',{index:0});}
assert.equal(state().board.positions[0][0],54);
assert.equal(LUDO_FINISH,56);assert.equal(LUDO_TRACK.length,52);assert.equal(new Set(LUDO_TRACK.map(x=>x.join(','))).size,52);
assert.deepEqual(ludoPoint(0,56),[7,6]);assert.deepEqual(ludoPoint(1,56),[7,8]);
command('a','exit');start('ludo','classic');assert.equal(state().board.positions[0].length,4);assert.equal(state().board.lastRoll,null);
assert.equal(g.state(key,members,'a',true,['tic_tac_toe']).status,'closed');
g.endKey(key);invite('tic_tac_toe');now+=61000;assert.equal(state(),null);
// Complete a classic-rule Quick Ludo game, including an exact-roll finish.
let dice=6;const l=new VibePlay(()=>dice-1,()=>now);
const ls=id=>l.state('friend:ludo',members,id,true,enabled);
const lc=(id,action,extra={})=>l.action('friend:ludo',members,id,true,enabled,{action,id:ls(id)?.id,revision:ls(id)?.revision,...extra});
const roll=(id,value)=>{dice=value;return lc(id,'roll');};
l.action('friend:ludo',members,'a',true,enabled,{action:'invite',kind:'ludo',mode:'quick'});lc('b','accept');
for(let token=0;token<2;token++){
 roll('a',6);lc('a','move',{index:token});
 for(let i=0;i<9;i++){roll('a',6);lc('a','move',{index:token});}
 assert.equal(ls('a').board.positions[0][token],54);
 roll('a',2);lc('a','move',{index:token});
 if(token===0){const pass=roll('b',1);assert.equal(ls('a').board.turn,0);assert.equal(pass.board.dice,null);assert.equal(pass.board.lastRoll.value,1);assert.equal(pass.board.lastRoll.seat,1);assert.deepEqual(ls('a').board.lastRoll,pass.board.lastRoll);}
}
assert.equal(ls('a').winner,0);assert.equal(ls('a').status,'finished');assert.equal(ls('a').board.lastRoll.value,2);assert.equal(ls('a').board.dice,null);
// Non-safe-square capture and bonus turn.
l.action('friend:ludo',members,'a',true,enabled,{action:'invite',kind:'ludo',mode:'quick'});lc('b','accept');
roll('a',6);lc('a','move',{index:0});for(let i=0;i<5;i++){roll('a',6);lc('a','move',{index:0});}
roll('a',1);lc('a','move',{index:0});assert.equal(ls('a').board.positions[0][0],31);
roll('b',6);lc('b','move',{index:0});roll('b',5);lc('b','move',{index:0});
assert.equal(ls('a').board.positions[0][0],-1);assert.equal(ls('b').board.turn,1);
// Rolls 1–5 with all tokens in base pass the turn but leave the actual
// face available to BOTH players. Repeated values have separate sequences.
let face=1;const f=new VibePlay(()=>face-1,()=>now);
const fk='friend:faces';const fstate=id=>f.state(fk,members,id,true,enabled);
const fact=(id,action,extra={})=>f.action(fk,members,id,true,enabled,{action,id:fstate(id)?.id,revision:fstate(id)?.revision,...extra});
f.action(fk,members,'a',true,enabled,{action:'invite',kind:'ludo',mode:'classic'});fact('b','accept');
for(let i=1;i<=6;i++){
 face=i;const before=fstate('a'),roller=members[before.board.turn];
 const result=fact(roller,'roll');assert.deepEqual(result.board.lastRoll,{value:i,seat:before.board.turn,sequence:i});
 assert.deepEqual(fstate('a').board.lastRoll,fstate('b').board.lastRoll);
 if(i<6){assert.equal(result.board.dice,null);assert.equal(result.board.legalMoves.length,0);}
 else {assert.equal(result.board.dice,6);fact(roller,'move',{index:0});assert.equal(fstate('a').board.lastRoll.value,6);}
}
const d=new DisplayMonitor(()=>now),item={source:'notice',id:'notice_1',kind:'warning',title:'Warning',text:'Test',createdAt:now};
assert.equal(d.snapshot('a',[item])[0].sentAt,undefined);
d.served('a',[item]);assert.equal(d.acknowledge('b',{source:'notice',id:item.id,stage:'displayed'}),false);
assert.equal(d.acknowledge('a',{source:'notice',id:item.id,stage:'delivered'}),true);now++;assert.equal(d.acknowledge('a',{source:'notice',id:item.id,stage:'displayed'}),true);d.dismiss('a',item);assert.ok(d.snapshot('a',[])[0].dismissedAt);assert.equal(d.snapshot('b',[]).length,0);
assert.equal(d.acknowledge('a',{source:'notice',id:item.id,stage:'displayed'}),false);d.removeVisitor('a');assert.equal(d.snapshot('a',[]).length,0);
console.log('PASS: three game rules, invitations, turn/replay checks, hidden RPS picks, Ludo dice and legal movement, modes, expiry, disable, and isolated display receipts.');
