import { createHash, createHmac, scrypt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
const schema = z.object({
  role:z.enum(["OBSERVER","REVIEWER","SECURITY"]),
  salt:z.string().regex(/^[a-f0-9]{32}$/),
  hash:z.string().regex(/^[a-f0-9]{64}$/),
  secret:z.string().regex(/^[A-Z2-7]{32}$/)
}).strict();
export type Role = z.infer<typeof schema>["role"];
export function settings(id:string) {
  try {
    const item=schema.parse(JSON.parse(process.env.NGUOITRUNGGIAN_ADMIN_SECURITY || "{}")[id]);
    return {...item, version:createHash("sha256").update(JSON.stringify(item)).digest("hex")};
  } catch {return null;}
}
export function otp(secret:string,step:number) {
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits=Array.from(secret,c=>alphabet.indexOf(c).toString(2).padStart(5,"0")).join("");
  const key=Buffer.from((bits.match(/.{8}/g)||[]).map(s=>parseInt(s,2)));
  const counter=Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac=createHmac("sha1",key).update(counter).digest();
  return String((mac.readUInt32BE(mac[19]&15)&0x7fffffff)%1000000).padStart(6,"0");
}
export async function authenticate(cfg:NonNullable<ReturnType<typeof settings>>,password:string,code:string,last:number,now:number){
  if(!/^[0-9]{6}$/.test(code))return -1;
  const derived=await new Promise<Buffer>((resolve,reject)=>scrypt(password,Buffer.from(cfg.salt,"hex"),32,
    {N:131072,r:8,p:1,maxmem:256*1024*1024},(e,k)=>e?reject(e):resolve(k)));
  const pass=timingSafeEqual(derived,Buffer.from(cfg.hash,"hex"));
  const step=Math.floor(now/30000);
  let result=-1;
  for(const t of [step-1,step,step+1]){
    if(timingSafeEqual(Buffer.from(code),Buffer.from(otp(cfg.secret,t))) && t>last) result=t;
  }
  return pass?result:-1;
}
