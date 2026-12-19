'use strict';
const {start}=require('./server.cjs');
const assert=require('node:assert/strict');
async function checks(app){
  const {origin,key,log}=app;
  async function call(path,method,auth,status){
    const r=await fetch(origin+'/api/'+path,{method,headers:auth?{Authorization:'Bearer '+auth}:{}});
    assert.equal(r.status,status,path);
    return r.json();
  }
  await call('rooms','GET',null,401);
  await call('session','POST','a'.repeat(48),403);
  const {sid:a}=await call('session','POST',key,201),{sid:b}=await call('session','POST',key,201);
  assert.notEqual(a,b);
  const path='rooms/ROOM-D01';
  const rooms=await call('rooms','GET',a,200);
  assert.equal(rooms.length,2);
  assert.ok(rooms.every(x=>x.progress==='UNSEEN'&&!x.phones&&!x.timeline));
  await call('rooms/ROOM-D03','GET',a,404);
  await call(path+'/NOTE1','POST',a,409);
  await call(path+'/Buyer','GET',a,409);
  for(const method of ['POST','PATCH','PUT','DELETE'])await call(path,method,a,405);
  for(const action of ['OPEN','OPEN','NOTE1','NOTE1','REVIEWED','NOTE2'])await call(path+'/'+action,'POST',a,200);
  await call(path+'/NOTE4','POST',a,404);
  const detail=await call(path,'GET',a,200);
  assert.ok(!detail.phones&&detail.timeline.length);
  assert.equal(detail.events.length,4);
  assert.deepEqual(detail.snapshot,{status:'MATCHED',label:'SAMPLE-A',record:'DEMO-003',revision:1});
  assert.deepEqual((await call('rooms/ROOM-D02','GET',a,200)).snapshot,{status:'NO_RECORD'});
  assert.ok(rooms.every(r=>!('snapshot' in r)));
  await call(path+'/snapshot','POST',a,404);
  assert.equal((await call(path+'/Buyer','GET',a,200)).value,'+1 202 555 0101');
  const updated=await call('rooms','GET',a,200);
  assert.equal(updated[0].progress,'REVIEWED');
  assert.equal(Number(updated[0].note_count),2);
  assert.deepEqual(updated[1],rooms[1]);
  assert.deepEqual(await call('rooms','GET',b,200),rooms);
  assert.deepEqual(await call('history','GET',b,200),[]);
  await call('session','DELETE',a,200);
  await call('rooms','GET',a,401);
  await call('session','DELETE',b,200);
  assert.ok(log.some(e=>e.label==='Buyer'&&e.status===200));
  for(const secret of [a,b,key,'555 0101'])assert.ok(!JSON.stringify(log).includes(secret));
  console.log('PASS: Observer HTTP, permissions, read-only rooms, session isolation, notes, phone, audit and logout');
}
async function main(config,verifyOnly){
  const phaseOne=require('../../fe4e4-demo/verify.cjs');
  await phaseOne.checkObserver(config);
  await require('./snapshot-test.cjs')(config);
  await require('./session-test.cjs')(config);
  const app=await start(config);
  try{
    await checks(app);
    if(process.argv.includes('--browser'))await require('./browser-run.cjs')(app);
  }catch(e){await app.close();throw e}
  if(verifyOnly)return app.close();
  console.log('Open '+app.origin+'/');
  console.log('Demo access code (local only) '+app.key);
  console.log('Ctrl+C to stop');
  process.once('SIGINT',()=>app.close());
}
module.exports={main};
if(require.main===module){
  const port=Number(process.argv[2]),password=require('node:fs').readFileSync(0,'utf8').trim();
  assert.ok(Number.isInteger(port)&&port>0&&port<=65535&&/^[a-f0-9]{32}$/.test(password));
  main({host:'127.0.0.1',port,user:'observer_demo',password,database:'postgres',ssl:false,connectionTimeoutMillis:5000},process.argv.includes('--verify-only'))
    .catch(e=>{console.error(e.message);process.exitCode=1});
}
