'use strict';
const assert=require('node:assert/strict');
const f=require('../apps/web/test-fixtures/admin-demo/finance.js');
const week=f.report('2026-12-12','2026-12-18');
assert.deepEqual([week.start,week.incoming,week.outgoing,week.end],[100000000,124500000,86300000,138200000]);
assert.deepEqual([week.extra,week.short,week.net,week.issues],[100000,100000,0,5]);
assert.equal(week.rows.length,19);
assert.equal(f.total(week.daily,'incoming'),week.incoming);
assert.equal(f.total(week.daily,'outgoing'),week.outgoing);
const by=id=>week.rows.find(r=>r.id===id);
assert.deepEqual(f.distinct([by('EV-001'),by('EV-001')]),[by('EV-001')]);
assert.throws(()=>f.distinct([week.rows[0],{...week.rows[0],ledger:0}]));
assert.throws(()=>{week.rows[0].amount=100;});
assert.deepEqual(f.filter(week.rows,'','extra','','').map(r=>r.delta),[100000]);
assert.equal(by('EV-009').status,'missing');
assert.equal(by('EV-013').collected,null);
assert.equal(by('EV-014').gap,2300000);
assert.equal(by('EV-014').status,'partial');
assert.equal(by('EV-017').ledger,null);
assert.equal(by('EV-017').status,'failed');
assert.equal(f.total(f.filter(week.rows,'','','RETURN','processed'),'amount'),25000000);
assert.equal(f.total(f.filter(week.rows,'','','OUT','processed'),'amount'),61300000);
assert.equal(f.total(week.rows,'assessed'),1000000);
assert.equal(f.total(week.rows,'collected'),900000);
assert.equal(f.filter(week.rows,'ref-014','partial','OUT','processed').length,1);
assert.equal(f.filter(week.rows,'ref-014','','RETURN','').length,0);
const day=f.report('2026-12-18','2026-12-18');
assert.equal(day.start,132000000);
assert.equal(day.end,week.end);
assert.equal(day.rows.length,7);
assert.equal(f.report('2026-11-01','2026-11-30').end,null);
assert.throws(()=>f.report('2026-12-15','2026-12-13'));
assert.throws(()=>f.csv([{...week.rows[0],id:'=invalid'}]));
assert.equal(f.csv(day.rows).trim().split('\r\n').length,8);
assert.ok(!f.csv(week.rows).includes('REF-'));
console.log('PASS FE-4G: totals, offsets, fees, duplicate events, empty period, partial evidence, pending/failed rows and CSV');
assert.equal(week.fees.paid,900000);
assert.equal(week.fees.pending,100000);
assert.equal(week.fees.refunded,null);
assert.equal(week.fees.verified,6);
assert.equal(day.fees.paid,null);
assert.equal(day.fees.pending,100000);
assert.equal(f.total(week.fees.days,"paid"),week.fees.paid);
assert.equal(f.fees([...week.rows,week.rows[0]]).paid,900000);
assert.equal(f.fees([{...week.rows[0],refunded:10000}]).refunded,10000);
assert.equal(f.fees([{...week.rows[0],collected:0}]).paid,0);
assert.equal(f.feeCsv(week.rows).trim().split("\r\n").length,8);
assert.ok(f.feeCsv(day.rows).includes("100000,100000,,100000,,PENDING"));
assert.ok(!f.feeCsv(week.rows).includes("REF-"));
console.log("PASS FE-4G fees: verified, pending, missing, zero, refunds, daily series and CSV");
for(const invalid of ["2026-02-30","2026-12-00","12/18/2026","",null])
  assert.throws(()=>f.report(invalid,"2026-12-31"));
const noReturns=week.rows.filter(row=>row.type!=="RETURN");
assert.deepEqual(f.fees(noReturns),week.fees);
assert.equal(f.feeCsv(noReturns),f.feeCsv(week.rows));
for(const bad of ["+test","=test","@test","-test","a\nb","a,b","\ttext",{},["text"]]){
  assert.throws(()=>f.csv([{...week.rows[0],room:bad}]));
  assert.throws(()=>f.feeCsv([{...week.rows[0],room:bad}]));
}
for(const exportRows of [f.csv,f.feeCsv]){
  const csv=exportRows(week.rows);
  assert.doesNotMatch(csv,/REF-|SAMPLE-|SELLER-|@|https?:|\+1 202/);
  assert.equal(csv,exportRows(week.rows.map(r=>({...r}))));
}
for(let i=12;i<=18;i++){
  const date='2026-12-'+i;
  const daily=f.report(date,date);
  assert.equal(daily.start+daily.incoming-daily.outgoing,daily.end);
  if(i<18)assert.equal(daily.end,f.report('2026-12-'+(i+1),'2026-12-18').start);
}
console.log('PASS FE-4G: refund independence, calendar, daily continuity and CSV restrictions');
