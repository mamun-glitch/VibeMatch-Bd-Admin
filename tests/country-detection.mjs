import assert from 'node:assert/strict';
import { detectCountryFromRequest, detectVisitorNetworkPlace, countryFromTimezone, visitorNetworkIp, buildCountry } from '../server/geo.ts';
const request=(ip,headers={})=>({ip,headers,socket:{remoteAddress:ip}});
const nativeFetch=globalThis.fetch;
let calls=[];
globalThis.fetch=async(url)=>{
  calls.push(String(url));
  if(String(url).includes('8.8.8.8'))return Response.json({success:true,country_code:'US',city:'Mountain View',region:'California'});
  return Response.json({success:false},{status:429});
};
try{
  assert.equal(countryFromTimezone('Europe/London').name,'United Kingdom');
  assert.equal(countryFromTimezone('Asia/Dhaka').name,'Bangladesh');
  assert.equal(countryFromTimezone('Asia/Dacca').flag,'🇧🇩');
  assert.equal(countryFromTimezone('UTC').name,'Country unavailable');
  assert.equal(buildCountry('GB').flag,'🇬🇧');
  assert.equal(buildCountry('XX').source,'unknown');
  assert.equal(buildCountry('UN').name,'Country unavailable');
  for(const [country,flag,name] of [['GB','🇬🇧','United Kingdom'],['BD','🇧🇩','Bangladesh']]){
    const result=await detectCountryFromRequest(request('104.16.1.20',{'cf-ipcountry':country,'cf-connecting-ip':'8.8.8.8'}),'Asia/Tokyo');
    assert.equal(result.name,name);assert.equal(result.flag,flag);assert.equal(result.source,'edge-header');
  }
  assert.equal(calls.length,0);
  const edge=await detectVisitorNetworkPlace(request('104.16.1.20',{'cf-ipcountry':'BD','cf-ipcity':'Dhaka','cf-region':'Dhaka Division'}),'Asia/Dhaka');
  assert.deepEqual(edge.area,{name:'Dhaka',source:'edge-header'});assert.equal(Object.hasOwn(edge.country,'area'),false);
  assert.equal((await detectVisitorNetworkPlace(request('127.0.0.1',{'cf-ipcity':'Mugda','cf-ipcountry':'BD'}),'Asia/Dhaka')).area,undefined);
  assert.equal((await detectVisitorNetworkPlace(request('104.16.1.20',{'cf-ipcountry':'BD','cf-ipcity':'123 Main Street'}))).area,undefined);
  assert.equal(calls.length,0);
  assert.equal(visitorNetworkIp(request('104.16.1.20',{'cf-connecting-ip':'8.8.8.8'})),'8.8.8.8');
  const local=await detectCountryFromRequest(request('127.0.0.1',{'cf-ipcountry':'BD','x-forwarded-for':'8.8.8.8'}),'Europe/London');
  assert.equal(local.code,'GB');assert.equal(local.source,'timezone-estimate');
  assert.equal(calls.length,0);
  const publicIp=await detectCountryFromRequest(request('8.8.8.8',{'cf-ipcountry':'BD'}),'Asia/Dhaka');
  assert.equal(publicIp.code,'US');assert.equal(publicIp.source,'geoip');
  assert.equal((await detectCountryFromRequest(request('8.8.8.8'))).code,'US');assert.equal(calls.length,1);const place=await detectVisitorNetworkPlace(request('8.8.8.8'));assert.deepEqual(place.area,{name:'Mountain View',source:'geoip'});assert.equal(Object.hasOwn(place.country,'area'),false);
  assert.equal((await detectCountryFromRequest(request('9.9.9.9'),'Asia/Dhaka')).code,'BD');
  assert.equal((await detectCountryFromRequest(request('104.16.1.20',{'cf-ipcountry':'XX'}),'UTC')).source,'unknown');
  process.env.COUNTRY_IP_LOOKUP='false';
  const before=calls.length;
  assert.equal((await detectCountryFromRequest(request('4.4.4.4'),'Europe/London')).code,'GB');
  assert.equal(calls.length,before);
  console.log('PASS: Cloudflare country priority, spoofed country rejected, public IP lookup and cache, automatic UK/BD timezone fallback, unknown country and lookup opt-out.');
}finally{globalThis.fetch=nativeFetch;}
