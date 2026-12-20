'use strict';
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {start}=require('./server.cjs');
const {verify}=require('./domain.cjs');

async function test(db){
  const app=await start(db);
  let checks=0;
  async function call(role,path,status,key,version=0,extra={}){
    const headers={...extra};
    if(role) headers.authorization='Bearer '+app.codes[role];
    if(key) Object.assign(headers,{'Idempotency-Key':key,'If-Match':'"'+version+'"'});
    const r=await fetch(app.url+path,{headers,method:key?'POST':'GET'});
    const data=await r.json();
    assert.equal(r.status,status,role+' '+path);
    if(status>=400) assert.deepEqual(data,{error:status});
    checks++;
    return data;
  }
  try{
    await call(null,'',401);
    await call('visitor','/F01',401);
    await call('A','',403,null,0,{origin:'https://invalid.test'});
    await call('A','/F99',404);
    await call('Observer','/F01/OPEN',403,randomUUID());
    await call('A','/F01/OPEN',400,'bad');
    await call('A','/F01',405,randomUUID());
    const list=await call('Observer','',200);
    assert.deepEqual(list.map(f=>f.status),['NEW','NEW','BLOCKED']);
    assert.deepEqual(Object.keys(list[0]).sort(),['id','room','status','version']);
    await call('A','/F03/OPEN',409,randomUUID());
    await call('A','/F02/MATCH',409,randomUUID(),1);
    const original=(await db.query('SELECT * FROM pg_temp.sample_files ORDER BY id')).rows;
    assert.throws(()=>verify(original.slice(1)));
    assert.throws(()=>verify([original[0],original[0],original[2]]));
    for(const k of Object.keys(original[0])){
      const copy=structuredClone(original);
      copy[0][k]=original[1][k]===original[0][k]?false:original[1][k];
      assert.throws(()=>verify(copy));
    }
    console.log('PASS access, projections, binding and eligibility');
    const key=randomUUID();
    const responses=await Promise.all(Array.from({length:12},()=>fetch(app.url+'/F01/OPEN',{
      method:'POST',headers:{authorization:'Bearer '+app.codes.A,'Idempotency-Key':key,'If-Match':'"0"'}
    }).then(async r=>{await r.json();return r.status})));
    assert.deepEqual(responses.sort(),[...Array(11).fill(200),201]);
    await call('A','/F02/OPEN',409,key);
    await call('A','/F01/MATCH',409,randomUUID(),1);
    await call('B','/F01/MATCH',409,randomUUID());
    const second=randomUUID();
    await call('B','/F01/MATCH',201,second,1);
    await call('B','/F01/MATCH',200,second,1);
    await call('B','/F01/FLAG',409,second,1);
    await call('A','/F01/OPEN',200,key);
    await call('B','/F02/OPEN',201,randomUUID());
    await call('A','/F02/FLAG',201,randomUUID(),1);
    const detail=await call('Observer','/F01',200);
    assert.equal(detail.events.length,2);
    assert.equal(JSON.stringify(detail).includes(key),false);
    assert.deepEqual((await call('B','',200)).map(f=>f.status),['CHECKED','FLAGGED','BLOCKED']);
    console.log('PASS distinct reviewers, stale version, terminal history and concurrent replay');
    for(const sql of ['DELETE FROM pg_temp.file_history','TRUNCATE pg_temp.file_history',
      "UPDATE pg_temp.file_history SET actor='B'", "UPDATE pg_temp.sample_files SET label='OTHER'",
      'TRUNCATE pg_temp.sample_files CASCADE',
      "INSERT INTO pg_temp.file_history VALUES ('F03',1,'A','OPEN',gen_random_uuid())"]){
      await assert.rejects(db.query(sql),{code:'23514'});
    }
    await db.query('BEGIN');
    try{
      await db.query('ALTER TABLE pg_temp.sample_files DISABLE TRIGGER sealed_files');
      await db.query("UPDATE pg_temp.sample_files SET seller='WRONG' WHERE id='F01'");
      await call('B','',503);
      await call('A','/F01',503);
    }finally{await db.query('ROLLBACK')}
    assert.deepEqual(await call('A','/F01',200),detail);
    console.log('PASS SQL guards, tamper rejection and rollback. HTTP assertions:',checks,'plus 12 parallel requests');
  }finally{await app.close()}
}
module.exports={test};
