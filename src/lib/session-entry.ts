import type {VisitorPublicProfile} from '../../shared/types';

export type EntryProfile=Pick<VisitorPublicProfile,'verified'|'verificationStatus'|'banned'>;
export function restoredSessionView(profile:EntryProfile):'landing'|'verify'|'chat'{
  if(profile.banned)return 'landing';
  if(profile.verified&&profile.verificationStatus==='approved')return 'chat';
  if(profile.verificationStatus==='pending'||profile.verificationStatus==='reupload_required')return 'verify';
  return 'landing';
}
