"use strict";
// Isolated sample data only. No app imports, API calls, telemetry or storage.
const days = [
  {day:"12/12",incoming:12000000,outgoing:8000000,visits:2110,requests:17800},
  {day:"13/12",incoming:18000000,outgoing:13000000,visits:2490,requests:19300},
  {day:"14/12",incoming:15000000,outgoing:10000000,visits:2222,requests:18400},
  {day:"15/12",incoming:23000000,outgoing:16000000,visits:3010,requests:24900},
  {day:"16/12",incoming:22000000,outgoing:15000000,visits:2750,requests:21800},
  {day:"17/12",incoming:16000000,outgoing:12000000,visits:2620,requests:20800},
  {day:"18/12",incoming:18500000,outgoing:12300000,visits:2845,requests:23200},
];
const hours = [{day:"00h",count:15},{day:"04h",count:8},{day:"08h",count:72},{day:"12h",count:105},{day:"16h",count:88},{day:"20h",count:157},{day:"22h",count:128}];
const rooms = [
  {id:"DEMO-001",kind:"Hoàn tiền",state:"Chờ xử lý",amount:4500000,time:"18/12 · 21:48"},
  {id:"DEMO-002",kind:"Hoàn tất",state:"Đã hoàn tất",amount:6500000,time:"18/12 · 21:31"},
  {id:"DEMO-003",kind:"Hoàn tiền",state:"Cần xem xét",amount:1800000,time:"18/12 · 21:12"},
  {id:"DEMO-004",kind:"Hoàn tất",state:"Chờ xử lý",amount:9000000,time:"18/12 · 20:55"},
  {id:"DEMO-005",kind:"Hoàn tiền",state:"Đã hoàn tất",amount:3000000,time:"18/12 · 20:14"},
  {id:"DEMO-006",kind:"Hoàn tất",state:"Chờ xử lý",amount:7200000,time:"18/12 · 19:42"},
];
const disputes = [
  {id:"ROOM-D01",record:"DEMO-003",buyer:"Người mua mẫu A",seller:"Người bán mẫu A",subject:"Hai bên chưa thống nhất kết quả",terms:"Hai bên xem xét kết quả bàn giao theo mô tả mẫu.",timeline:[
    ["21:00","Hệ thống","Phòng mẫu được tạo."],["21:05","Người mua mẫu A","Tôi cần làm rõ nội dung bàn giao."],["21:09","Người bán mẫu A","Tôi đã gửi mô tả để đối chiếu."],["21:12","Hệ thống","Chuyển sang trạng thái cần xem xét."]]},
  {id:"ROOM-D02",record:null,buyer:"Người mua mẫu B",seller:"Người bán mẫu B",subject:"Cần làm rõ điều khoản",terms:"Hai bên cùng xem lại phạm vi công việc mẫu.",timeline:[
    ["20:00","Hệ thống","Phòng mẫu được tạo."],["20:15","Người bán mẫu B","Tôi muốn làm rõ điều khoản."],["20:20","Người mua mẫu B","Tôi sẽ kiểm tra lại nội dung."]]}
];
const reviewTemplates=["Đã đọc điều khoản mẫu.","Cần làm rõ nội dung bàn giao.","Đã đối chiếu lịch sử trao đổi mẫu."];
const reviewByRoom = new Map();
const events = [
  {id:"EV-DEMO-01",time:"21:48:22",kind:"Security",level:"Cảnh báo",source:"192.0.2.xxx",message:"Nhiều lần thử mã phòng không hợp lệ",result:"Giới hạn yêu cầu (giả lập)"},
  {id:"EV-DEMO-02",time:"21:43:10",kind:"Access",level:"Thông tin",source:"198.51.100.xxx",message:"Truy cập trang hướng dẫn",result:"200"},
  {id:"EV-DEMO-03",time:"21:40:05",kind:"Security",level:"Cao",source:"203.0.113.xxx",message:"Truy cập ngoài quyền được mô phỏng",result:"403"},
  {id:"EV-DEMO-04",time:"21:35:20",kind:"Audit",level:"Thông tin",source:"—",message:"Xem hồ sơ DEMO-002",result:"Chỉ đọc"},
  {id:"EV-DEMO-05",time:"21:29:44",kind:"Integrity",level:"Cảnh báo",source:"—",message:"Mẫu dữ liệu kiểm tra không khớp",result:"Từ chối (giả lập)"},
  {id:"EV-DEMO-06",time:"21:23:08",kind:"Application",level:"Thông tin",source:"—",message:"Kiểm tra trạng thái dịch vụ giả lập",result:"OK"},
  {id:"EV-DEMO-07",time:"21:17:09",kind:"Access",level:"Thông tin",source:"192.0.2.xxx",message:"Đọc trang chủ mẫu",result:"200"},
  {id:"EV-DEMO-08",time:"21:05:37",kind:"Database",level:"Thông tin",source:"—",message:"Bài kiểm tra database giả lập",result:"PASS"},
];
const services = [
  {name:"Web",state:"Mẫu ổn định",value:"42 ms"},
  {name:"API",state:"Mẫu ổn định",value:"78 ms"},
  {name:"PostgreSQL",state:"Mẫu ổn định",value:"12 ms"},
  {name:"Worker",state:"Mẫu chờ",value:"0 công việc"},
];
const labels = {report:"Báo cáo phiên mẫu",overview:"Tổng quan",transactions:"Quản lý giao dịch",disputes:"Phòng tranh chấp",finance:"Quản lý dòng tiền",traffic:"Lưu lượng người dùng",security:"Security / SOC",logs:"Nhật ký hệ thống",health:"System Health"};
const money = n => n.toLocaleString("vi-VN") + " ₫";
const number = n => n.toLocaleString("vi-VN");
const safe = v => String(v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const sum = (items,key)=>items.reduce((acc,row)=>acc+row[key],0);
const actual = 100000000+sum(days,"incoming")-sum(days,"outgoing");
const expected = 138200000; // Fixed expected value for one synthetic scenario; not a reconciler.
const state = {page:"overview",period:"week",query:"",roomKind:"all",roomState:"all",disputeId:null,logKind:"all",logLevel:"all"};
const workspace = document.getElementById("workspace");
const dialog = document.getElementById("detail-dialog");
const pill = (v,tone="")=>'<span class="pill '+tone+'">'+safe(v)+'</span>';
const tone = v => ({ "Đã hoàn tất":"success","Chờ xử lý":"warning","Cần xem xét":"danger","Thông tin":"info","Cảnh báo":"warning","Cao":"danger"}[v]||"");
function metric(label,value,note,icon="") {
  return '<article class="card"><div class="metric-label">'+safe(label)+'<span aria-hidden="true">'+safe(icon)+'</span></div><strong class="metric-value">'+safe(value)+'</strong><p class="sub">'+safe(note)+'</p></article>';
}
function card(title,desc,content,extra="") {
  return '<section class="card"><div class="card-head"><div><h2>'+safe(title)+'</h2><p class="sub">'+safe(desc)+'</p></div>'+extra+'</div>'+content+'</section>';
}
function drawChart(rows,key1,key2=null) {
  const max=Math.max(1,...rows.flatMap(r=>key2?[r[key1],r[key2]]:[r[key1]]));
  const bars=rows.map(r=>'<div class="chart-col"><div class="bar-group"><div aria-hidden="true" class="bar" data-height="'+(r[key1]/max*100)+'" title="'+number(r[key1])+'"></div>'+(key2?'<div aria-hidden="true" class="bar out" data-height="'+(r[key2]/max*100)+'" title="'+number(r[key2])+'"></div>':"")+'</div><span class="chart-label">'+safe(r.day)+'</span></div>').join("");
  const chartText=rows.map(r=>r.day+": "+number(r[key1])+(key2?" / "+number(r[key2]):"")).join("; ");
  return '<div class="chart-scale" aria-hidden="true">Mốc cao nhất: '+number(max)+'</div><div class="chart" role="img" aria-label="'+safe(chartText)+'">'+bars+'</div>';
}
function legend(){return '<div class="legend"><span><i></i>Tiền vào</span><span><i class="out"></i>Tiền ra</span></div>';}
function alerts(){return events.filter(e=>e.level!=="Thông tin");}
function alertList(list=alerts()){
  return '<div class="list">'+list.map(e=>'<div class="line-item"><div><strong>'+safe(e.message)+'</strong><span class="sub">'+safe(e.time)+' · '+safe(e.kind)+'</span></div>'+pill(e.level,tone(e.level))+'</div>').join("")+'</div>';
}
function statusMetrics(){
  return '<div class="grid three">'+["Chờ xử lý","Đã hoàn tất","Cần xem xét"].map(s=>metric(s,number(rooms.filter(r=>r.state===s).length),"Hồ sơ mẫu")).join("")+'</div>';
}
function compactStatus(){return '<div class="list">'+["Chờ xử lý","Đã hoàn tất","Cần xem xét"].map(s=>'<div class="line-item"><span>'+pill(s,tone(s))+'</span><strong class="mono">'+number(rooms.filter(r=>r.state===s).length)+' hồ sơ</strong></div>').join("")+'</div>';}
function trafficMetrics(){
  return '<div class="grid three">'+metric("Phiên hoạt động","128","Mẫu tại 22h","⌁")+metric("Lượt truy cập hôm nay",number(days.at(-1).visits),"Mẫu ngày 18/12","◫")+metric("API request hôm nay",number(days.at(-1).requests),"Đếm trong dữ liệu mẫu","≡")+'</div>';
}
function flowMetrics(rows){
  return '<div class="grid metrics">'+metric("Số dư hiện tại",money(actual),"Số dư mẫu cuối kỳ","₫")+metric("Tiền vào",money(sum(rows,"incoming")),"Trong khoảng đã chọn","↓")+metric("Tiền ra",money(sum(rows,"outgoing")),"Trong khoảng đã chọn","↑")+metric("Chênh lệch đối soát",money(actual-expected),"Đối chiếu hai số mẫu","=")+'</div>';
}
function roomTable(list){
  return '<div class="table-wrap"><table><thead><tr><th>Mã hồ sơ</th><th>Loại</th><th>Giá trị mẫu</th><th>Trạng thái</th><th>Cập nhật</th><th>Chi tiết</th></tr></thead><tbody>'+
    (list.length?list.map(r=>'<tr><td class="mono">'+safe(r.id)+'</td><td>'+safe(r.kind)+'</td><td class="amount">'+money(r.amount)+'</td><td>'+pill(r.state,tone(r.state))+'</td><td>'+safe(r.time)+'</td><td><button class="outline" data-detail="'+safe(r.id)+'" aria-label="Xem '+safe(r.id)+'">Xem</button>'+disputeLink(r.id)+'</td></tr>').join(""):'<tr><td colspan="6" class="empty">Không có hồ sơ phù hợp.</td></tr>')+'</tbody></table></div>';
}
function disputeLink(record){
  const room=disputes.find(d=>d.record===record);
  return room?' <button class="outline dispute-link" data-join-dispute="'+safe(room.id)+'">Vào phòng tranh chấp</button>':"";
}
const reviewHistory = new Map();
const reviewFilters = {query:"", priority:"all", progress:"all"};
const priorities = {"ROOM-D01":"Cao", "ROOM-D02":"Thường"};
function resetReview(){
  reviewHistory.clear();
  reviewByRoom.clear();
  Object.assign(reviewFilters,{query:"", priority:"all", progress:"all"});
}
function reviewStatus(id){
  const history=reviewHistory.get(id);
  return !history?"Chưa xem":history.includes("Đã xem xét")?"Đã xem xét":"Đang xem xét";
}
function reviewQueue(){
  const options = values => [["all","Tất cả"],...values.map(v=>[v,v])];
  const controls = '<div class="toolbar"><label for="dispute-search">Tìm phòng</label>'+
    '<input id="dispute-search" type="search" placeholder="Mã phòng, hồ sơ, nội dung" value="'+safe(reviewFilters.query)+'">'+
    '<label for="priority">Ưu tiên</label>'+select("priority",options(["Cao","Thường"]),reviewFilters.priority)+
    '<label for="progress">Tiến độ xem</label>'+select("progress",options(["Chưa xem","Đang xem xét","Đã xem xét"]),reviewFilters.progress)+
    '<button class="outline" id="clear-review">Xóa bộ lọc</button></div>';
  return card("Danh sách phòng tranh chấp","Tiến độ xem chỉ lưu trong phiên mẫu.",controls+'<div id="dispute-results"></div>');
}
function filterDisputes(){
  const target=document.getElementById("dispute-results");
  if(!target)return;
  const {priority,progress,query}=reviewFilters;
  const filtered=disputes.filter(d=>
    (priority==="all"||priorities[d.id]===priority)&&
    (progress==="all"||reviewStatus(d.id)===progress)&&
    [d.id,d.record,d.subject].join(" ").toLocaleLowerCase("vi").includes(query.trim().toLocaleLowerCase("vi")));
  target.innerHTML='<p class="sub">'+filtered.length+' / '+disputes.length+' phòng</p>'+
    (filtered.length?filtered.map(d=>'<article class="review-row"><div><strong class="mono">'+safe(d.id)+'</strong> '+
      pill("Ưu tiên "+priorities[d.id],priorities[d.id]==="Cao"?"danger":"info")+
      '<p>'+safe(d.subject)+'</p><span class="sub">'+safe(d.record||"Hồ sơ độc lập")+'</span></div>'+
      pill(reviewStatus(d.id),reviewStatus(d.id)==="Đã xem xét"?"success":"")+
      '<button class="outline" data-join-dispute="'+safe(d.id)+'" aria-label="Tham gia '+safe(d.id)+'">Tham gia phòng</button></article>').join(""):
      '<p class="empty">Không có phòng phù hợp.</p>');
}
function reviewTrail(id){
  const done=reviewStatus(id)==="Đã xem xét";
  return card("Lịch sử xem xét", "Chỉ ghi nhận thao tác trong bản mẫu. Kết quả tranh chấp giữ nguyên.",
    '<ol class="review-trail">'+(reviewHistory.get(id)||[]).map(v=>'<li>'+safe(v)+'</li>').join("")+'</ol>'+
    (done?pill("Đã xem xét","success"):'<button class="outline" id="finish-review">Đánh dấu đã xem xét</button>'));
}
function reportPage(){
  const statuses=["Chưa xem","Đang xem xét","Đã xem xét"];
  const summary=statuses.map(s=>metric(s,number(disputes.filter(d=>reviewStatus(d.id)===s).length),"Phòng mẫu")).join("");
  const rows=disputes.map(d=>'<div class="review-row"><strong>'+safe(d.id)+'</strong>'+pill(reviewStatus(d.id))+
    '<span>'+number((reviewByRoom.get(d.id)||[]).length)+' ghi chú</span></div>').join("");
  const counts=["Cao","Cảnh báo","Thông tin"].map(s=>'<div class="line-item">'+pill(s,tone(s))+
    '<strong>'+events.filter(e=>e.level===s).length+' sự kiện</strong></div>').join("");
  return '<div class="grid three">'+summary+'</div><div class="section grid split">'+
    card("Xem xét tranh chấp","Phiên hiện tại · ẩn nội dung ghi chú",rows)+
    card("Mức độ sự kiện","Nhật ký mẫu ngày 18/12/2026",counts)+'</div>'+
    '<div class="section"><button class="outline" id="print-report">In hoặc lưu PDF</button></div>';
}

// Public fictional numbers only. Never populate static assets with real contacts.
const demoPhones = {
  "ROOM-D01": {Buyer:"+1 202 555 0101", Seller:"+1 202 555 0102"},
  "ROOM-D02": {Buyer:"+1 202 555 0103", Seller:"+1 202 555 0104"}
};
const maskedPhone = "••• ••• ••••";
function phoneControl(role){
  if(role!=="Buyer" && role!=="Seller")return "";
  const label=role==="Buyer"?"người mua":"người bán";
  return '<div class="sample-contact"><div><span class="sub">SĐT mẫu</span>'+
    '<span class="mono phone-value" aria-live="polite">'+maskedPhone+'</span></div>'+
    '<button type="button" class="outline" data-phone="'+role+'" aria-label="Hiện số '+label+'">Hiện số</button></div>';
}
function displayPhone(button,show){
  const role=button.dataset.phone;
  const value=demoPhones[state.disputeId]?.[role];
  const action=show&&value?"Ẩn số":"Hiện số";
  button.closest(".sample-contact").querySelector(".phone-value").textContent=show&&value?value:maskedPhone;
  button.textContent=action;
  button.setAttribute("aria-label",action+(role==="Buyer"?" người mua":" người bán"));
}
function maskContacts(){
  workspace.querySelectorAll("[data-phone]").forEach(button=>displayPhone(button,false));
}
window.addEventListener("pagehide",maskContacts);
document.addEventListener("visibilitychange",()=>{if(document.hidden)maskContacts();});
function disputesPage(){
  const room=disputes.find(d=>d.id===state.disputeId);
  if(!room) return reviewQueue();
  const notes=reviewByRoom.get(room.id)||[];
  return '<div class="dispute-head"><div><h2>Phòng '+safe(room.id)+'</h2><p class="sub">'+safe(room.subject)+'</p></div><button class="outline" data-leave-dispute>Rời phòng mẫu</button></div>'+
    '<div class="dispute-participants">'+[[room.buyer,"Buyer"],[room.seller,"Seller"],["Admin mẫu","Người thứ ba · chỉ quan sát"]].map(([name,role])=>'<div class="participant"><strong>'+safe(name)+'</strong><span class="sub">'+safe(role)+'</span>'+phoneControl(role)+'</div>').join("")+'</div>'+
    '<div class="section grid split">'+card("Lịch sử trao đổi","Dữ liệu mẫu · chỉ đọc",'<div class="dispute-timeline">'+room.timeline.map(([time,actor,message])=>'<article class="timeline-entry"><div><strong>'+safe(actor)+'</strong><span class="sub">'+safe(time)+'</span></div><p>'+safe(message)+'</p></article>').join("")+'</div>')+
    '<div class="dispute-side">'+reviewTrail(room.id)+card("Điều khoản mẫu","Nội dung đã có trong phòng",'<p>'+safe(room.terms)+'</p>')+
    card("Ghi chú xem xét nội bộ","Chỉ tồn tại trong phiên demo, không gửi cho hai bên",'<div class="review-notes">'+(notes.length?notes.map(note=>'<p class="review-note">'+safe(note)+'</p>').join(""):'<p class="sub">Chưa có ghi chú.</p>')+'</div><label for="review-template">Chọn ghi chú mẫu</label>'+select("review-template",reviewTemplates.map((note,i)=>[String(i),note]),"0")+'<button class="outline" data-add-review>Thêm ghi chú mẫu</button>')+'</div></div>'+
    '<p class="finance-note">Admin là người quan sát thứ ba, không chiếm vị trí Buyer/Seller, không gửi tin nhắn hoặc sửa điều khoản hay kết quả của hai bên.</p>';
}
function logTable(list){
  return '<div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>Loại</th><th>Mức độ</th><th>IP mẫu đã che</th><th>Sự kiện</th><th>Kết quả</th></tr></thead><tbody>'+
    (list.length?list.map(e=>'<tr><td class="mono">'+safe(e.time)+'</td><td>'+safe(e.kind)+'</td><td>'+pill(e.level,tone(e.level))+'</td><td class="mono">'+safe(e.source)+'</td><td class="wrap">'+safe(e.message)+'</td><td>'+safe(e.result)+'</td></tr>').join(""):'<tr><td colspan="6" class="empty">Không có nhật ký phù hợp.</td></tr>')+'</tbody></table></div>';
}
function option(value,label,selected){return '<option value="'+safe(value)+'"'+(value===selected?" selected":"")+'>'+safe(label)+'</option>';}
function select(id,items,value){return '<select id="'+id+'">'+items.map(item=>option(item[0],item[1],value)).join("")+'</select>';}
function financePage(){
  const rows=state.period==="day"?days.slice(-1):days;
  return '<div class="toolbar"><label for="period">Khoảng thời gian</label>'+select("period",[["week","7 ngày"],["day","Hôm nay"]],state.period)+'</div>'+
    flowMetrics(rows)+'<div class="section grid split">'+card("Dòng tiền theo ngày","Đơn vị: VNĐ · dữ liệu minh họa",drawChart(rows,"incoming","outgoing"),legend())+
    card("Số liệu bổ sung","Giá trị hồ sơ mẫu, không phải số dư khả dụng",'<div class="list">'+[
      ["Giá trị hồ sơ đang chờ",money(sum(rooms.filter(r=>r.state==="Chờ xử lý"),"amount"))],
      ["Giá trị hồ sơ cần xem xét",money(sum(rooms.filter(r=>r.state==="Cần xem xét"),"amount"))],
      ["Số dư đầu kỳ mẫu",money(100000000)],
      ["Số dư kỳ vọng mẫu",money(expected)]
    ].map(([k,v])=>'<div class="line-item"><span>'+safe(k)+'</span><strong>'+safe(v)+'</strong></div>').join("")+'</div>')+'</div><p class="finance-note">Các giá trị chỉ phục vụ minh họa UI; không đọc sổ cái, ngân hàng hoặc tài khoản thật. Chênh lệch bằng 0 là một kịch bản mẫu, không phải kết quả đối soát thực tế.</p>';
}
function overviewPage(){
  return flowMetrics(days.slice(-1))+'<div class="section grid split">'+card("Dòng tiền 7 ngày","Dữ liệu cố định · VNĐ",drawChart(days,"incoming","outgoing"),legend())+card("Cảnh báo SOC",alerts().length+" sự kiện giả lập",alertList())+'</div>'+
    '<div class="section">'+trafficMetrics()+'</div><div class="section grid split">'+card("Phiên hoạt động theo giờ","Mẫu trong ngày 18/12",drawChart(hours,"count"))+card("Tình trạng hồ sơ","Tổng số bản ghi trong bộ dữ liệu",compactStatus())+'</div>'+
    '<div class="section">'+card("Hồ sơ gần đây","Chỉ xem hồ sơ mẫu",roomTable(rooms.slice(0,4)))+'</div>';
}
function roomPage(){
  return statusMetrics()+'<div class="section">'+card("Danh sách hồ sơ","Tìm theo mã, loại hoặc trạng thái",
    '<div class="toolbar"><label for="room-search">Tìm kiếm</label><input id="room-search" type="search" placeholder="Ví dụ DEMO-001"><label for="room-kind">Loại</label>'+select("room-kind",[["all","Tất cả"],["Hoàn tiền","Hoàn tiền"],["Hoàn tất","Hoàn tất"]],state.roomKind)+
    '<label for="room-status">Trạng thái</label>'+select("room-status",[["all","Tất cả"],["Chờ xử lý","Chờ xử lý"],["Đã hoàn tất","Đã hoàn tất"],["Cần xem xét","Cần xem xét"]],state.roomState)+'</div><div id="room-results"></div>')+'</div>';
}
function trafficPage(){
  return trafficMetrics()+'<div class="section grid split">'+card("Lượt truy cập 7 ngày","Tổng số lượt mẫu theo ngày",drawChart(days,"visits"))+card("Phiên hoạt động theo giờ","Lượng phiên mẫu",drawChart(hours,"count"))+'</div>'+
    '<div class="section">'+card("Nhóm IP minh họa","Địa chỉ dành cho tài liệu, đã che phần cuối",'<div class="table-wrap"><table><thead><tr><th>Nhóm IP mẫu</th><th>Yêu cầu mẫu</th><th>Ghi chú</th></tr></thead><tbody><tr><td class="mono">192.0.2.xxx</td><td>120</td><td>Nhóm minh họa A</td></tr><tr><td class="mono">198.51.100.xxx</td><td>85</td><td>Nhóm minh họa B</td></tr><tr><td class="mono">203.0.113.xxx</td><td>41</td><td>Nhóm minh họa C</td></tr></tbody></table></div>')+'</div>';
}
function securityPage(){
  return '<div class="grid three">'+metric("Cảnh báo",number(alerts().length),"Tổng sự kiện mẫu")+metric("Mức cao",number(alerts().filter(e=>e.level==="Cao").length),"Không phải sự cố thực tế")+metric("Theo dõi trực tiếp","Tắt","Không có thu thập hoặc gửi dữ liệu")+'</div><div class="section">'+card("Hàng đợi cảnh báo","Không tự động kết luận người dùng là kẻ tấn công",logTable(alerts()))+'</div>';
}
function logsPage(){
  return card("Nhật ký minh họa","Chỉ đọc sự kiện cố định; không ghi lại hoạt động người dùng thực tế",
    '<div class="toolbar"><label for="log-kind">Loại nhật ký</label>'+select("log-kind",[["all","Tất cả"],...Array.from(new Set(events.map(e=>e.kind)),v=>[v,v])],state.logKind)+'<label for="log-level">Mức độ</label>'+select("log-level",[["all","Tất cả"],["Thông tin","Thông tin"],["Cảnh báo","Cảnh báo"],["Cao","Cao"]],state.logLevel)+'</div><div id="log-results"></div>');
}
function healthPage(){
  return '<div class="grid metrics">'+services.map(s=>metric(s.name,s.value,s.state,"+")).join("")+'</div><div class="section">'+card("Trạng thái dịch vụ mẫu","Không gửi request kiểm tra sức khỏe",
    '<div class="list">'+services.map(s=>'<div class="line-item"><div><strong><span class="health-icon"></span>'+safe(s.name)+'</strong><span class="sub">'+safe(s.state)+'</span></div><span class="mono">'+safe(s.value)+'</span></div>').join("")+'</div>')+'</div>';
}
function filterRooms(){
  const q=state.query.trim().toLocaleLowerCase("vi");
  const results=rooms.filter(r=>(state.roomKind==="all"||r.kind===state.roomKind)&&(state.roomState==="all"||r.state===state.roomState)&&[r.id,r.kind,r.state].join(" ").toLocaleLowerCase("vi").includes(q));
  const node=document.getElementById("room-results"); if(node)node.innerHTML=roomTable(results);
}
function filterLogs(){
  const results=events.filter(e=>(state.logKind==="all"||e.kind===state.logKind)&&(state.logLevel==="all"||e.level===state.logLevel));
  const node=document.getElementById("log-results"); if(node)node.innerHTML=logTable(results);
}
function render(){
  document.getElementById("page-title").textContent=labels[state.page];
  document.querySelectorAll("[data-page]").forEach(b=>b.dataset.page===state.page?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  workspace.innerHTML=({report:reportPage,overview:overviewPage,transactions:roomPage,disputes:disputesPage,finance:financePage,traffic:trafficPage,security:securityPage,logs:logsPage,health:healthPage})[state.page]();
  workspace.querySelectorAll("[data-height]").forEach(b=>{b.style.height=Math.max(0,Math.min(100,Number(b.dataset.height)))+"%";});
  if(state.page==="transactions"){document.getElementById("room-search").value=state.query;filterRooms();}
  if(state.page==="logs")filterLogs();
  if(state.page==="disputes")filterDisputes();
}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>{state.page=b.dataset.page;state.disputeId=null;render();}));
workspace.addEventListener("input",e=>{if(e.target.id==="dispute-search"){reviewFilters.query=e.target.value;filterDisputes();}
  if(e.target.id==="room-search"){state.query=e.target.value;filterRooms();}});
