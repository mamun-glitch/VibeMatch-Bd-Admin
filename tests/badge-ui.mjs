import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const root=dirname(dirname(fileURLToPath(import.meta.url))),temp=mkdtempSync(join(root,'.badge-ui-'));
try{
 await build({absWorkingDir:root,entryPoints:['src/components/BadgeManagement.tsx','src/components/BadgeList.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},jsx:'automatic',outdir:temp,outExtension:{'.js':'.mjs'}});
 const {BadgeManagement}=await import(pathToFileURL(join(temp,'BadgeManagement.mjs')).href);
 const {BadgeList}=await import(pathToFileURL(join(temp,'BadgeList.mjs')).href);
 const now=Date.now();
 const control=renderToStaticMarkup(createElement(BadgeManagement,{data:{generatedAt:new Date(now).toISOString(),visitors:[{visitorId:'visitor-demo',displayHandle:'Demo Visitor',verified:true}],control:{badgeHistory:[],badges:{}}},user:{},refresh:()=>{}}));
 for(const text of ['Award badge','Duration (days)','Permanent badge (no expiry)','Select visitor','Demo Visitor','Helpful','Community Star','Badge history'])assert.ok(control.includes(text),text);
 assert.match(control,/min="1" max="365" step="1"/);assert.match(control,/value="7"/);
 const badges=renderToStaticMarkup(createElement(BadgeList,{badges:[{name:'Helpful',source:'admin',expiresAt:null},{name:'Early Member',source:'admin',expiresAt:now-5000},{name:'Community Star',source:'admin',expiresAt:now+86400000}]}));
 assert.match(badges,/Helpful/);assert.match(badges,/Community Star/);assert.doesNotMatch(badges,/Early Member/);
 const notice=readFileSync(join(root,'src/components/VisitorNotices.tsx'),'utf8');
 assert.match(notice,/badgeReward.name/);assert.match(notice,/VIBEMATCH REWARDS/);assert.match(notice,/Valid until/);assert.match(notice,/Permanent badge/);
 console.log('PASS: badge workspace duration & permanent controls, visitor selection, active badge expiry filtering and reward notification content.');
}finally{rmSync(temp,{recursive:true,force:true});}
