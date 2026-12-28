// Run from the feature branch: node --import tsx scripts/benchmark-vibemate-pro.mjs
// Uses the same model, prompt, language guard and bounded inference settings as Pro.
import {PRO_MODEL} from '../server/vibemate-pro.ts';
import {chooseProLanguage,instantProReply,proSystemPrompt,proInferenceLanguage,cleanProGeneratedReply,usableProReply} from '../server/pro-conversation.ts';
const origin='http://127.0.0.1:11434';
if(process.argv.includes('--help')){console.log('Benchmark VibeMate Pro with local '+PRO_MODEL+' on localhost. No external AI service.');process.exit(0);}
try{
 const r=await fetch(origin+'/api/tags',{redirect:'error',signal:AbortSignal.timeout(1500)});
 if(!r.ok||!(await r.json()).models?.some(m=>m.name===PRO_MODEL||m.model===PRO_MODEL))throw Error('Model not installed: ollama pull '+PRO_MODEL);
 console.log('Model:',PRO_MODEL);
}catch(error){console.error('Local Ollama unavailable:',error.message);process.exit(1);}
for(const input of ['Hi','Kemon aso?','Ki koro?','Amr valo lagtese na','কেমন আছো?','How are you?']){
 const lang=chooseProLanguage(input);
 const answer=instantProReply(input,lang,'female');
 console.log(JSON.stringify({input,language:lang,instant:true,answer}));
 if(!answer)process.exitCode=1;
}
for(const input of ['Ajke brishti hocche, baire jete iccha kortese na. Ki kori?','Amar exam er result asche, ami onek khushi.','আজ বন্ধুদের সাথে ক্রিকেট খেলেছি, শেষ ওভারে হেরে গেলাম।','I finally finished a difficult project. What would you do to celebrate?']){
 const lang=chooseProLanguage(input);const start=performance.now();
 try{
  const r=await fetch(origin+'/api/chat',{method:'POST',redirect:'error',headers:{'content-type':'application/json'},signal:AbortSignal.timeout(25000),body:JSON.stringify({model:PRO_MODEL,stream:false,keep_alive:'30s',options:{num_ctx:1024,num_predict:64,num_thread:1,temperature:0.35},messages:[{role:'system',content:proSystemPrompt(lang,'female')},{role:'user',content:input}]})});
  if(!r.ok)throw Error('HTTP '+r.status);
  const d=await r.json(),answer=d.message?.content??'';
  const cleaned=typeof answer==='string'?cleanProGeneratedReply(answer,proInferenceLanguage(lang)):'';
  const usable=usableProReply(cleaned,proInferenceLanguage(lang));
  console.log(JSON.stringify({input,language:lang,outputLanguage:proInferenceLanguage(lang),seconds:((performance.now()-start)/1000).toFixed(2),answer,cleaned,formatGuard:usable?'pass':'reject'}));
  if(!usable)process.exitCode=1;
 }catch(e){console.error(JSON.stringify({input,language:lang,outputLanguage:proInferenceLanguage(lang),seconds:((performance.now()-start)/1000).toFixed(2),error:e.message}));process.exitCode=1;}
}
console.log('A format pass is not proof of natural language quality. Review every reply and check VPS RAM/CPU before enabling Pro.');
