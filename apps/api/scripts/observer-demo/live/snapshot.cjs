'use strict';
// Independent reference for the two fixed cases in the observer exercise.
function verify(room,fixture,rows){
  const invalid={status:'UNVERIFIED'};
  if(!fixture || fixture.id!==room || !Array.isArray(rows))return invalid;
  if(room==='ROOM-D02' && fixture.record===null && rows.length===0)return {status:'NO_RECORD'};
  if(room!=='ROOM-D01'||fixture.record!=='DEMO-003'||rows.length!==1)return invalid;
  const row=rows[0];
  if(!row || row.room_code!==room || row.case_ref!==fixture.record ||
     row.sample_label!=='SAMPLE-A'||row.revision!==1)return invalid;
  return {status:'MATCHED',label:row.sample_label,record:row.case_ref,revision:row.revision};
}
module.exports={verify};
