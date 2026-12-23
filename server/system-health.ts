import os from 'node:os';
import fs from 'node:fs';
import type {SystemHealth} from '../shared/control.ts';
const sample=()=>os.cpus().reduce((a,c)=>({idle:a.idle+c.times.idle,total:a.total+Object.values(c.times).reduce((n,v)=>n+v,0)}),{idle:0,total:0});
let previous=sample(),cpu:number|null=null;
const timer=setInterval(()=>{const next=sample(),delta=next.total-previous.total;if(delta>0)cpu=Math.max(0,Math.min(100,Math.round(100*(1-(next.idle-previous.idle)/delta))));previous=next;},2000);timer.unref();
export function systemHealth():SystemHealth{
  const total=os.totalmem(),used=total-os.freemem();let diskPercent:number|null=null;
  try{const disk=fs.statfsSync(process.env.DATA_DIR||process.cwd());if(disk.blocks>0)diskPercent=Math.round(100*(1-disk.bavail/disk.blocks));}catch{}
  return {cpuPercent:cpu,memoryPercent:Math.round(100*used/total),memoryUsedGB:used/1073741824,memoryTotalGB:total/1073741824,diskPercent,uptimeSeconds:Math.floor(process.uptime()),rssMB:Math.round(process.memoryUsage().rss/1048576)};
}
