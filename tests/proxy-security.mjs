import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import {createTrustedProxy} from '../server/proxy.ts';

async function request(port,forwardedFor){
  return new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port,path:'/',headers:{'X-Forwarded-For':forwardedFor}},res=>{
      let body='';
      res.on('data',chunk=>body+=chunk);
      res.on('end',()=>resolve(body));
    });
    req.on('error',reject);req.end();
  });
}
async function expressIp(cidrs){
  const app=express();
  app.set('trust proxy',createTrustedProxy(cidrs));
  app.get('/',(req,res)=>res.json({ip:req.ip}));
  const server=http.createServer(app);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const address=server.address();
  try{return await request(address.port,'198.51.100.35');}
  finally{await new Promise(resolve=>server.close(resolve));}
}

assert.equal(createTrustedProxy('127.0.0.1/32')('127.0.0.1'),true);
assert.equal(createTrustedProxy('127.0.0.1/32')('::ffff:127.0.0.1'),true);
assert.equal(createTrustedProxy('127.0.0.1/32')('10.0.0.1'),false);
assert.throws(()=>createTrustedProxy('0.0.0.0/0'),/Invalid trusted proxy CIDR/);
assert.throws(()=>createTrustedProxy('127.0.0.1/33'),/Invalid trusted proxy CIDR/);

assert.deepEqual(JSON.parse(await expressIp('127.0.0.1/32')), {ip:'198.51.100.35'});
assert.deepEqual(JSON.parse(await expressIp('10.0.0.0/8')), {ip:'127.0.0.1'});
console.log('PASS: trusted CIDR forwarding, untrusted spoof rejection and invalid proxy configuration.');
