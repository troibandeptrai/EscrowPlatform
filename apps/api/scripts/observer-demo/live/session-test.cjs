'use strict';
const assert=require('node:assert/strict');
const {start}=require('./server.cjs');
const {setTimeout:delay}=require('node:timers/promises');
module.exports=async config=>{
  async function call(app,path,key,method='GET',status=200,origin=app.origin){
    const r=await fetch(app.origin+'/api/'+path,{method,headers:{Authorization:'Bearer '+key,Origin:origin},signal:AbortSignal.timeout(8000)});
    assert.equal(r.status,status,method+' '+path+' returned '+r.status);
    assert.equal(r.headers.get('cache-control'),'no-store');
    const payload=await r.json();
    if(status>=400)assert.deepEqual(payload,{});
    return payload;
  }
  const app=await start(config);
  const login=async()=> (await call(app,'session',app.key,'POST',201)).sid;
  const room='rooms/ROOM-D01';
  try{
    await call(app,'session',app.key,'POST',403,'http://example.invalid');
    await call(app,'rooms',app.key,'GET',401);
    const ids=await Promise.all(Array.from({length:8},login));
    assert.equal(new Set(ids).size,8);
    await call(app,'session',app.key,'POST',429);
    await call(app,'session',ids[0],'POST',403);
    await call(app,room+'/REVIEWED',ids[0],'POST',409);
    await Promise.all(ids.map(async(id,i)=>{
      const path=i%2?'rooms/ROOM-D02':room;
      const post=action=>call(app,path+'/'+action,id,'POST');
      await post('OPEN');
      const note='NOTE'+(1+i%3);
      await Promise.all(['OPEN',note,note,'REVIEWED','REVIEWED'].map(post));
      const history=await call(app,'history',id);
      assert.equal(history.length,3);
      assert.ok(history.every(x=>x.room_code===path.slice(6)));
      assert.equal(history.find(x=>x.action==='NOTE').template_id,1+i%3);
      const list=await call(app,'rooms',id);
      assert.equal(list[i%2].progress,'REVIEWED');
      assert.equal(list[1-i%2].progress,'UNSEEN');
      await call(app,'rooms/'+list[1-i%2].room_code+'/Seller',id,'GET',409);
    }));
    await call(app,'session',ids[0],'DELETE');
    const next=await login();
    assert.deepEqual(await call(app,'history',next),[]);
    await call(app,'history',ids[0],'GET',401);
    assert.equal((await call(app,'history',ids[1])).length,3);
    assert.ok(app.log.length<=128);
    const logs=JSON.stringify(app.log);
    assert.ok([app.key,next,...ids].every(x=>!logs.includes(x)));
    console.log('PASS: eight simultaneous sessions, ninth denied, duplicate writes, scope and slot reuse');
  }finally{await app.close()}
  const short=await start(config,1200);
  try{
    const {sid,ttl}=await call(short,'session',short.key,'POST',201);
    await call(short,room+'/OPEN',sid,'POST');
    await delay(ttl+80);
    await call(short,room,sid,'GET',401);
    await call(short,room+'/Buyer',sid,'GET',401);
    await call(short,room+'/NOTE1',sid,'POST',401);
    console.log('PASS: expired session denied for detail, contact and note');
  }finally{await short.close()}
};
