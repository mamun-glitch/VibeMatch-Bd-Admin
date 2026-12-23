// Test the real React dice and branding components without needing a live browser.
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const temp=mkdtempSync(join(root,'.vibeplay-ui-'));
try{
 const out=join(temp,'vibeplay.mjs');
 await build({absWorkingDir:root,entryPoints:['src/components/VibePlayPanel.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},jsx:'automatic',outfile:out});
 const {LudoDiceDisplay,VibePlayBrand,LudoBoard}=await import(pathToFileURL(out).href);
 const render=(Component,props)=>renderToStaticMarkup(createElement(Component,props));
 const empty=render(LudoDiceDisplay,{you:0,lastRoll:null});
 assert.match(empty,/No roll yet/);assert.doesNotMatch(empty,/vp-die-pip/);
 for(let value=1;value<=6;value++){
  for(const you of [0,1]){
   const lastRoll={value,seat:0,sequence:value};
   const markup=render(LudoDiceDisplay,{you,lastRoll});
   assert.equal((markup.match(/class="vp-die-slot vp-die-pip"/g)||[]).length,value);
   assert.match(markup,new RegExp('Dice showing '+value));assert.match(markup,new RegExp('Rolled '+value));
   assert.match(markup,you===0?/You rolled/:/Partner rolled/);
  }
 }
 assert.match(render(LudoDiceDisplay,{you:0,lastRoll:{value:4,seat:1,sequence:2},rolling:true}),/vp-die-pending/);
 const brand=render(VibePlayBrand,{status:'Partner online'});
 assert.match(brand,/alt="VibeMatch BD"/);assert.match(brand,/\/assets\/brand\/vibematch-home-logo.webp/);
 const logo=readFileSync(join(root,'public/assets/brand/vibematch-home-logo.webp'));
 assert.equal(logo.toString('ascii',0,4),'RIFF');assert.equal(logo.toString('ascii',8,12),'WEBP');
 // Branding is shared by the single panel hosting all three game branches.
 const panel=readFileSync(join(root,'src/components/VibePlayPanel.tsx'),'utf8');
 const sharedHeader=panel.indexOf('<VibePlayBrand status=');
 assert.ok(sharedHeader>=0);
 for(const kind of ['tic_tac_toe','rock_paper_scissors','ludo'])assert.ok(panel.indexOf("b?.kind==='"+kind+"'",sharedHeader)>sharedHeader);
 // Render both final-home cells occupied to protect the board's finished tokens.
 const board=render(LudoBoard,{you:0,board:{kind:'ludo',mode:'quick',positions:[[56,-1],[56,-1]],turn:0,dice:null,lastRoll:null,legalMoves:[]}});
 assert.equal((board.match(/class="vp-ludo-cell /g)||[]).length,225);
 assert.equal((board.match(/class="vp-token vp-token-/g)||[]).length,4);
 assert.equal((board.match(/vp-ludo-home-finish/g)||[]).length,2);
 assert.match(board,/grid-row:8;grid-column:7/);assert.match(board,/grid-row:8;grid-column:9/);
 assert.match(board,/class="vp-ludo-center-logo"/);
 assert.match(board,/\/assets\/brand\/vibex52-ludo-logo.webp/);
 const centerLogo=readFileSync(join(root,'public/assets/brand/vibex52-ludo-logo.webp'));
 assert.equal(centerLogo.toString('ascii',0,4),'RIFF');assert.equal(centerLogo.toString('ascii',8,12),'WEBP');
 const css=readFileSync(join(root,'src/components/VibePlayPanel.css'),'utf8');assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/@keyframes vp-dice-land/);assert.match(css,/\.vp-ludo-center-logo\{grid-row:7 \/ 10;grid-column:7 \/ 10;[^}]*z-index:1;[^}]*pointer-events:none/);assert.match(css,/\.vp-token\{position:relative;z-index:3\}/);
 console.log('PASS: all six real dice faces/pip counts, no-roll state, player labels, pending animation, shared official logo asset, all three game branches, exact Ludo center logo, 225 correctly placed cells, home token visibility layers, reduced-motion CSS.');
}finally{rmSync(temp,{recursive:true,force:true});}
