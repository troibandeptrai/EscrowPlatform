'use strict';
const $=id=>document.getElementById(id);
const states={READY:'Chờ tiếp nhận',CLAIMED:'Đã tiếp nhận',PROCESSING:'Đang xử lý',DONE:'Đã hoàn tất',MANUAL:'Cần xem xét'};
const steps={READY:['CLAIM','Tiếp nhận'],CLAIMED:['PROCESS','Bắt đầu xử lý'],PROCESSING:['RESULT','Ghi kết quả mô phỏng']};
const reasons={MATCH:'Tài liệu mẫu trùng khớp.',INCOMPLETE:'Thiếu phụ lục. Chuyển xem xét thủ công.',MISMATCH:'Sai phiên bản. Chuyển xem xét thủ công.'};
for(const [k,v] of Object.entries(states))$('filter').add(new Option(v,k));
let sid='',actor='',selected='',rows=[],timer,epoch=0,busy=false;
function clear(){
  epoch++;clearTimeout(timer);sid=actor=selected='';rows=[];
  $('role').textContent=$('error').textContent=$('filter').value=$('q').value=$('key').value='';
  $('list').replaceChildren();$('detail').replaceChildren();
  $('panel').hidden=$('exit').hidden=true;$('login').hidden=false;
}
function logout(){
  if(sid)fetch('/session',{method:'DELETE',headers:{Authorization:'Bearer '+sid},keepalive:true}).catch(()=>{});
  clear();
}
$('exit').onclick=logout;window.addEventListener('pagehide',logout);
async function api(path,method='GET',key=sid){
  const seq=epoch;
  const stage=path==='/session'?'Đăng nhập':path==='/cases'?'Tải danh sách':method==='GET'?'Đọc hồ sơ':'Gửi thao tác';
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),8000);
  let res,data;
  try{
    res=await fetch(path,{method,headers:{Authorization:'Bearer '+key},signal:controller.signal});
    if(!res.ok)throw Object.assign(Error(),{status:res.status,stage});
    data=await res.json();
  }catch(e){
    if(e.status)throw e;
    const hint=controller.signal.aborted?'Hết thời gian chờ. Kiểm tra PowerShell.':
      res?'Phản hồi không đúng định dạng. Hãy mở đúng địa chỉ Open.':
      'Không kết nối được máy chủ. Giữ PowerShell chạy và mở địa chỉ Open mới nhất.';
    throw Object.assign(Error(),{hint,stage});
  }finally{clearTimeout(timeout)}
  if(seq!==epoch)throw Error();
  if(path==='/session'&&(!/^[a-f0-9]{48}$/.test(data?.sid)||!['A','B','Observer'].includes(data.actor)||!Number.isInteger(data.ttl))){
    throw Object.assign(Error(),{stage,hint:'Phản hồi phiên không hợp lệ.'});
  }
  return data;
}
async function run(fn){
  if(busy)return;
  const seq=epoch;
  busy=true;$('enter').disabled=$('panel').inert=true;$('error').textContent='';
  try{await fn()}catch(e){
    if(seq!==epoch)return;
    if(e.status===401)clear();
    if(sid){$('detail').textContent='Tải lại để kiểm tra trạng thái mới nhất.'}
    const msg=({401:'Phiên đã hết hạn.',403:'Mã không đúng hoặc đã cũ. Dùng mã từ cửa sổ PowerShell đang chạy.',409:'Hồ sơ đã thay đổi. Hãy tải lại.',429:'Đã đủ phiên thử nghiệm.',503:'Dịch vụ dữ liệu tạm ngừng. Kiểm tra cửa sổ PowerShell.'})[e.status]||e.hint||'Không thể hoàn tất. Hãy kiểm tra trước khi thao tác lại.';
    $('error').textContent=(e.stage||'Giao diện')+(e.status?' (HTTP '+e.status+')':'')+' — '+msg;
  }finally{busy=false;$('enter').disabled=$('panel').inert=false}
}
function node(tag,text,cls=''){
  const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
}
function badge(r){return node('span',states[r.state],r.state==='MANUAL'?'badge':'tag')}
function draw(){
  const items=rows.filter(r=>(!$('filter').value||r.state===$('filter').value)&&(r.id+' '+r.title).toLowerCase().includes($('q').value.toLowerCase().trim()));
  $('count').textContent=items.length+' / '+rows.length;
  const list=$('list');list.replaceChildren();
  if(!items.length)list.textContent='Không có hồ sơ phù hợp.';
  for(const r of items){
    const b=node('button','');b.dataset.id=r.id;b.setAttribute('aria-pressed',String(selected===r.id));
    b.append(node('small',r.id+'　·　'+(r.actor?'Admin '+r.actor:'Chưa phân công')),node('p',r.title),badge(r));
    b.onclick=()=>run(async()=>{selected=r.id;await refresh()});list.append(b);
  }
  if(!items.some(x=>x.id===selected)){selected='';$('detail').textContent='Chọn hồ sơ để xem chi tiết.'}
}
async function refresh(){
  rows=await api('/cases');draw();
  if(!selected)return;
  const r=await api('/cases/'+selected);
  const detail=$('detail');
  detail.replaceChildren(node('small',r.id+'　·　Phiên bản '+r.version),node('h2',r.title),badge(r));
  detail.append(node('p',reasons[r.reason]||(r.actor?'Phụ trách · Admin '+r.actor:'Chưa có người phụ trách.')));
  const step=steps[r.state];
  if(actor==='Observer')detail.append(node('p','Chỉ quan sát'));
  else if(step&&(!r.actor||actor===r.actor)){
    const b=node('button',step[1],'primary');b.id='action';
    b.onclick=()=>run(async()=>{
      await api('/cases/'+r.id+'/'+step[0]+'/'+r.version,'POST');
      await refresh();
    });detail.append(b);
  }
  detail.append(node('h3','Lịch sử xử lý'));
  if(!r.events.length)detail.append(node('p','Chưa có thao tác.'));
  for(const e of r.events){
    const line=node('article',states[e.state]);
    line.append(node('small','Admin '+e.actor+' · '+new Date(e.created_at).toLocaleString('vi-VN')));
    detail.append(line);
  }
}
$('q').oninput=$('filter').onchange=draw;
$('refresh').onclick=()=>run(refresh);
$('enter').onclick=()=>run(async()=>{
  const input=$('key').value.trim();
  $('key').value='';
  const key=input.match(/^(?:Local code\s+(?:A|B|Observer)\s+)?([a-f0-9]{48})$/i)?.[1]?.toLowerCase();
  if(!key)throw Object.assign(Error(),{stage:'Đăng nhập',hint:'Dán một dòng Local code hoặc mã 48 ký tự từ PowerShell.'});
  const s=await api('/session','POST',key);
  sid=s.sid;actor=s.actor;
  timer=setTimeout(()=>{logout();$('error').textContent='Phiên đã hết hạn.'},s.ttl);
  $('role').textContent=actor==='Observer'?'Chỉ quan sát':'Admin '+actor;
  $('panel').hidden=$('exit').hidden=false;$('login').hidden=true;
  await refresh();
});
$('key').onkeydown=e=>{if(e.key==='Enter')$('enter').click()};
