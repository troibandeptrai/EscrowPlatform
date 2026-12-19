'use strict';
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {verify}=require('./snapshot.cjs');
const fixtures=require('./rooms.json');
module.exports=async config=>{
  const db=new Client(config);
  await db.connect();
  try{
    await db.query('BEGIN');
    for(const file of ['../schema.sql','../verify.sql']){
      await db.query(require('node:fs').readFileSync(__dirname+'/'+file,'utf8'));
    }
    await db.query('ROLLBACK');
    console.log('PASS: observer SQL regression');
    await db.query('BEGIN');
    for(const file of ['../schema.sql','snapshot.sql']){
      await db.query(require('node:fs').readFileSync(__dirname+'/'+file,'utf8'));
    }
    const read=async()=> (await db.query('SELECT room_code, case_ref, sample_label, revision FROM pg_temp.observer_snapshots')).rows;
    const rows=await read(),one=rows[0],a='ROOM-D01',b='ROOM-D02';
    assert.deepEqual(verify(a,fixtures[a],rows),{status:'MATCHED',label:'SAMPLE-A',record:'DEMO-003',revision:1});
    const bad={status:'UNVERIFIED'};
    for(const set of [[],[null],[one,one],...[{room_code:b},{case_ref:'DEMO-004'},{sample_label:'SAMPLE-B'},{revision:2}].map(x=>[{...one,...x}])]){
      assert.deepEqual(verify(a,fixtures[a],set),bad);
    }
    assert.deepEqual(verify(b,fixtures[b],rows),bad);
    assert.deepEqual(verify(a,fixtures[b],rows),bad);
    assert.deepEqual(verify(b,fixtures[b],[]),{status:'NO_RECORD'});
    for(const statement of [
      "INSERT INTO observer_snapshots VALUES ('ROOM-D02','DEMO-004','SAMPLE-B',1)",
      "UPDATE observer_snapshots SET sample_label='SAMPLE-B'",
      "DELETE FROM observer_snapshots",
      "TRUNCATE observer_snapshots"
    ]){
      await db.query('SAVEPOINT immutable');
      await assert.rejects(db.query(statement),{code:'23514'});
      await db.query('ROLLBACK TO immutable');
      assert.deepEqual(await read(),rows);
    }
    await db.query('ROLLBACK');
    console.log('PASS: synthetic snapshot binding, missing/duplicate/mismatch, sealed table, rollback');
  }finally{await db.end()}
};
