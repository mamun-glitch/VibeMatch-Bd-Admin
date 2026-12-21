const keyId = process.env.TURN_KEY_ID?.trim();
const secret = process.env.TURN_KEY_API_TOKEN?.trim();
export const turnConfigured = () => Boolean(keyId && secret);
export async function getTurnCredentials(visitorId: string, ttlSeconds=1800) {
  if (!turnConfigured()) throw new Error('TURN is not configured.');
  const response = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId!)}/credentials/generate-ice-servers`, {
    method: 'POST', headers: {Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json'},
    body: JSON.stringify({ttl: ttlSeconds}), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('TURN provider unavailable.');
  const data = await response.json() as {iceServers?: Array<{urls:string|string[],username?:string,credential?:string}>};
  if (!Array.isArray(data.iceServers)) throw new Error('Invalid TURN credentials.');
  const iceServers = data.iceServers.filter(server => (Array.isArray(server.urls)?server.urls:[server.urls]).some(url=>typeof url==='string' && /^turns?:/.test(url)));
  if (!iceServers.length) throw new Error('Missing relay server.');
  return {iceServers, iceTransportPolicy:'relay' as const, expiresIn:ttlSeconds};
}

export async function revokeTurnCredentials(usernames: string[]):Promise<boolean> {
  if(!turnConfigured())return false;
  try{
    const results=await Promise.all([...new Set(usernames)].map(async username=>{
      const resp=await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId!)}/credentials/${encodeURIComponent(username)}/revoke`,{
        method:'POST',headers:{Authorization:'Bearer '+secret},signal:AbortSignal.timeout(8000),
      });
      return resp.ok || resp.status===404;
    }));
    return results.every(Boolean);
  }catch{return false;}
}
