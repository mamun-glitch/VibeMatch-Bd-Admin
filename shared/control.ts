export const MANUAL_BADGES=['Community Star','Friendly','Helpful','Vibe Ambassador','Early Member'] as const;
export type ManualBadge=typeof MANUAL_BADGES[number];
export type PublicBadge={name:string;expiresAt:number|null;source:'earned'|'admin'};
export type BadgeHistory={visitorId:string;name:ManualBadge;action:'assign'|'remove';at:number;by:string;expiresAt:number|null};
export type Announcement={id:string;text:string;emergency:boolean;startsAt:number;endsAt:number};
export type AdminAudit={at:number;actor:string;method:string;path:string;status:number};
export type SystemHealth={cpuPercent:number|null;memoryPercent:number;memoryUsedGB:number;memoryTotalGB:number;diskPercent:number|null;uptimeSeconds:number;rssMB:number};
export type AdminRole='owner'|'admin';
export type ManagedAdminGrant={email:string;grantedAt:number;grantedBy:string};
export type AdminAccessEvent={email:string;action:'grant'|'revoke';at:number;by:string};
export type AdminAccessAccount={email:string;role:AdminRole;source:'configured'|'managed';grantedAt?:number;grantedBy?:string};
export type AdminAccessState={passwordConfigured:boolean;accounts:AdminAccessAccount[];history:AdminAccessEvent[]};
export type ControlData={health:SystemHealth;restartAvailable?:boolean;adminRole?:AdminRole;announcements:Announcement[];audit:AdminAudit[];badgeHistory:BadgeHistory[];badges:Record<string,PublicBadge[]>};
export function platformClosed(config:{maintenanceMode:boolean;publicShutdown?:boolean;maintenanceWindow?:{startsAt:number;endsAt:number}|null},now=Date.now()){
  return config.maintenanceMode||!!config.publicShutdown||!!(config.maintenanceWindow&&config.maintenanceWindow.startsAt<=now&&now<config.maintenanceWindow.endsAt);
}
export function reportPriority(report:{reason:string;details:string;status:string;source?:string}){
  if(!['open','reviewing'].includes(report.status))return 0;
  const text=(report.reason+' '+report.details).toLowerCase();
  return /threat|blackmail|minor|underage|sexual|stalk|extortion|হুমকি|অশ্লীল/.test(text)?3:/harass|abuse|scam|contact|bully|হয়রানি/.test(text)?2:1;
}
