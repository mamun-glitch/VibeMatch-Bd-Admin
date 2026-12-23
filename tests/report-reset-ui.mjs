import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const temp=mkdtempSync(join(root,'.report-reset-ui-'));
try{
 const out=join(temp,'reports.mjs');
 await build({absWorkingDir:root,entryPoints:['src/components/ReportsWorkspace.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},jsx:'automatic',outfile:out});
 const {ReportsWorkspace}=await import(pathToFileURL(out).href);
 const markup=renderToStaticMarkup(createElement(ReportsWorkspace,{user:{getIdToken:async()=> 'test'},refreshKey:'test',onChanged:()=>{},onMessage:()=>{}}));
 assert.match(markup,/<button[^>]*>Reset All Reports<\/button>/);
 assert.match(markup,/Archived cases/);assert.match(markup,/Archive selected/);
 assert.match(markup,/permanently deletes every case/);
 const src=readFileSync(join(root,'src/components/ReportsWorkspace.tsx'),'utf8');
 assert.match(src,/window\.confirm\('Permanently delete ALL reports/);
 assert.match(src,/api\.resetReports\(await user\.getIdToken\(\)\)/);
 assert.match(src,/setTotal\(0\)/);
 console.log('PASS: Reports workspace reset button, destructive confirmation, authenticated request and archive controls retained.');
}finally{rmSync(temp,{recursive:true,force:true});}
