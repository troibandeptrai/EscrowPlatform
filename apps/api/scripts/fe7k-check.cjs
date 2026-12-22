"use strict";
const assert=require('node:assert/strict')
module.exports = async({api,cookies,ready,room})=>{
 const origin='http://127.0.0.1:35505'
 ready(origin)
 const path=api+'/api/v1/preview/'
 const req=async(i,act,version)=>fetch(path+'finish/'+room,{method:act?'POST':'GET',headers:{cookie:'escrow_session='+cookies[i],origin,...(act?{'x-demo-action':act,'x-demo-version':String(version)}:{})}})
 const results=async i=>fetch(path+'results',{headers:{cookie:'escrow_session='+cookies[i]}})
 const state=async()=> (await req(0)).json()
 let version=(await state()).version
 assert.equal((await results(0)).status,403)
 assert.deepEqual(await (await results(2)).json(),[])
 for(const i of [0,1]){
  assert.equal((await req(2,'REFUND',version)).status,403)
  assert.equal((await req(i,'REFUND',version)).status,204)
  const current=await state()
  assert.equal(current.choice,'REFUND')
  assert.equal((await req(i,'ACCEPT',current.version)).status,409)
  assert.equal((await req(1-i,'ACCEPT',version)).status,409)
  assert.equal((await req(1-i,'CANCEL',current.version)).status,409)
  assert.equal((await req(i,'CANCEL',current.version)).status,204)
  version=(await state()).version
 }
 assert.equal((await req(1,'REFUND',version)).status,204)
 version=(await state()).version
 assert.deepEqual((await Promise.all([req(0,'ACCEPT',version),req(0,'ACCEPT',version)])).map(x=>x.status).sort(),[204,409])
 assert.equal((await state()).status,'CANCELLED')
 const records=await(await results(2)).json()
 assert.equal(records.length,1)
 assert.equal(records[0].sample,'DEMO')
 assert.equal(records[0].id,room)
 const mark=(i,id)=>fetch(path+'results',{method:'POST',headers:{cookie:'escrow_session='+cookies[i],origin,'x-demo-room':id}})
 assert.equal((await state()).reviewed,false)
 assert.equal((await mark(0,room)).status,403)
 assert.equal((await mark(2,'unknown')).status,404)
 for(let i=0;i<2;i++) assert.equal((await mark(2,room)).status,204)
 assert.equal((await state()).reviewed,true)
 assert.equal((await state()).status,'CANCELLED')
 assert.equal((await (await results(2)).json())[0].reviewed,true)
 console.log('PASS FE7K requests from both sides, withdrawal, stale and duplicate actions, admin guard, buyer profile')
};
