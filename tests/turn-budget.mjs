// Run with node --import tsx tests/turn-budget.mjs
import assert from 'node:assert/strict';
process.env.CLOUDFLARE_ACCOUNT_ID='a'.repeat(32);
process.env.CLOUDFLARE_ANALYTICS_API_TOKEN='test-only';
const {turnBudgetStatus,refreshTurnBudget}=await import('../server/turn-budget.ts');
const config={turnWarningGB:700,turnCutoffGB:800,turnBudgetPaused:false};
assert.equal(turnBudgetStatus(config).allowed,false);
let mockBytes=750_000_000_000;
let broken=false;let denied=false;let split=false;let partQueries=0;
const originalNow=Date.now,base=Date.now();let clock=base;
Date.now=()=>clock;
globalThis.fetch=async(_url,init)=>{
 if(denied)return new Response(null,{status:403});
 if(broken)return Response.json({errors:[{message:'mock failure'}]});
 if(split){
   const dates=JSON.parse(init.body).query.match(/\d{4}-\d{2}-\d{2}/g);
   if(Date.parse(dates[1])-Date.parse(dates[0])>7*86400000)return Response.json({errors:[{message:'maximum date range exceeded'}]});
   partQueries++;return Response.json({data:{viewer:{accounts:[{callsTurnUsageAdaptiveGroups:[{sum:{egressBytes:1_000_000_000}}]}]}}});
 }
 return Response.json({data:{viewer:{accounts:[{callsTurnUsageAdaptiveGroups:[{sum:{egressBytes:mockBytes}}]}]}}});
};
try{
 await refreshTurnBudget();assert.equal(turnBudgetStatus(config).state,'warning');
 assert.equal(turnBudgetStatus(config).usedGB,750);
 assert.equal(turnBudgetStatus({...config,turnCutoffGB:740}).state,'limit');
 assert.equal(turnBudgetStatus({...config,turnBudgetPaused:true}).state,'paused');
 assert.equal(turnBudgetStatus(config,0,clock+181_000).allowed,false);
 clock+=16_000;broken=true;await refreshTurnBudget();assert.equal(turnBudgetStatus(config).state,'unavailable');assert.equal(turnBudgetStatus(config).allowed,false);
 clock+=16_000;broken=false;mockBytes=20_000_000_000;await refreshTurnBudget();assert.equal(turnBudgetStatus(config).state,'ok');
 clock+=16_000;denied=true;await refreshTurnBudget();assert.equal(turnBudgetStatus(config).allowed,false);assert.match(turnBudgetStatus(config).reason,/Account Analytics Read/);
 clock+=16_000;denied=false;split=true;await refreshTurnBudget();assert.equal(partQueries,4);assert.equal(turnBudgetStatus(config).usedGB,4);assert.equal(turnBudgetStatus(config).allowed,true);
 console.log('PASS: provider access diagnostic and complete non-overlapping range fallback.');
 console.log('PASS: no sample fail-closed, warning, limit, pause, stale/failed analytics lock, valid recovery.');
}finally{Date.now=originalNow;}
