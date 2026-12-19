'use strict';
const {start}=require('./server.cjs');
const assert=require('node:assert/strict');
async function check(config){
  const app=await start(config);
  async function send(token,path,method='GET',body){
    const res=await fetch(app.origin+path,{method,body,headers:{Authorization:'Bearer '+token}});
    return {status:res.status,data:await res.json()};
  }
  const login=async key=>(await send(key,'/session','POST')).data.sid;
  try{
    const [a,b,o]=await Promise.all(['A','B','Observer'].map(x=>login(app.codes[x])));
    assert.equal((await send('bad','/session','POST')).status,403);
    assert.equal((await send(app.codes.A,'/cases')).status,401);
    const post=(key,op,id='HS-01')=>send(key,'/cases/'+id+'/'+op,'POST');
    assert.equal((await post(o,'CLAIM/0')).status,403);
    assert.equal((await post(a,'RESULT/0')).status,409);
    assert.equal((await send(a,'/cases/HS-01/CLAIM/0','POST','{}')).status,400);
    assert.equal((await post(a,'CLAIM/0','HS-99')).status,404);
    const race=await Promise.all([a,b].map(k=>post(k,'CLAIM/0')));
    assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
    const [owner,other]=race[0].status===201?[a,b]:[b,a];
    assert.equal((await post(other,'PROCESS/1')).status,409);
    assert.equal((await post(owner,'PROCESS/0')).status,409);
    assert.equal((await post(owner,'PROCESS/1')).status,201);
    const repeat=await Promise.all([1,2,3].map(()=>post(owner,'RESULT/2')));
    assert.equal(repeat.filter(x=>x.status===201).length,1);
    assert.equal(repeat.filter(x=>x.data.replay).length,2);
    const first=(await send(o,'/cases/HS-01')).data;
    assert.equal(first.events.length,3);assert.equal(first.state,'DONE');
    console.log('PASS: role checks, competing claims, ownership, version and duplicate results');
    for(const [id,reason] of [['HS-02','INCOMPLETE'],['HS-03','MISMATCH']]){
      for(const op of ['CLAIM/0','PROCESS/1','RESULT/2'])assert.equal((await post(a,op,id)).status,201);
      const r=(await send(o,'/cases/'+id)).data;
      assert.equal(r.reason,reason);assert.equal(r.state,'MANUAL');
      assert.equal((await post(a,'PROCESS/2',id)).status,409);
      assert.equal((await send(o,'/cases/'+id)).data.events.length,3);
    }
    for(const sql of ['DELETE FROM history','TRUNCATE history',"UPDATE history SET state='DONE'","UPDATE samples SET scenario='MATCH'"]){
      await assert.rejects(app.db.query(sql),{code:'23514'});
    }
    assert.equal((await app.db.query('SELECT * FROM history')).rowCount,9);
    await send(a,'/session','DELETE');
    assert.equal((await send(a,'/cases')).status,401);
    console.log('PASS: manual review, terminal states, immutable history and logout');
  }finally{await app.close()}
  const short=await start(config,200);
  try{
    const r=await fetch(short.origin+'/session',{method:'POST',headers:{Authorization:'Bearer '+short.codes.A}});
    const {sid}=await r.json();assert.ok(sid);
    await new Promise(ok=>setTimeout(ok,300));
    assert.equal((await fetch(short.origin+'/cases',{headers:{Authorization:'Bearer '+sid}})).status,401);
    console.log('PASS: session expiry');
  }finally{await short.close()}
}
async function main(config,verifyOnly,browser){
  const phaseOne=require('../fe4e4-demo/verify.cjs');
  await phaseOne.checkReview(config);
  phaseOne.checkLimit();
  await check(config);
  if(browser){
    const test=await start(config);
    try{await require('./browser-run.cjs')(test)}finally{await test.close()}
  }
  if(verifyOnly)return;
  const app=await start(config);
  console.log('Open '+app.origin+'/');
  for(const [name,code] of Object.entries(app.codes))console.log('Local code '+name+' '+code);
  console.log('Ctrl+C to stop. Do not share codes.');
  process.once('SIGINT',()=>app.close());
}
module.exports={main};
if(require.main===module){
  const port=Number(process.argv[2]),password=require('node:fs').readFileSync(0,'utf8').trim();
  assert.ok(Number.isInteger(port)&&port>0&&port<=65535&&/^[a-f0-9]{32}$/.test(password));
  main({host:'127.0.0.1',port,user:'review_demo',password,database:'postgres',ssl:false,connectionTimeoutMillis:5000},
    process.argv.includes('--verify-only'),process.argv.includes('--browser')).catch(e=>{console.error(e.message);process.exitCode=1});
}
