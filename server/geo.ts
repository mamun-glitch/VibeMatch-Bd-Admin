import type { Request } from 'express';
import net from 'node:net';
import type { CountryInfo } from '../shared/types.ts';
import { TIMEZONE_COUNTRIES, COUNTRY_CODES } from './timezone-country.ts';

export const UNKNOWN_COUNTRY:CountryInfo={code:'ZZ',name:'Country unavailable',flag:'🌐',source:'unknown'};
const names=new Intl.DisplayNames(['en'],{type:'region'});
function normalizeCode(code:string):string{
  const upper=code.trim().toUpperCase();
  return upper==='UK'?'GB':upper;
}
export function codeToFlag(code:string):string{
  const upper=normalizeCode(code);
  return COUNTRY_CODES.has(upper)?String.fromCodePoint(...[...upper].map(c=>127397+c.charCodeAt(0))):'🌐';
}
export function buildCountry(code:string,_name?:string,source:CountryInfo['source']='edge-header'):CountryInfo{
  const upper=normalizeCode(code);
  if(!COUNTRY_CODES.has(upper)||source==='unknown')return {...UNKNOWN_COUNTRY};
  return {code:upper,name:names.of(upper)||upper,flag:codeToFlag(upper),source};
}
function cleanIp(value:unknown):string{
  return typeof value==='string'?value.trim().replace(/^::ffff:/i,''):'';
}
function inBlockList(list:net.BlockList,ip:string):boolean{
  const family=net.isIP(ip);
  return !!family&&list.check(ip,family===6?'ipv6':'ipv4');
}
function subnetList(values:string[]):net.BlockList{
  const list=new net.BlockList();
  for(const value of values){const [addr,len]=value.split('/');list.addSubnet(addr,Number(len),net.isIP(addr)===6?'ipv6':'ipv4');}
  return list;
}
// Cloudflare published origin proxy IP ranges, snapshot 2026-12-20.
// https://www.cloudflare.com/ips-v4 and https://www.cloudflare.com/ips-v6
const cloudflare=subnetList([
  '173.245.48.0/20','103.21.244.0/22','103.22.200.0/22','103.31.4.0/22','141.101.64.0/18','108.162.192.0/18',
  '190.93.240.0/20','188.114.96.0/20','197.234.240.0/22','198.41.128.0/17','162.158.0.0/15','104.16.0.0/13',
  '104.24.0.0/14','172.64.0.0/13','131.0.72.0/22','2400:cb00::/32','2606:4700::/32','2803:f800::/32',
  '2405:b500::/32','2405:8100::/32','2a06:98c0::/29','2c0f:f248::/32'
]);
const nonPublic=subnetList(['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/4','240.0.0.0/4','::/128','::1/128','fc00::/7','fe80::/10','ff00::/8','2001:db8::/32']);
const isPublic=(ip:string)=>!!net.isIP(ip)&&!inBlockList(nonPublic,ip);
const proxyIp=(req:Request)=>cleanIp(req.ip||req.socket?.remoteAddress);
function header(req:Request,key:string):string{return typeof req.headers[key]==='string'?req.headers[key].trim():'';}
// req.ip is the connection passed by the single private Caddy reverse proxy in production.
// Never trust a caller-supplied country header from a non-Cloudflare source.
export function visitorNetworkIp(req:Request):string{
  const origin=proxyIp(req);
  if(inBlockList(cloudflare,origin)){
    const visitor=cleanIp(header(req,'cf-connecting-ip'));
    return isPublic(visitor)?visitor:origin;
  }
  return origin;
}

export function countryFromTimezone(timezone?:string):CountryInfo{
  if(!timezone)return {...UNKNOWN_COUNTRY};
  const tz=timezone.trim();
  const exact=TIMEZONE_COUNTRIES[tz];
  if(exact)return buildCountry(exact,undefined,'timezone-estimate');
  try {
    const normalized=new Intl.DateTimeFormat('en',{timeZone:tz}).resolvedOptions().timeZone;
    const code=TIMEZONE_COUNTRIES[normalized];
    if(code)return buildCountry(code,undefined,'timezone-estimate');
  }catch{}
  return {...UNKNOWN_COUNTRY};
}
const cache=new Map<string,{country:CountryInfo;expiresAt:number}>();
const pending=new Map<string,Promise<CountryInfo>>();
let dateKey='',dailyLookups=0;
async function lookupIp(ip:string):Promise<CountryInfo>{
  if(process.env.COUNTRY_IP_LOOKUP==='false'||!isPublic(ip))return {...UNKNOWN_COUNTRY};
  const hit=cache.get(ip);
  if(hit&&hit.expiresAt>Date.now())return hit.country;
  if(pending.has(ip))return pending.get(ip)!;
  const today=new Date().toISOString().slice(0,10);
  if(today!==dateKey){dateKey=today;dailyLookups=0;}
  // Keep the existing keyless fallback below its published free daily allowance; no paid API key.
  if(dailyLookups>=900||pending.size>=16)return {...UNKNOWN_COUNTRY};
  dailyLookups++;
  const task=(async()=>{
    let country={...UNKNOWN_COUNTRY};
    try{
      const result=await fetch('https://ipwho.is/'+encodeURIComponent(ip)+'?fields=success,country_code',{signal:AbortSignal.timeout(2500),headers:{Accept:'application/json'}});
      if(result.ok){
        const value=await result.json() as {success?:boolean;country_code?:string};
        if(value.success&&value.country_code)country=buildCountry(value.country_code,undefined,'geoip');
      }
    }catch{}
    if(cache.size>=5000)cache.delete(cache.keys().next().value!);
    cache.set(ip,{country,expiresAt:Date.now()+(country.source==='unknown'?5*60000:3600000)});
    return country;
  })();
  pending.set(ip,task);
  try{return await task;}finally{pending.delete(ip);}
}
export async function detectCountryFromRequest(req:Request,clientTimezone?:string):Promise<CountryInfo>{
  const origin=proxyIp(req);
  if(inBlockList(cloudflare,origin)){
    const country=buildCountry(header(req,'cf-ipcountry'),undefined,'edge-header');
    if(country.source!=='unknown')return country;
    // Do not report the location of the CDN relay itself, including Tor/unknown.
    const ip=visitorNetworkIp(req);
    if(ip!==origin){
      const result=await lookupIp(ip);
      if(result.source!=='unknown')return result;
    }
  }else {
    const country=await lookupIp(origin);
    if(country.source!=='unknown')return country;
  }
  return countryFromTimezone(clientTimezone);
}
