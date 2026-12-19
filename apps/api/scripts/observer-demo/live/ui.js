'use strict';
const $=id=>document.getElementById(id),app=$('app');
const notes=['Đã đọc điều khoản mẫu.','Cần làm rõ nội dung bàn giao.','Đã đối chiếu lịch sử trao đổi mẫu.'];
const states={UNSEEN:'Chưa xem',IN_REVIEW:'Đang xem xét',REVIEWED:'Đã xem xét'};
const esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let sid='',timer,busy=false,generation=0,filter='',progress='',priority='',maskVersion=0;
async function api(path,method='GET',key=sid){
  const seq=generation;
  const r=await fetch('/api/'+path,{method,headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(8000)});
  if(seq!==generation)throw Error('Phiên đã đóng.');
  if(r.status===401)reset();
  if(!r.ok)throw Error(r.status===403?'Mã thử nghiệm không đúng.':r.status===401?'Phiên đã hết hạn.':'Không thể tải dữ liệu. Hãy thử lại.');
  const value=await r.json();
  if(seq!==generation)throw Error('Phiên đã đóng.');
  return value;
}
function reset(){
  mask();clearTimeout(timer);generation++;sid=filter=progress=priority='';app.replaceChildren();
  $('error').textContent=$('key').value='';$('login').hidden=false;$('exit').hidden=true;
}
async function run(fn){
  if(busy)return;
  const seq=generation;
  busy=true;app.inert=true;app.setAttribute('aria-busy','true');$('error').textContent='';
  try{await fn()}catch(e){
    if(seq!==generation&&sid)return;
    $('error').textContent=e.message;
    if(seq===generation&&sid){
      mask();
      $('error').textContent='Chưa tải được trạng thái mới nhất. Tải lại danh sách để kiểm tra.';
      const retry=document.createElement('button');
      retry.id='recover';retry.textContent='Tải lại danh sách';
      retry.onclick=()=>run(list);
      app.replaceChildren(retry);
    }
  }
  finally{if(seq!==generation)app.replaceChildren();busy=false;app.inert=false;app.removeAttribute('aria-busy')}
}
$('enter').onclick=()=>run(async()=>{
  const key=$('key').value.trim();$('key').value='';
  const session=await api('session','POST',key);
  sid=session.sid;timer=setTimeout(()=>{reset();$('error').textContent='Đã hết 15 phút. Hãy mở phiên mới.'},session.ttl);
  $('login').hidden=true;$('exit').hidden=false;await list();
});
$('key').onkeydown=e=>{if(e.key==='Enter')$('enter').click()};
function exit(){
  if(sid)fetch('/api/session',{method:'DELETE',headers:{Authorization:'Bearer '+sid},keepalive:true}).catch(()=>{});
  reset();
}
$('exit').onclick=exit;window.addEventListener('pagehide',exit);
const phoneTimers=new WeakMap();
function hidePhone(el){
  clearTimeout(phoneTimers.get(el));
  el.textContent='Hiện số mẫu';
  el.previousElementSibling.textContent='••• ••• ••••';
}
function mask(){
  maskVersion++;
  app.querySelectorAll('[data-phone]').forEach(hidePhone);
}
window.addEventListener('beforeprint',mask);
document.addEventListener('visibilitychange',()=>{if(document.hidden)mask()});
function trail(events){
  return events.map(e=>'<article><small>'+esc(e.room_code||'')+' · '+new Date(e.recorded_at).toLocaleTimeString('vi-VN')+'</small><br>'+esc(e.action==='NOTE'?notes[e.template_id-1]:e.action==='OPEN'?'Mở phòng':'Đã xem xét')+'</article>').join('')||'Chưa có hoạt động.';
}
async function list(){
  const rows=await api('rooms');
  app.innerHTML='<section><div class="row"><input id="q" aria-label="Tìm phòng" placeholder="Mã phòng, hồ sơ, nội dung"><select id="priority" aria-label="Ưu tiên"><option value="">Mọi ưu tiên</option><option value="HIGH">Cao</option><option value="NORMAL">Thường</option></select><select id="progress" aria-label="Tiến độ"><option value="">Mọi tiến độ</option>'+Object.entries(states).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select><button id="clear">Xóa bộ lọc</button><button id="history">Lịch sử phiên</button></div><p id="count"></p><div id="rows"></div></section>';
  function draw(){
    filter=$('q').value;priority=$('priority').value;progress=$('progress').value;
    const items=rows.filter(r=>(!priority||r.priority===priority)&&(!progress||r.progress===progress)&&[r.room_code,r.record,r.subject].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
    $('count').textContent=items.length+' / '+rows.length+' phòng';
    $('rows').innerHTML=items.map(r=>'<article class="row"><div class="grow"><b>'+esc(r.room_code)+'</b>　<span class="badge">'+(r.priority==='HIGH'?'Ưu tiên cao':'Thường')+'</span><p>'+esc(r.subject)+'</p><small>'+esc(r.record||'Hồ sơ độc lập')+' · '+esc(r.note_count)+' ghi chú</small></div><span class="tag">'+states[r.progress]+'</span><button class="primary" data-room="'+esc(r.room_code)+'">Tham gia phòng</button></article>').join('')||'Không tìm thấy phòng.';
  }
  $('q').value=filter;$('priority').value=priority;$('progress').value=progress;
  $('q').oninput=$('priority').onchange=$('progress').onchange=draw;
  $('clear').onclick=()=>{$('q').value=$('priority').value=$('progress').value='';draw()};draw();
}
const back='<button id="back">← Danh sách phòng</button>';
function snapshotPanel(s,id){
  const title='<section id="snapshot"><h2>Người nhận mẫu</h2>';
  if(id==='ROOM-D02'&&s?.status==='NO_RECORD')return title+'<p>Phòng độc lập · Không có hồ sơ liên kết.</p></section>';
  if(id!=='ROOM-D01'||s?.status!=='MATCHED'||s.record!=='DEMO-003'||s.revision!==1||s.label!=='SAMPLE-A')return title+'<p role="alert">Không xác minh được bản chụp. Đã ẩn thông tin.</p></section>';
  return title+'<span class="tag">Khớp dữ liệu mẫu</span><p>Mã mẫu <b>'+esc(s.label)+'</b> · Hồ sơ '+esc(s.record)+'</p><small>Bản chụp v'+esc(s.revision)+' · Chỉ đọc</small></section>';
}
async function detail(id,action){
  const url='rooms/'+id;
  await api(url+'/'+action,'POST');
  mask();
  const r=await api(url);
  if(r?.id!==id||!Array.isArray(r.events)||!Array.isArray(r.timeline)||
     !r.timeline.every(x=>Array.isArray(x)&&x.length===3&&x.every(t=>typeof t==='string'))){
    app.innerHTML=back+'<p role="alert">Dữ liệu phòng không hợp lệ.</p>';
    return;
  }
  const done=r.events.some(e=>e.action==='REVIEWED');
  app.innerHTML='<div class="row">'+back+'<b>'+esc(id)+'</b><span class="tag">Chỉ quan sát</span></div><section><h2>'+esc(r.subject)+'</h2>'+['Buyer','Seller'].map(role=>'<article class="row"><strong class="grow">'+esc(role==='Buyer'?r.buyer:r.seller)+'</strong><span class="phone">••• ••• ••••</span><button data-phone="'+role+'">Hiện số mẫu</button></article>').join('')+'<article>Quản trị viên · Người quan sát thứ ba</article></section>'+snapshotPanel(r.snapshot,id)+'<div class="split"><section><h2>Lịch sử trao đổi</h2>'+r.timeline.map(([t,a,m])=>'<article><b>'+esc(a)+'</b>　<small>'+esc(t)+'</small><p>'+esc(m)+'</p></article>').join('')+'</section><div><section><h2>Điều khoản</h2>'+esc(r.terms)+'</section><section><h2>Lịch sử xem xét</h2>'+(done?'<span class="tag">Đã xem xét</span>':'<button id="done">Đánh dấu đã xem xét</button>')+'<p>Ghi chú nội bộ · Chỉ trong phiên này</p><div class="row"><select id="note" aria-label="Ghi chú">'+notes.map((n,i)=>'<option value="'+(i+1)+'">'+n+'</option>').join('')+'</select><button id="add">Thêm ghi chú</button></div><p id="feedback" role="status"></p>'+trail(r.events)+'</section></div></div>';
  if(!done)$('done').onclick=()=>run(()=>detail(id,'REVIEWED'));
  $('add').onclick=()=>run(async()=>{
    const n=Number($('note').value);
    if(r.events.some(e=>e.template_id===n)){$('feedback').textContent='Ghi chú đã có.';return}
    await detail(id,'NOTE'+n);
  });
  for(const b of app.querySelectorAll('[data-phone]'))b.onclick=()=>run(async()=>{
    const show=b.textContent==='Hiện số mẫu';hidePhone(b);
    if(show){
      const v=maskVersion,phone=await api(url+'/'+b.dataset.phone);
      if(!document.hidden&&v===maskVersion){b.previousElementSibling.textContent=phone.value;b.textContent='Ẩn số';phoneTimers.set(b,setTimeout(()=>hidePhone(b),15000))}
    }
  });
}
app.onclick=e=>{
  const b=e.target;
  if(b.dataset.room)run(()=>detail(b.dataset.room,'OPEN'));
  if(b.id==='back'){mask();run(list)}
  if(b.id==='history')run(async()=>{const events=await api('history');app.innerHTML=back+'<section><h2>Lịch sử phiên</h2>'+trail(events)+'</section>'});
};
