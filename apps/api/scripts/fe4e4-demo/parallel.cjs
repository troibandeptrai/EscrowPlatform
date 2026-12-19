'use strict';
const assert=require('node:assert/strict');
const {start:review}=require('../fe4e3-demo/server.cjs');
const {start:observe}=require('../observer-demo/live/server.cjs');

async function send(app,token,path,method='GET'){
  const r=await fetch(app.origin+path,{method,headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(12000)});
  return {status:r.status,data:await r.json()};
}
async function session(app,code){
  const r=await send(app,code,app.key?'/api/session':'/session','POST');
  assert.equal(r.status,201);
  return r.data.sid;
}
async function burst(tokens,fn){
  return Promise.all(tokens.map(fn));
}
async function cross(reviewConfig,observerConfig){
  const a=await review(reviewConfig);
  let b;
  try{
    b=await observe(observerConfig);
    const admin=await session(a,a.codes.A),observer=await session(b,b.key);
    assert.equal((await send(a,observer,'/cases')).status,401);
    assert.equal((await send(b,admin,'/api/rooms')).status,401);
    assert.equal((await send(a,b.key,'/session','POST')).status,403);
    assert.equal((await send(b,a.codes.Observer,'/api/session','POST')).status,403);
    const initial=await send(a,admin,'/cases');
    assert.equal(initial.status,200);
    const path='/api/rooms/ROOM-D01';
    for(const action of ['OPEN','NOTE2','REVIEWED'])
      assert.equal((await send(b,observer,path+'/'+action,'POST')).status,200);
    assert.deepEqual(await send(a,admin,'/cases'),initial);
    const history=await send(b,observer,'/api/history');
    assert.equal(history.data.length,3);
    for(const action of ['CLAIM/0','PROCESS/1','RESULT/2'])
      assert.equal((await send(a,admin,'/cases/HS-01/'+action,'POST')).status,201);
    assert.deepEqual(await send(b,observer,'/api/history'),history);
    await send(b,observer,'/api/session','DELETE');
    assert.equal((await send(a,admin,'/cases/HS-01')).data.state,'DONE');
  }finally{await Promise.all([a.close(),b?.close()])}
}
async function adminRace(config){
  const app=await review(config);
  try{
    const actors=Array.from({length:12},(_,i)=>i%2?'B':'A');
    const ids=await burst(actors,x=>session(app,app.codes[x]));
    assert.equal(new Set(ids).size,12);
    assert.equal((await send(app,app.codes.Observer,'/session','POST')).status,429);
    await Promise.all(['HS-01','HS-02','HS-03'].map(async(id,i)=>{
      const path='/cases/'+id;
      const post=(sid,op)=>send(app,sid,path+'/'+op,'POST');
      const claims=await burst(ids,sid=>post(sid,'CLAIM/0'));
      const won=claims.findIndex(r=>r.status===201);
      assert.ok(won>=0);
      const owner=actors[won];
      for(const [k,r] of claims.entries()){
        assert.equal(r.status,k===won?201:actors[k]===owner?200:409);
        if(r.status===200)assert.equal(r.data.replay,true);
      }
      for(const [version,op] of [[2,'PROCESS/1'],[3,'RESULT/2']]){
        const replies=await burst(ids,sid=>post(sid,op));
        assert.equal(replies.filter(r=>r.status===201).length,1);
        replies.forEach((r,k)=>{
          if(actors[k]!==owner)return assert.equal(r.status,409);
          assert.ok([200,201].includes(r.status));
          assert.equal(r.data.replay,r.status===200);
          assert.equal(r.data.version,version);
        });
      }
      const old=await post(ids[won],'CLAIM/0');
      assert.equal(old.data.replay,true);
      assert.equal(old.data.state,'CLAIMED');
      assert.equal((await post(ids[won],'RESULT/1')).status,409);
      const {data}=await send(app,ids[won],path);
      assert.equal(data.state,i?'MANUAL':'DONE');
      assert.deepEqual(data.events.map(e=>e.version),[1,2,3]);
      assert.ok(data.events.every(e=>e.actor===owner));
    }));
    assert.equal((await app.db.query('SELECT count(*)::int AS n FROM pg_temp.history')).rows[0].n,9);
  }finally{await app.close()}
}
async function observerRace(config){
  const app=await observe(config);
  try{
    const ids=await burst(Array(8).fill(app.key),key=>session(app,key));
    await burst(ids,async(sid,i)=>{
      const code=i%2?'ROOM-D01':'ROOM-D02';
      const note='NOTE'+(1+i%3);
      const post=op=>send(app,sid,'/api/rooms/'+code+'/'+op,'POST');
      assert.equal((await post('OPEN')).status,200);
      const pending=Array.from({length:12},(_,j)=>['OPEN',note,'REVIEWED'][j%3]);
      const replies=await burst(pending,post);
      assert.ok(replies.every(r=>r.status===200));
      const history=(await send(app,sid,'/api/history')).data;
      assert.equal(history.length,3);
      assert.ok(history.every(e=>e.room_code===code));
      assert.equal(history.find(e=>e.action==='NOTE').template_id,1+i%3);
      const list=(await send(app,sid,'/api/rooms')).data;
      assert.equal(list.find(x=>x.room_code===code).progress,'REVIEWED');
      assert.equal(list.find(x=>x.room_code!==code).progress,'UNSEEN');
    });
  }finally{await app.close()}
}
module.exports={adminRace,observerRace,cross};
