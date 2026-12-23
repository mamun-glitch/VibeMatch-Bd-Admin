// Restart only on the dedicated, admin-triggered exit status. Other failures
// are surfaced instead of spinning endlessly (e.g. port already occupied).
import {spawn} from 'node:child_process';
const mode=process.argv[2];
if(!['dev','start'].includes(mode)) throw Error('Expected dev or start');
const args=mode==='dev'?['--import','tsx','server.ts']:['server.js'];
let child,stopping=false;
function start(){
  if(stopping)return;
  child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,VIBEMATCH_RESTART_SUPERVISED:'1'}});
  child.once('error',error=>{console.error(error);process.exitCode=1;});
  child.once('exit',(code,signal)=>{
    if(!stopping&&code===75){console.log('Restarting VibeMatch BD…');setTimeout(start,300);return;}
    process.exitCode=stopping?0:(code??(signal?1:0));
  });
}
function stop(){stopping=true;child?.kill();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
start();
