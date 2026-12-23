import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import {randomBytes} from 'node:crypto';
import {adminPasswordPath,createAdminPasswordRecord,isValidOwnerPassword} from './admin-password-crypto.mjs';

// Interactive only: never accept the secret in shell arguments, environment
// variables, or command history. Masking works in an interactive terminal.
async function readHidden(label){
  const input=process.stdin,output=process.stdout;
  if(!input.isTTY||!output.isTTY)throw new Error('Run this command in an interactive terminal.');
  readline.emitKeypressEvents(input);
  const previousRaw=input.isRaw;
  return new Promise((resolve,reject)=>{
    let value='';
    output.write(label);
    const close=(error)=>{
      input.off('keypress',keyPress);
      input.setRawMode(previousRaw);input.pause();output.write('\n');
      if(error)reject(error);else resolve(value);
    };
    const keyPress=(str,key)=>{
      if(key?.ctrl&&key.name==='c'){close(new Error('Cancelled.'));return;}
      if(key?.name==='return'||key?.name==='enter'){close();return;}
      if(key?.name==='backspace'){value=Array.from(value).slice(0,-1).join('');return;}
      if(str&&!key?.ctrl&&!key?.meta&&!/[\x00-\x1f\x7f]/.test(str)&&value.length+str.length<=128)value+=str;
    };
    input.on('keypress',keyPress);input.setRawMode(true);input.resume();
  });
}
try{
  const destination=adminPasswordPath();
  console.log(fs.existsSync(destination)?'Rotate the existing VibeMatch Owner Security Password.':'Set the VibeMatch Owner Security Password.');
  console.log('Choose a unique password, 15–128 characters. The terminal will not display typed characters.');
  const password=await readHidden('New password: ');
  if(!isValidOwnerPassword(password))throw Error('Password must contain 15–128 characters.');
  const confirm=await readHidden('Confirm password: ');
  if(confirm!==password)throw Error('Passwords did not match. Nothing was changed.');
  const record=createAdminPasswordRecord(password);
  fs.mkdirSync(path.dirname(destination),{recursive:true,mode:0o700});
  const temporary=destination+'.'+randomBytes(8).toString('hex')+'.tmp';
  try{fs.writeFileSync(temporary,JSON.stringify(record),{mode:0o600,flag:'wx'});fs.renameSync(temporary,destination);}
  finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
  console.log('Owner Security Password configured. Refresh Admin Access Management.');
}catch(error){console.error(error instanceof Error?error.message:'Password setup failed.');process.exitCode=1;}
