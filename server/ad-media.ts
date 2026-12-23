import fs from 'node:fs';
import path from 'node:path';
import {randomBytes} from 'node:crypto';
import type {AdMedia} from '../shared/advertisement';
const mediaDir=()=>path.resolve(process.env.DATA_DIR||path.join(process.cwd(),'data'),'advertisement-media');
const extensions:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','video/mp4':'mp4'};
export const ASSET_ID=/^[a-f0-9]{32}\.(jpg|png|webp|mp4)$/;
export function assetPath(id:string){return ASSET_ID.test(id)?path.join(mediaDir(),id):null;}
export function assetType(id:string){return Object.keys(extensions).find(key=>id.endsWith('.'+extensions[key]));}
export function mediaExists(media:AdMedia|null|undefined){
 if(!media||media.kind==='youtube')return true;
 const filename=assetPath(media.assetId),kind=assetType(media.assetId);
 return !!filename&&!!kind&&kind.startsWith(media.kind+'/')&&fs.existsSync(filename);
}
export function validateAsset(bytes:Buffer,type:string){
 if(!Buffer.isBuffer(bytes)||!extensions[type]||bytes.length<16||bytes.length>(type==='video/mp4'?20:3)*1024*1024)return false;
 if(type==='image/jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 if(type==='image/png')return bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR';
 if(type==='image/webp')return bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'&&bytes.readUInt32LE(4)+8===bytes.length;
 return bytes.toString('ascii',4,8)==='ftyp'&&bytes.readUInt32BE(0)>=16&&bytes.readUInt32BE(0)<=bytes.length;
}
export function pruneAssets(keep:Set<string>,now=Date.now()){
 const dir=mediaDir();fs.mkdirSync(dir,{recursive:true,mode:0o700});
 let total=0;
 for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  if(!entry.isFile()||!ASSET_ID.test(entry.name))continue;
  const filename=path.join(dir,entry.name),stat=fs.statSync(filename);
  if(!keep.has(entry.name)&&now-stat.mtimeMs>3600000){fs.unlinkSync(filename);continue;}
  total+=stat.size;
 }
 return total;
}
export function saveAsset(bytes:Buffer,type:string,keep:Set<string>){
 if(!validateAsset(bytes,type))throw new Error('Choose a valid JPG, PNG, WebP (3 MB max) or MP4 (20 MB max).');
 if(pruneAssets(keep)+bytes.length>250*1024*1024)throw new Error('Advertisement media storage is full. Delete unused campaigns or try again later.');
 const assetId=randomBytes(16).toString('hex')+'.'+extensions[type];
 fs.writeFileSync(assetPath(assetId)!,bytes,{mode:0o600,flag:'wx'});
 return {kind:type==='video/mp4'?'video':'image',assetId} as AdMedia;
}
export function deleteUnusedAsset(id:string|undefined,keep:Set<string>){
 if(!id||keep.has(id))return;const filename=assetPath(id);if(filename)try{fs.unlinkSync(filename);}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')console.error('Ad media cleanup failed');}
}
