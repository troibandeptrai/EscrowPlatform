'use strict';
const assert=require('node:assert/strict');
const {start:review}=require('../fe4e3-demo/server.cjs');
const {start:observer}=require('../observer-demo/live/server.cjs');
const {verify}=require('../observer-demo/live/snapshot.cjs');
const {audit}=require('./audit.cjs');
const {EventEmitter}=require('node:events');
const keys=(obj,fields)=>assert.deepEqual(Object.keys(obj).sort(),fields.split(' ').sort());
async function request(app,path,key,method,status,options={}){
  const response=await fetch(app.origin+path,{method,headers:{Authorization:'Bearer '+key,
    Origin:options.origin||app.origin},body:options.body,signal:AbortSignal.timeout(7000)});
  assert.equal(response.status,status,method+' '+path+' got '+response.status);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const result=await response.json();
  if(status>=400)assert.deepEqual(result,{});
  return result;
}
const token=async(app,key)=> (await request(app,app.key?'/api/session':'/session',key,'POST',201)).sid;
const marker='PRIVATE_TEST_442';
function inspect(log,secrets){
  for(const row of log){
    keys(row,'at method label room role status');
    assert.ok(Object.isFrozen(row));
    assert.ok(Number.isFinite(Date.parse(row.at)));
  }
  for(const value of [...secrets,marker,'555 01','SAMPLE-A','DEMO-003'])
    assert.ok(!JSON.stringify(log).includes(value),'Unexpected sensitive field in access history');
}
async function checkObserver(config){
  const app=await observer(config);
  try{
    const sid=await token(app,app.key);
    const room='/api/rooms/ROOM-D01';
    await request(app,room+'/OPEN',sid,'POST',400,{body:marker});
    await request(app,room+'/Buyer',sid,'GET',409);
    await request(app,room+'/OPEN',sid,'POST',403,{origin:'http://other.invalid'});
    assert.deepEqual(await request(app,'/api/history',sid,'GET',200),[]);
    await request(app,room+'/OPEN',sid,'POST',200);
    const list=await request(app,'/api/rooms',sid,'GET',200);
    for(const item of list)keys(item,'room_code priority progress note_count subject record');
    const data=await request(app,room,sid,'GET',200);
    keys(data,'id record buyer seller subject terms timeline events snapshot');
    keys(data.snapshot,'status label record revision');
    keys(data.events[0],'action template_id recorded_at');
    const phone=await request(app,room+'/Seller',sid,'GET',200);
    keys(phone,'value');
    const history=await request(app,'/api/history',sid,'GET',200);
    assert.equal(history.length,1);
    keys(history[0],'room_code action template_id recorded_at');
    assert.ok(!JSON.stringify([list,data,history]).includes('555 01'));
    await request(app,room+'?'+marker,sid,'GET',404);
    await request(app,'/api/session',sid,'DELETE',200);
    await request(app,room+'/Seller',sid,'GET',401);
    assert.ok(app.log.some(e=>e.label==='Seller'&&e.role==='Observer'&&e.status===200));
    assert.ok(app.log.some(e=>e.label==='OPEN'&&e.status===403));
    inspect(app.log,[app.key,sid,phone.value]);
    const sample={room_code:data.id,case_ref:data.record,revision:1,sample_label:'SAMPLE-A'};
    for(const patch of [{revision:'1'},{case_ref:null},{sample_label:'SAMPLE-A '},{room_code:'ROOM-D02'}])
      assert.deepEqual(verify(data.id,data,[{...sample,...patch}]),{status:'UNVERIFIED'});
    console.log('PASS: Observer privacy, sample binding, origin, body rejection, reveal audit and logout');
  }finally{await app.close()}
}
async function checkReview(config){
  const app=await review(config);
  const db=app.db;
  try{
    const a=await token(app,app.codes.A),b=await token(app,app.codes.B),o=await token(app,app.codes.Observer);
    const path='/cases/HS-01';
    for(const [i,action] of ['CLAIM','PROCESS','RESULT'].entries()){
      const url=path+'/'+action+'/'+i;
      await request(app,url,o,'POST',403);
      await request(app,url,a,'POST',403,{origin:'http://other.invalid'});
      await request(app,url,a,'POST',400,{body:marker});
      if(i)await request(app,url,b,'POST',409);
      assert.equal((await request(app,path,o,'GET',200)).version,i);
      await request(app,url,a,'POST',201);
    }
    const detail=await request(app,path,b,'GET',200);
    keys(detail,'id title version actor state reason events');
    for(const e of detail.events)keys(e,'version actor action state reason created_at');
    assert.deepEqual(detail.events.map(e=>e.version),[1,2,3]);
    assert.ok(detail.events.every(e=>e.actor==='A'));
    for(const row of await request(app,'/cases',o,'GET',200))keys(row,'id title version actor state reason');
    await request(app,'/session',a,'DELETE',200);
    await request(app,path,a,'GET',401);
    await request(app,path+'?'+marker,o,'GET',404);
    assert.equal(app.log.filter(x=>x.role==='Observer'&&x.status===403).length,3);
    inspect(app.log,[a,b,o,...Object.values(app.codes)]);
    console.log('PASS: per-step authorization, minimal responses, denied attempts and session revocation');
    const before=(await db.query('SELECT * FROM pg_temp.queue ORDER BY id')).rows;
    await db.query('BEGIN');
    try{
      await db.query("INSERT INTO pg_temp.history(id,version,actor,action) VALUES('HS-02',1,'A','CLAIM')");
      await assert.rejects(db.query("INSERT INTO pg_temp.history(id,version,actor,action) VALUES('HS-02',2,'B','PROCESS')"),{code:'23514'});
    }finally{await db.query('ROLLBACK')}
    assert.deepEqual((await db.query('SELECT * FROM pg_temp.queue ORDER BY id')).rows,before);
    assert.equal((await db.query("SELECT * FROM pg_temp.history WHERE id='HS-02'")).rowCount,0);
    console.log('PASS: database rejected a different owner, rollback preserved queue and history');
  }finally{await app.close()}
}
function checkLimit(){
  const log=[],output=console.log;
  try{
    console.log=()=>{};
    for(let i=0;i<130;i++){
      const res=new EventEmitter();
      res.statusCode=i<2?401:200;
      audit(res,log,'GET','LIST');
      res.emit('finish');
    }
  }finally{console.log=output}
  assert.equal(log.length,128);
  assert.ok(log.every(e=>e.status===200));
  console.log('PASS: access log retains the last 128 events');
}
module.exports={checkObserver,checkReview,checkLimit};
