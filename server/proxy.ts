import net from 'node:net';

export function createTrustedProxy(cidrs:string){
  const blockList=new net.BlockList();
  for(const entry of cidrs.split(',').map(v=>v.trim()).filter(Boolean)){
    const [address,length]=entry.split('/');
    const family=net.isIP(address);
    if(!family)throw new Error('Invalid trusted proxy CIDR: '+entry);
    if(length===undefined){
      blockList.addAddress(address,family===6?'ipv6':'ipv4');
      continue;
    }
    const prefix=Number(length);
    if(!Number.isInteger(prefix)||prefix<=0||(family===6?prefix>128:prefix>32))throw new Error('Invalid trusted proxy CIDR: '+entry);
    blockList.addSubnet(address,prefix,family===6?'ipv6':'ipv4');
  }
  return (ip:string)=>{
    const normalized=ip.replace(/^::ffff:/i,'');
    const family=net.isIP(normalized);
    return !!family&&blockList.check(normalized,family===6?'ipv6':'ipv4');
  };
}
