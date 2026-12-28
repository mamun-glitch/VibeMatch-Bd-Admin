export type ProPersona='male'|'female'|'neutral';
export type ProMessage={id:string;role:'user'|'assistant';content:string};
export type ProSnapshot={sessionId:string;persona:ProPersona;messages:ProMessage[];busy:boolean;modelState:'ready'|'offline'|'unknown'|'busy';error:string|null};
export type ProHealth={modelState:'ready'|'offline'|'unknown'|'busy';model:string;activeSessions:number;generationBusy:boolean};
