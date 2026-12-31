"use strict";
window.financeView=(()=>{
  const f=demoFinance, byId=id=>document.getElementById(id);
  const policy="Khi hai bên đồng ý hoàn tiền, người mua nhận lại giá trị giao dịch. nguoitrunggian giữ lại phí trung gian đã thu.";
  const fmt=x=>x==null?"Chưa có":money(x);
  const pairs=rows=>rows.map(([key,value])=>'<div class="line-item"><span>'+safe(key)+'</span><strong>'+safe(value)+'</strong></div>').join("");
  let from,to,audit;
  function reset(){from="2026-12-12";to="2026-12-18";audit=[];}
  reset();
  function record(action,count){
    if(byId('admin-shell').hidden)return;
    audit.unshift({at:new Date().toLocaleTimeString("vi-VN"),action,count});
    audit.length=Math.min(audit.length,50);
    if(byId("g-audit"))byId("g-audit").innerHTML=trail();
  }
  function trail(){
    return audit.map(e=>'<li>'+safe(e.at+' · '+e.action+' · '+e.count+' dòng')+'</li>').join("");
  }
  const paidText=fees=>fees.paid==null?"Chưa xác minh":money(fees.paid);
  function metrics(r,overview=false){
    const fees=overview?f.report("2026-12-12","2026-12-18").fees:r.fees;
    return '<div class="grid metrics g-kpis">'+
      metric("Số dư cuối kỳ",fmt(r.end),"Đầu kỳ · "+fmt(r.start),"₫")+
      metric("Tiền vào",money(r.incoming),"Theo sổ mẫu","↓")+
      metric("Tiền ra",money(r.outgoing),"Gồm chi và hoàn mẫu","↑")+
      metric("Phí trung gian đã thu",paidText(fees),
        (overview?"7 ngày · ":"")+fees.verified+"/"+fees.entries.length+" dòng xác nhận","")+
      metric("Chênh lệch ròng",money(r.net),r.issues+" dòng cần xem xét","±")+'</div>';
  }
  function feePanel(r){
    const v=r.fees;
    const max=Math.max(1,...v.days.map(d=>d.paid+d.pending));
    const bars=v.days.map(d=>'<div class="fee-line"><span>'+d.date.slice(-2)+'/12</span>'+
      '<div class="fee-track" aria-hidden="true"><i data-width="'+100*d.paid/max+'"></i><i data-width="'+100*d.pending/max+'"></i></div>'+
      '<b>'+(d.paid?money(d.paid):"")+(d.pending?'<em>'+(d.paid?" + ":"")+money(d.pending)+' chờ</em>':"")+'</b></div>').join("");
    const details=v.entries.map(e=>'<tr><th scope="row">'+e.room+'</th><td>'+e.date+'</td><td>'+money(e.assessed)+'</td><td>'+
      (e.collected==null?pill("Chờ xác minh","warning"):money(e.collected))+'</td><td>'+fmt(e.refunded)+'</td></tr>').join("");
    const overview=pairs([["Phí đã tính",money(v.assessed)],["Phí trung gian đã thu",paidText(v)],
      ["Phí chờ xác minh",money(v.pending)],["Phí đã hoàn",v.refunded==null?"Chưa có dữ liệu":money(v.refunded)]]);
    return '<section class="card section fee-panel"><div class="card-head"><div><h2>Doanh thu và phí trung gian</h2>'+
      '<p class="sub">Phí đã thu nằm trong tiền vào. Chưa xác định doanh thu kế toán hay lợi nhuận.</p></div>'+
      '<button id="fee-export" class="outline">Xuất CSV phí</button></div>'+
      '<div class="grid split"><div><div class="fee-key"><span>Đã thu</span><span>Chờ xác minh</span></div>'+bars+'</div>'+
      '<div class="fee-summary">'+overview+'</div></div>'+
      '<details id="fee-details"><summary>Phí theo phòng · '+v.entries.length+' dòng</summary>'+
      '<div class="table-wrap"><table><thead><tr><th>Phòng</th><th>Ngày</th><th>Đã tính</th><th>Đã thu</th><th>Đã hoàn</th></tr></thead>'+
      '<tbody>'+details+'</tbody></table></div></details>'+
      '<p class="sub">CSV phí gồm tất cả phòng có khoản thu trong kỳ. Ô trống là dữ liệu chưa xác nhận. '+policy+'</p></section>';
  }
  function breakdown(rows){
    const inflows=rows.filter(x=>x.type==="IN");
    const missing=inflows.filter(x=>x.collected===null).length;
    const value=(field)=>money(f.total(inflows,field));
    const fees=pairs([["Giá trị giao dịch",value("amount")],["Phí báo trước",value("quoted")],
      ["Phí đã tính",value("assessed")],["Phí thực thu đã biết",missing===inflows.length&&missing?"Chưa có":value("collected")],
      ["Nguồn xác nhận vào",value("provider")],["Đủ điều kiện chi mẫu",value("eligible")]]);
    return '<div class="grid section g-break">'+card("Thu và phí",missing?missing+" dòng thiếu bằng chứng thu phí.":"Theo hồ sơ thu trong kỳ",fees)+
      ["OUT","RETURN"].map(type=>{
        const group=rows.filter(x=>x.type===type);
        return card(f.types[type],"Theo trạng thái hiện tại, không cộng dồn bước",pairs([
          ...["requested","approved","processed","failed"].map(s=>[f.stages[s],money(f.total(group.filter(x=>x.stage===s),"amount"))]),
          ["Đã khớp đầy đủ",money(f.total(group.filter(x=>x.status==="match"),"amount"))],
          ["Còn thiếu khi khớp một phần",money(f.total(group.filter(x=>x.status==="partial"),"gap"))]
        ]));
      }).join("")+'</div>';
  }
  function choices(id,title,map){
    return '<label>'+title+select(id,[["","Tất cả"],...Object.entries(map)],"")+'</label>';
  }
  function page(){
    const r=f.report(from,to);
    const controls='<div class="toolbar g-period"><label for="period">Khoảng thời gian</label>'+
      select("period",[["day","Ngày 18/12"],["week","7 ngày"],["month","Tháng 12"],["custom","Tùy chọn"]],state.period)+
      '<label>Từ ngày <input type="date" id="g-from" value="'+from+'"></label><label>Đến ngày <input type="date" id="g-to" value="'+to+'"></label>'+
      '<button id="g-apply" class="outline">Áp dụng</button><span id="g-error" role="alert"></span></div>'+
      '<p class="sub">Kỳ đã áp dụng: '+from+' → '+to+' · Nguồn mẫu 12–18/12/2026 · Cập nhật 23:59 ngày 18/12/2026 (UTC+7). Chỉ tổng hợp ngày có dữ liệu.</p>';
    if(!r.rows.length)return controls+'<div class="card section">Không có dữ liệu trong kỳ này. Chọn lại khoảng thời gian.</div>';
    const chart=card("Dòng tiền trong kỳ","Theo sổ mẫu · VND",drawChart(r.daily,"incoming","outgoing"),legend());
    const issues=card("Cần đối chiếu","Chênh lệch = nguồn xác nhận − sổ, theo dấu tiền vào và ra.",pairs([
      ["Thừa",money(r.extra)],["Thiếu",money(r.short)],["Thiếu bằng chứng",r.rows.filter(x=>x.status==="missing").length+" dòng"],
      ["Chi và hoàn đã khớp đủ",money(f.total(r.rows.filter(x=>x.status==="match"&&x.ledger<0),"amount"))],["Khớp một phần",r.rows.filter(x=>x.status==="partial").length+" dòng"],["Thất bại",r.rows.filter(x=>x.status==="failed").length+" dòng"]])+
      '<p class="finance-note">Chênh lệch ròng bằng 0 vẫn có thể có khoản thừa và thiếu bù nhau.</p>');
    const tools='<div class="toolbar g-tools"><label>Tìm mã<input id="g-search" type="search" placeholder="Phòng, REF, sự kiện, sổ"></label>'+
      choices("g-type","Loại",f.types)+choices("g-stage","Trạng thái",f.stages)+choices("g-status","Đối chiếu",f.labels)+
      '<button class="outline" id="g-reset">Xóa lọc</button></div><div id="g-results"></div>';
    return controls+'<div class="section">'+metrics(r)+'</div>'+feePanel(r)+'<div class="section grid split">'+chart+issues+'</div>'+
      breakdown(r.rows)+'<div class="section">'+card("Chi tiết đối soát","Bộ lọc bên dưới chỉ áp dụng cho danh sách và CSV. Thẻ tổng hợp giữ nguyên theo kỳ.",tools,
      '<button class="outline" id="g-export">Xuất CSV mẫu</button>')+'</div>'+
      '<details class="card section"><summary>Nhật ký xem và xuất · 50 lượt gần nhất trong phiên</summary><ol id="g-audit">'+trail()+'</ol></details>';
  }
  function mount(){
    const r=f.report(from,to);
    for(const id of ["g-from","g-to"])byId(id).oninput=()=>{
      byId("period").value="custom";
      byId("g-error").textContent="Chọn Áp dụng để cập nhật báo cáo.";
    };
    byId("period").onchange=e=>{
      const value=e.target.value;
      if(value==="custom"){byId("g-from").focus();return;}
      state.period=value;
      from="2026-12-"+({day:"18",week:"12",month:"01"})[value];
      to=value==="month"?"2026-12-31":"2026-12-18";
      render();
    };
    byId("g-apply").onclick=()=>{
      const a=byId("g-from").value,b=byId("g-to").value;
      if(![a,b].every(x=>/^\d{4}-\d{2}-\d{2}$/.test(x))||a>b){
        byId("g-error").textContent="Ngày không hợp lệ. Kết quả trước vẫn được giữ.";return;
      }
      from=a;to=b;state.period="custom";render();
    };
    record("Mở báo cáo",r.rows.length);
    if(!r.rows.length)return;
    byId("fee-export").onclick=()=>{
      if(byId("admin-shell").hidden)return;
      const url=URL.createObjectURL(new Blob(["\uFEFF",f.feeCsv(r.rows)],{type:"text/csv;charset=utf-8"}));
      const a=nodeLink(url);
      a.download="nguoitrunggian-phi-"+from+"-"+to+".csv";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      record("Yêu cầu xuất CSV phí",r.fees.entries.length);
    };
    byId("fee-details").ontoggle=event=>{
      if(event.target.open)record("Xem phí theo phòng",r.fees.entries.length);
    };
    document.querySelectorAll(".fee-track i").forEach(i=>{i.style.width=i.dataset.width+"%";});
    const inputs=["g-search","g-status","g-type","g-stage"].map(byId);
    const filtered=()=>f.filter(r.rows,...inputs.map(x=>x.value));
    function refresh(){
      const list=filtered();
      byId("g-export").disabled=!list.length;
      const received=f.total(list.filter(x=>x.ledger>0),"ledger");
      const spent=Math.abs(f.total(list.filter(x=>x.ledger<0),"ledger"));
      byId("g-results").innerHTML='<p class="sub">'+list.length+'/'+r.rows.length+' dòng · Vào '+money(received)+' · Ra '+money(spent)+'</p>'+
        (list.length?list.map(x=>'<details class="g-row"><summary><span><b>'+x.room+'</b> · '+x.ref+'<small>'+x.date+' · '+f.types[x.type]+'</small></span>'+
          '<span>'+money(x.amount)+'<small>'+f.stages[x.stage]+'</small></span>'+
          pill(f.labels[x.status],x.status==="match"?"success":x.status==="pending"?"info":"warning")+'</summary>'+
          '<div class="g-proof">'+pairs([["Sự kiện",x.id],["Sổ · "+(x.journal||"—"),fmt(x.ledger)],["Nguồn · "+x.ref,fmt(x.provider)],
            ["Bằng chứng · "+(x.proofId||"—"),fmt(x.proof)],["Lệch nguồn so với sổ",fmt(x.delta)],
            ...(x.status==="partial"?[["Còn thiếu",fmt(x.gap)]]:[]),
            ...(x.type==="IN"?[["Phí đã báo",fmt(x.quoted)],["Phí đã tính",fmt(x.assessed)],["Phí thực thu",fmt(x.collected)],["Đủ điều kiện chi mẫu",fmt(x.eligible)]]:[])])+
          '<p class="sub">'+(x.status==="match"?"Đã khớp ba nguồn":x.status==="pending"?"Chưa có bút toán":"Hồ sơ mở · CASE-"+x.id)+
          ' · '+x.date+' · '+x.id+' → '+f.stages[x.stage]+' → '+f.labels[x.status]+'</p></div></details>').join(""):'<p>Không có dòng phù hợp.</p>');
      byId("g-results").querySelectorAll("details").forEach((entry,i)=>{
        entry.ontoggle=()=>{if(entry.open)record("Xem "+list[i].id,1);};
      });
    }
    inputs.forEach(input=>input.oninput=refresh);
    byId("g-reset").onclick=()=>{inputs.forEach(input=>input.value="");refresh();};
    byId("g-export").onclick=()=>{
      const rows=filtered();
      if(!rows.length||byId("admin-shell").hidden)return;
      const url=URL.createObjectURL(new Blob(["\uFEFF",f.csv(rows)],{type:"text/csv;charset=utf-8"}));
      const link=nodeLink(url);
      link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
      record("Yêu cầu xuất CSV",rows.length);
    };
    refresh();
  }
  function nodeLink(url){
    const a=document.createElement("a");
    a.href=url;a.download="nguoitrunggian-demo-"+from+"-"+to+".csv";
    return a;
  }
  function summary(){
    const r=f.report(from,to);
    return '<div class="section">'+card("Đối soát dòng tiền mẫu",from+" → "+to+" · Dữ liệu giới hạn trong 12–18/12/2026",
      r.rows.length?pairs([["Tiền vào",money(r.incoming)],["Tiền ra",money(r.outgoing)],["Số dư cuối kỳ",fmt(r.end)],
        ["Phí trung gian đã thu",paidText(r.fees)],["Phí chờ xác minh",money(r.fees.pending)],
        ["Phí đã hoàn",fmt(r.fees.refunded)],["Quy tắc hoàn tiền",policy],["Thừa / thiếu",money(r.extra)+" / "+money(r.short)],["Cần xem xét",r.issues+" dòng"]]):"<p>Không có dữ liệu trong kỳ.</p>",
      '<button class="outline" id="g-open">Xem dòng tiền</button>')+'</div>';
  }
  function printed(){record("Yêu cầu in báo cáo",f.report(from,to).rows.length);}
  return {page,mount,reset,metrics,summary,printed};
})();
