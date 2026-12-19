'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {start}=require('./server.cjs');

module.exports=async function security(db,other){
  let clock=Date.now();
  const app=await start(db,()=>clock);
  let isolated;
  try{
    isolated=await start(other);
    const get=async (server,code,path='',options={})=>{
      const {headers,...rest}=options;
      const r=await fetch(server.url+path,{...rest,headers:{Authorization:'Bearer '+code,...headers}});
      assert.equal(r.headers.get('cache-control'),'no-store');
      assert.equal(r.headers.get('x-content-type-options'),'nosniff');
      return {status:r.status,data:await r.json()};
    };
    const send=(actor,action,version,key=randomUUID())=>get(app,app.codes[actor],'/F01/'+action,{
      method:'POST',headers:{'Idempotency-Key':key,'If-Match':'"'+version+'"'}});
    const code=app.codes.A;
    assert.equal((await get(isolated,code)).status,401);
    assert.equal((await get(app,isolated.codes.B)).status,401);
    for(const path of ['','app.js','style.css']){
      const response=await fetch(app.home+path);
      assert.match(response.headers.get('content-security-policy'),/frame-ancestors 'none'/);
      const source=await response.text();
      for(const secret of Object.values(app.codes)) assert.ok(!source.includes(secret));
    }
    for(const action of ['OPEN','MATCH','FLAG'])
      assert.equal((await send('Observer',action,0)).status,403);
    for(const method of ['DELETE','PUT','PATCH'])
      assert.equal((await get(app,code,'/F01',{method})).status,405);
    assert.equal((await get(app,code,'/F01/OPEN',{method:'POST',body:'example'})).status,400);
    assert.equal((await get(app,code,'/F01/OPEN',{method:'POST'})).status,400);
    assert.equal((await get(app,code,'/F01?sample=sentinel')).status,404);
    assert.equal((await get(app,code,'/F01')).data.version,0);
    console.log('PASS isolated credentials, private responses, read-only Observer and rejected writes');

    const race=await Promise.all(['A','B'].map(actor=>send(actor,'OPEN',0)));
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    const owner=race[0].status===201?'A':'B';
    const reviewer=owner==='A'?'B':'A';
    assert.equal((await send(owner,'MATCH',1)).status,409);
    const key=randomUUID();
    const final=await Promise.all(['MATCH','FLAG'].map(action=>send(reviewer,action,1,key)));
    assert.deepEqual(final.map(r=>r.status).sort(),[201,409]);
    const winner=final.find(r=>r.status===201).data.action;
    const record=(await get(app,code,'/F01')).data;
    assert.deepEqual(record.events.map(e=>[e.actor,e.action]),[[owner,'OPEN'],[reviewer,winner]]);
    assert.equal((await get(isolated,isolated.codes.A,'/F01')).data.version,0);
    console.log('PASS competing opens, conflicting decisions, exact event order and separate database sessions');

    await assert.rejects(db.query("INSERT INTO pg_temp.file_history VALUES ('F02',2,'B','MATCH',gen_random_uuid())"),{code:'23514'});
    await db.query('BEGIN');
    try{
      await db.query("INSERT INTO pg_temp.file_history VALUES ('F02',1,'A','OPEN',gen_random_uuid())");
      await assert.rejects(db.query("INSERT INTO pg_temp.file_history VALUES ('F02',2,'A','FLAG',gen_random_uuid())"),{code:'23505'});
    }finally{await db.query('ROLLBACK')}
    assert.equal((await get(app,code,'/F02')).data.version,0);
    const log=JSON.stringify(app.audit());
    for(const secret of [...Object.values(app.codes),key,'sentinel','example','SAMPLE-A'])
      assert.ok(!log.includes(secret));
    assert.ok(app.audit().some(e=>e.role==='Observer' && e.status===403));
    clock+=1800000;
    assert.equal((await send('B','OPEN',0)).status,401);
    for(let i=0;i<130;i++) assert.equal((await get(app,code)).status,401);
    assert.equal(app.audit().length,128);
    assert.ok(app.audit().every(e=>e.role==='ANONYMOUS'&&e.status===401));
    console.log('PASS SQL sequence, reviewer rollback, timed expiry and bounded redacted audit');
  }finally{
    await Promise.all([app.close(),isolated?.close()]);
  }
};
