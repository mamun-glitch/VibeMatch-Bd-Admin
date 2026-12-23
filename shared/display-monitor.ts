// App-only receipt metadata. Never records screenshots, private chat, typed
// content or camera/microphone/device data. A receipt is not proof of reading.
export const DISPLAY_SOURCES=['notice','announcement','advertisement','support'] as const;
export type DisplaySource=typeof DISPLAY_SOURCES[number];
export type DisplayStage='delivered'|'displayed';
export interface DisplayItem {
 source:DisplaySource;id:string;kind:string;title:string;text:string;placement?:'top'|'popup';createdAt:number;delta?:number;score?:number;
}
export interface DisplayRecord extends DisplayItem {
 sentAt?:number;deliveredAt?:number;displayedAt?:number;dismissedAt?:number;lastDisplayedAt?:number;
}
export interface DisplayAck {source:DisplaySource;id:string;stage:DisplayStage}
export interface DisplaySnapshot {
 visitorId:string;handle:string;online:boolean;view:string;device:string;lastActiveAt:string|null;
 items:DisplayRecord[];retentionHours:number;
}
