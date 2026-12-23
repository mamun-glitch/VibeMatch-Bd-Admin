import {recordDelivered} from '../lib/display-receipts';
import {usePublicFeed} from '../lib/use-public-feed';
import {api} from '../lib/api';
export function PlatformNotices({landing=false}:{landing?:boolean}){
  const {feed:data,now,fresh}=usePublicFeed(api.platformNotices,r=>recordDelivered("announcement",r.announcements));
  if(!data)return null;
  return <div className={landing?'relative z-40':''}>
    {(data.closed||data.entryPaused)&&<p role="status" className="bg-[#442729] p-2 text-center text-sm text-amber-100">{data.closed?'VibeMatch BD is temporarily unavailable for maintenance.':'New entry is temporarily paused.'}</p>}
    {!landing&&data.supplementalPolicy&&<details className="border-b border-[var(--color-line)] px-4 py-2 text-xs"><summary className="cursor-pointer font-medium">Current community policy</summary><p className="mt-2 whitespace-pre-wrap break-words">{data.supplementalPolicy}</p></details>}
    {(fresh?data.announcements:[]).filter(a=>a.endsAt>now).map(a=><p key={a.id} data-display-source="announcement" data-display-id={a.id} role="status" className={'break-words px-4 py-2 text-center text-sm '+(a.emergency?'bg-[#65312e] text-white':'bg-[#153747] text-cyan-100')}><strong>{a.emergency?'Emergency update: ':'Community announcement: '}</strong>{a.text}</p>)}
  </div>;
}
