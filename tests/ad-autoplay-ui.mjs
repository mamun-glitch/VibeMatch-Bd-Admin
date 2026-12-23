import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
const root=dirname(dirname(fileURLToPath(import.meta.url))),temp=mkdtempSync(join(root,'.ad-ui-'));
try{
 await build({absWorkingDir:root,entryPoints:['src/components/VideoAdvertisement.tsx'],bundle:true,platform:'node',format:'esm',packages:'external',loader:{'.css':'empty'},jsx:'automatic',outdir:temp,outExtension:{'.js':'.mjs'}});
 const {VideoAdvertisement,NativeAdVideo}=await import(pathToFileURL(join(temp,'VideoAdvertisement.mjs')).href);
 const ad={id:'test',title:'Launch sponsor',message:'Promo',endsAt:Date.now()+60000};
 function render(media){return renderToStaticMarkup(createElement(VideoAdvertisement,{ad:{...ad,media},onStarted:()=>{},onDone:()=>{}}));}
 for(const media of [{kind:'video',assetId:'video.mp4'},{kind:'youtube',videoId:'AaBbCcDdEeF'}]){
  const initial=render(media);
  assert.match(initial,/Ad will start in <strong>5<\/strong> seconds/);
  assert.doesNotMatch(initial,/<video|<iframe/);
  assert.doesNotMatch(initial,/Skip video advertisement|vm-ad-skip|> Skip</);
  assert.match(initial,/data-display-source="advertisement"/);
 }
 assert.equal(render({kind:'image',assetId:'image.png'}),'');
 assert.equal(render(undefined),'');
 const mp4=renderToStaticMarkup(createElement(NativeAdVideo,{url:'/api/advertisements/media/test.mp4',title:'Test sponsor',visible:true,onPlaying:()=>{},onDone:()=>{}}));
 assert.match(mp4,/<video/);assert.match(mp4,/Play ad with sound/);
 assert.doesNotMatch(mp4,/<video[^>]*\b(?:controls|muted)=|Skip video advertisement|>Mute</);
 const source=readFileSync(join(root,'src/components/VideoAdvertisement.tsx'),'utf8');
 assert.doesNotMatch(source,/v\.muted\s*=\s*true|\.mute\(\)|vm-ad-skip/);
 assert.match(source,/onPause=/);assert.match(source,/onEnded=\{onDone\}/);
 assert.match(source,/Moving to the next advertisement/);
 console.log('PASS: MP4/YouTube show countdown before creating a player, no skip button, visibility receipt tags; image/text excluded; MP4 sound playback control without mute/seek, no silent autoplay fallback.');
}finally{rmSync(temp,{recursive:true,force:true});}
