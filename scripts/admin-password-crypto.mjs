import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,scrypt,scryptSync,timingSafeEqual} from 'node:crypto';

// OWASP scrypt option N=2^15, r=8, p=3. Fixed parameters prevent a malformed
// stored record from requesting excessive resources. A fresh salt is used
// every time an administrator sets or rotates the password.
const OPTIONS={N:32768,r:8,p:3,maxmem:64*1024*1024};
export const PASSWORD_MIN=15;
export const PASSWORD_MAX=128;
export const adminPasswordPath=()=>path.join(path.resolve(process.env.DATA_DIR||path.join(process.cwd(),'data')),'admin-access-password.key');
export function isValidOwnerPassword(password){
  return typeof password==='string'&&password.length>=PASSWORD_MIN&&password.length<=PASSWORD_MAX;
}
export function readAdminPasswordRecord(){
  try{
    const raw=JSON.parse(fs.readFileSync(adminPasswordPath(),'utf8'));
    if(raw.version!==1||typeof raw.salt!=='string'||!(/^[a-f0-9]{32}$/).test(raw.salt)||typeof raw.hash!=='string'||!(/^[a-f0-9]{64}$/).test(raw.hash))return null;
    return {version:1,salt:raw.salt,hash:raw.hash};
  }catch{return null;}
}
export function createAdminPasswordRecord(password){
  if(!isValidOwnerPassword(password))throw new Error('Owner password must be 15–128 characters.');
  const salt=randomBytes(16).toString('hex');
  return {version:1,salt,hash:scryptSync(password,Buffer.from(salt,'hex'),32,OPTIONS).toString('hex')};
}
export function verifyAdminPassword(password,record){
  return new Promise((resolve,reject)=>{
    scrypt(password,Buffer.from(record.salt,'hex'),32,OPTIONS,(error,derived)=>{
      if(error){reject(error);return;}
      try{resolve(timingSafeEqual(derived,Buffer.from(record.hash,'hex')));}
      catch(e){reject(e);}
    });
  });
}