workspace.addEventListener("change",e=>{
  const {id,value}=e.target;
  if(id==="priority"||id==="progress"){reviewFilters[id]=value;filterDisputes();}
  if(id==="period"){state.period=value;render();}
  if(id==="room-kind"){state.roomKind=value;filterRooms();}
  if(id==="room-status"){state.roomState=value;filterRooms();}
  if(id==="log-kind"){state.logKind=value;filterLogs();}
  if(id==="log-level"){state.logLevel=value;filterLogs();}
});
workspace.addEventListener("click",e=>{
  const phone=e.target.closest("[data-phone]");
  if(phone && state.page==="disputes" && state.disputeId){
    displayPhone(phone,phone.textContent==="Hiện số");
    return;
  }
  if(e.target.id==="print-report"){window.print();return;}
  if(e.target.id==="clear-review"){
    Object.assign(reviewFilters,{query:"",priority:"all",progress:"all"});
    render();document.getElementById("dispute-search").focus();return;
  }
  if(e.target.id==="finish-review"&&reviewHistory.has(state.disputeId)){
    if(reviewStatus(state.disputeId)!=="Đã xem xét")reviewHistory.get(state.disputeId).push("Đã xem xét");
    render();return;
  }
  const join=e.target.closest("[data-join-dispute]");
  if(join&&disputes.some(d=>d.id===join.dataset.joinDispute)){
    state.page="disputes";state.disputeId=join.dataset.joinDispute;
    if(!reviewHistory.has(state.disputeId))reviewHistory.set(state.disputeId,["Mở phòng lần đầu"]);
    render();return;
  }
  if(e.target.closest("[data-leave-dispute]")){state.disputeId=null;render();return;}
  if(e.target.closest("[data-add-review]")&&state.disputeId){
    const note=reviewTemplates[Number(document.getElementById("review-template").value)];
    if(note){const notes=reviewByRoom.get(state.disputeId)||[];if(!notes.includes(note)){reviewByRoom.set(state.disputeId,[...notes,note]);reviewHistory.get(state.disputeId).push("Thêm ghi chú mẫu");}render();}return;
  }
  const trigger=e.target.closest("[data-detail]");if(!trigger)return;
  const item=rooms.find(r=>r.id===trigger.dataset.detail);if(!item)return;
  document.getElementById("detail-title").textContent="Hồ sơ "+item.id;
  document.getElementById("detail-content").innerHTML='<dl>'+[
    ["Loại",item.kind],["Trạng thái",item.state],["Giá trị mẫu",money(item.amount)],["Cập nhật",item.time],["Nguồn dữ liệu","Fixture giả lập"]
  ].map(([key,value])=>'<dt>'+safe(key)+'</dt><dd>'+safe(value)+'</dd>').join("")+'</dl><p class="finance-note">Không chứa thông tin tài khoản ngân hàng và không có thao tác xử lý tiền.</p>';
  dialog.showModal();
});
document.getElementById("close-dialog").addEventListener("click",()=>dialog.close());
// The following is a local UI exercise, not authentication. These scenarios are
// public fixtures; no real device, network address, account or 2FA is accessed.
const scenarios = Object.freeze({
  recognized: {role:"Admin mẫu",device:"Khớp",network:"Khớp",eligible:true},
  user: {role:"Người dùng mẫu",device:"Khớp",network:"Khớp",reason:"Từ chối: vai trò mẫu không phải Admin."},
  device: {role:"Admin mẫu",device:"Không khớp",network:"Khớp",reason:"Từ chối: thiết bị mẫu không khớp."},
  network: {role:"Admin mẫu",device:"Khớp",network:"Không khớp",reason:"Từ chối: mạng mẫu không khớp."}
});
const selector = document.getElementById("scenario");
const accessScreen = document.getElementById("access-screen");
const shell = document.getElementById("admin-shell");
const challenge = document.getElementById("challenge");
const result = document.getElementById("access-result");
let checkedScenario = null;
let failedAttempts = 0;
function showResult(message,tone=""){result.textContent=message;result.dataset.tone=tone;}
function clearChallenge(){checkedScenario=null;failedAttempts=0;challenge.hidden=true;document.getElementById("demo-2fa-valid").disabled=false;document.getElementById("demo-2fa-invalid").disabled=false;}
function showScenario(){
  const sample=scenarios[selector.value];
  document.getElementById("role-signal").textContent=sample.role;
  document.getElementById("device-signal").textContent=sample.device;
  document.getElementById("network-signal").textContent=sample.network;
  clearChallenge();showResult("");
}
selector.addEventListener("change",showScenario);
document.getElementById("check-access").addEventListener("click",()=>{
  clearChallenge();
  const sample=scenarios[selector.value];
  if(!sample.eligible){showResult(sample.reason,"error");return;}
  checkedScenario=selector.value;challenge.hidden=false;showResult("Ba tín hiệu mẫu phù hợp. Chuyển sang xác nhận 2FA mô phỏng.","ok");
});
document.getElementById("demo-2fa-invalid").addEventListener("click",()=>{
  if(checkedScenario!==selector.value||challenge.hidden)return;
  failedAttempts++;
  if(failedAttempts>=3){
    document.getElementById("demo-2fa-valid").disabled=true;
    document.getElementById("demo-2fa-invalid").disabled=true;
    showResult("Kịch bản mẫu bị khóa sau 3 lần sai. Chạy lại kiểm tra để bắt đầu bài thử mới.","error");
  }else showResult("Mã mẫu không hợp lệ. Lần "+failedAttempts+"/3.","error");
});
document.getElementById("demo-2fa-valid").addEventListener("click",()=>{
  if(challenge.hidden||checkedScenario!==selector.value||!scenarios[selector.value].eligible||failedAttempts>=3)return;
  resetReview();clearChallenge();accessScreen.hidden=true;shell.hidden=false;
  Object.assign(state,{page:"overview",period:"week",query:"",roomKind:"all",roomState:"all",disputeId:null,logKind:"all",logLevel:"all"});
  render();document.getElementById("end-demo").focus();
});
document.getElementById("end-demo").addEventListener("click",()=>{
  if(dialog.open)dialog.close();
  resetReview();state.disputeId=null;workspace.replaceChildren();shell.hidden=true;accessScreen.hidden=false;
  selector.value="recognized";showScenario();selector.focus();
});
showScenario();
