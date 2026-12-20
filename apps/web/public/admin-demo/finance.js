"use strict";
// Fixed, fictional VND examples only. There is deliberately no input adapter.
const demoFinance = (() => {
  const types = Object.freeze({IN:"Thu mẫu",OUT:"Chi người bán mẫu",RETURN:"Hoàn mẫu"});
  const stages = Object.freeze({confirmed:"Đã xác nhận",requested:"Đã yêu cầu",approved:"Đã duyệt",
    processed:"Đã xử lý",failed:"Thất bại"});
  const labels = Object.freeze({match:"Khớp",extra:"Thừa",short:"Thiếu",partial:"Khớp một phần",
    missing:"Thiếu nguồn",failed:"Thất bại",pending:"Đang chờ"});
  // id, December day, kind, stage, face value, quotation, assessed, collected, eligible.
  const fixtures = [
    [1,12,"IN","confirmed",11900000,100000,100000,100000,11900000],
    [2,12,"OUT","processed",8000000],
    [3,13,"IN","confirmed",17800000,200000,200000,200000,17800000],
    [4,13,"RETURN","processed",13000000],
    [5,14,"IN","confirmed",14900000,100000,100000,100000,14900000],
    [6,14,"OUT","processed",10000000],
    [7,15,"IN","confirmed",22800000,200000,200000,200000,22800000],
    [8,15,"OUT","processed",16000000],
    [9,16,"IN","confirmed",21800000,200000,200000,200000,21800000],
    [10,16,"OUT","processed",15000000],
    [11,17,"IN","confirmed",15900000,100000,100000,100000,0],
    [12,17,"RETURN","processed",12000000],
    [13,18,"IN","confirmed",18400000,100000,100000,null,0],
    [14,18,"OUT","processed",12300000],
    [15,18,"RETURN","requested",900000],
    [16,18,"OUT","approved",2100000],
    [17,18,"OUT","failed",600000],
    [18,18,"OUT","requested",1400000],
    [19,18,"RETURN","approved",700000]
  ];
  // Separate fixed source extracts. Positive = in, negative = out.
  const book=[12000000,-8000000,18000000,-13000000,15000000,-10000000,23000000,-16000000,
    22000000,-15000000,16000000,-12000000,18500000,-12300000];
  const external=[12000000,-8000000,18000000,-13000000,15100000,-10000000,22900000,-16000000,
    22000000,-15000000,16000000,-12000000,18500000,-12300000];
  const evidence=[12000000,-8000000,18000000,-13000000,15000000,-10000000,23000000,-16000000,
    null,-15000000,16000000,-12000000,18500000,-10000000];
  const opening=100000000;
  const code=n=>String(n).padStart(3,"0");
  const records=fixtures.map(([id,day,type,stage,amount,quoted,assessed,collected,eligible])=>{
    const i=id-1;
    const ledger=book[i]??null, provider=external[i]??null, proof=evidence[i]??null;
    const delta=ledger===null||provider===null?null:provider-ledger;
    const gap=proof===null||ledger===null?null:Math.abs(ledger)-Math.abs(proof);
    const status=stage==="failed"?"failed":["requested","approved"].includes(stage)?"pending":
      delta===null||gap===null?"missing":delta>0?"extra":delta<0?"short":gap>0?"partial":"match";
    return Object.freeze({id:"EV-"+code(id),date:"2026-12-"+day,room:"G-"+code(id),ref:"REF-"+code(id),
      journal:ledger===null?null:"J-"+code(id),proofId:proof===null?null:"S-"+code(id),
      type,stage,amount,quoted,assessed,collected,eligible,ledger,provider,proof,delta,gap,status});
  });
  function distinct(rows){
    const seen=new Map();
    for(const row of rows){
      if(seen.has(row.id)&&JSON.stringify(seen.get(row.id))!==JSON.stringify(row))
        throw Error("Conflicting demo event");
      seen.set(row.id,row);
    }
    return [...seen.values()];
  }
  const all=Object.freeze(distinct([...records,records[0]]));
  const total=(rows,field)=>rows.reduce((s,r)=>s+(r[field]??0),0);
  // No refund-of-fee evidence is supplied by this fixture. Principal returns are separate.
  function fees(rows){
    const entries=distinct(rows.filter(r=>r.type==="IN")).map(r=>({
      id:r.id,room:r.room,date:r.date,quoted:r.quoted,assessed:r.assessed,
      collected:r.collected,pending:r.collected==null?r.assessed:0,
      refunded:r.refunded??null
    }));
    const verified=entries.filter(r=>r.collected!=null);
    const days=[...new Set(entries.map(r=>r.date))].sort().map(date=>{
      const group=entries.filter(r=>r.date===date);
      return {date,paid:total(group,"collected"),pending:total(group,"pending")};
    });
    return {entries,days,verified:verified.length,assessed:total(entries,"assessed"),
      paid:verified.length?total(verified,"collected"):null,pending:total(entries,"pending"),
      refunded:entries.some(r=>r.refunded!=null)?total(entries,"refunded"):null};
  }
  function report(from,to){
    const valid=date=>typeof date==="string" && /^\d{4}-\d{2}-\d{2}$/.test(date)
      && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
    if(!valid(from)||!valid(to)||from>to)throw Error("Invalid period");
    const rows=all.filter(r=>r.date>=from&&r.date<=to);
    const start=opening+total(all.filter(r=>r.date<from),"ledger");
    const incoming=total(rows.filter(r=>r.ledger>0),"ledger");
    const outgoing=-total(rows.filter(r=>r.ledger<0),"ledger")||0;
    const extra=total(rows.filter(r=>r.delta>0),"delta");
    const short=-total(rows.filter(r=>r.delta<0),"delta")||0;
    const dates=[...new Set(rows.map(r=>r.date))];
    const daily=dates.map(date=>{
      const d=rows.filter(r=>r.date===date);
      return {day:date.slice(-2)+"/12",incoming:total(d.filter(r=>r.ledger>0),"ledger"),
        outgoing:-total(d.filter(r=>r.ledger<0),"ledger")||0};
    });
    return {rows,fees:fees(rows),start:rows.length?start:null,end:rows.length?start+incoming-outgoing:null,
      incoming,outgoing,extra,short,daily,net:extra-short,
      issues:rows.filter(r=>!["match","pending"].includes(r.status)).length};
  }
  function filter(rows,query,status,type,stage){
    const term=query.trim().toUpperCase();
    return rows.filter(r=>(!status||r.status===status)&&(!type||r.type===type)&&(!stage||r.stage===stage)
      &&[r.id,r.room,r.ref,r.journal,r.proofId].some(s=>s&&s.includes(term)));
  }
  function feeCsv(rows){
    const header="Ngay,Phong,Su_kien,Phi_bao_VND,Phi_tinh_VND,Phi_da_thu_VND,Phi_cho_xac_minh_VND,Phi_da_hoan_VND,Trang_thai";
    return encode(header,fees(rows).entries.map(e=>[e.date,e.room,e.id,e.quoted,e.assessed,
      e.collected,e.pending,e.refunded,e.collected==null?"PENDING":"VERIFIED"]));
  }
  function csv(rows){
    const header="Su_kien,Ngay,Phong,Loai,Trang_thai,Doi_chieu,Gia_tri_VND,So_VND,Nguon_VND,Bang_chung_VND,Lech_VND";
    return encode(header,rows.map(r=>[r.id,r.date,r.room,r.type,r.stage,r.status,r.amount,r.ledger,r.provider,r.proof,r.delta]));
  }
  function encode(header,lines){
    return [header,...lines.map(line=>line
      .map(value=>{
        if(value==null)return "";
        if(Number.isSafeInteger(value))return String(value);
        if(typeof value!=="string"||!/^[a-z0-9][a-z0-9_-]*$/i.test(value))throw Error("Invalid demo export");
        return value;
      }).join(","))].join("\r\n")+"\r\n";
  }
  return Object.freeze({report,filter,csv,fees,feeCsv,labels,types,stages,total,distinct});
})();
if(typeof module!=="undefined")module.exports=demoFinance;
