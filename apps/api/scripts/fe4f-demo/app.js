'use strict';
const el=id=>document.getElementById(id);
const labels={NEW:'Chưa mở',IN_REVIEW:'Đang chờ',CHECKED:'Đã đối chiếu',FLAGGED:'Cần xem lại',BLOCKED:'Bị chặn'};
const actions={OPEN:'Mở đối chiếu',MATCH:'Khớp tài liệu',FLAG:'Cần xem lại'};
const roleName=r=>r==='Observer'?'Chỉ quan sát':'Admin '+r;
let token='',actor='',rows=[],selected='',busy=false,generation=0,timer;
const node=(tag,text,cls='')=>{
  const n=document.createElement(tag);
  n.textContent=text;
  n.className=cls;
  return n;
};
const badge=f=>node('span',labels[f.status],'badge '+f.status);
for(const [value,label] of Object.entries({'':'Mọi trạng thái',...labels}))
  el('filter').add(new Option(label,value));

function message(text=''){
  el('message').hidden=!text;
  el('message').textContent=text;
}
function reset(reason=''){
  clearTimeout(timer);
  generation++;
  busy=false;
  token=actor=selected='';
  rows=[];
  el('login').reset();
  el('search').value=el('filter').value=el('role').textContent='';
  for(const id of ['detail','list','stats','count']) el(id).replaceChildren();
  el('exit').hidden=el('work').hidden=true;
  el('login').hidden=false;
  lock(false);
  message(reason);
}
function lock(value){
  busy=value;
  document.querySelectorAll('main button,main input,main select').forEach(x=>x.disabled=value);
}
async function request(path,options={}){
  const r=await fetch('/demo/'+path,{...options,cache:'no-store',redirect:'error',
    headers:{Authorization:'Bearer '+token,...options.headers},signal:AbortSignal.timeout(8000)});
  if(!r.ok) throw new Error(String(r.status));
  return r.json();
}
async function perform(fn){
  if(busy)return;
  const epoch=generation;
  lock(true);
  message();
  try{
    await fn(epoch);
  }catch(e){
    if(epoch!==generation)return;
    if(e.message==='401')return reset('Mã không đúng hoặc đã hết hạn. Hãy dùng mã của lần chạy hiện tại.');
    const info=e.message==='409'?'Hồ sơ đã thay đổi hoặc thao tác không còn hợp lệ.':
      e.message==='403'?'Bạn không có quyền thực hiện thao tác này.':
      e.message==='503'?'Chưa xác minh được dữ liệu mẫu.':'Không nhận được phản hồi.';
    if(!actor)return reset(info+' Hãy đăng nhập lại.');
    rows=[];
    for(const id of ['detail','list','stats','count'])el(id).replaceChildren();
    message(info+' Chọn Tải lại để kiểm tra trạng thái. Hệ thống không tự gửi lại thao tác.');
  }finally{if(epoch===generation)lock(false)}
}
function matches(f){
  return (!el('filter').value || f.status===el('filter').value) &&
    (f.id+' '+f.room).includes(el('search').value.trim().toUpperCase());
}
function renderList(){
  const list=rows.filter(matches);
  el('count').textContent=list.length+' / '+rows.length;
  el('list').replaceChildren();
  if(!list.length)el('list').append(node('p','Không tìm thấy hồ sơ phù hợp.'));
  if(!list.some(f=>f.id===selected)){
    selected='';
    el('detail').replaceChildren(node('p','Chọn một hồ sơ để xem chi tiết.'));
  }
  for(const f of list){
    const b=node('button','','line row');
    b.dataset.id=f.id;
    b.setAttribute('aria-pressed',String(selected===f.id));
    const name=node('span',f.id);
    name.append(node('em',f.room));
    b.append(name,badge(f));
    b.onclick=()=>perform(async epoch=>{
      selected=f.id;
      await load(epoch);
      if(epoch===generation && selected)el('detail').focus();
    });
    el('list').append(b);
  }
}
function detail(f){
  const panel=el('detail'),line=node('div','','line'),fields=node('dl','');
  line.append(node('strong','Hồ sơ '+f.id),badge(f));
  for(const [key,value] of [['Phòng',f.room],['Người bán mẫu',f.seller],['Nhãn tài liệu',f.label],['Bản tài liệu',f.revision]]){
    const entry=node('div','');
    entry.append(node('dt',key),node('dd',value));
    fields.append(entry);
  }
  const controls=node('div','');
  controls.id='actions';
  panel.replaceChildren(line,fields);
  const observer=actor==='Observer';
  const owner=f.events[0]?.actor;
  const hint={
    BLOCKED:'Thiếu đồng thuận mẫu. Hồ sơ đang bị chặn.',
    CHECKED:'Đã kết thúc đối chiếu tài liệu.',
    FLAGGED:'Đã đánh dấu cần xem lại. Lượt đối chiếu đã kết thúc.',
    NEW:'Chưa có người mở đối chiếu.',
    IN_REVIEW:owner===actor?'Đang chờ Admin khác kiểm tra. Bạn không thể tự xác nhận.':
      'Đã mở bởi '+roleName(owner)+'. Cần Admin khác đối chiếu.'
  };
  panel.append(node('p',(observer?'Chỉ quan sát. ':'')+hint[f.status],
    ['FLAGGED','BLOCKED'].includes(f.status)?'notice':''),controls);
  const allowed=observer?[]:f.status==='NEW'?['OPEN']:
    f.status==='IN_REVIEW'&&owner!==actor?['MATCH','FLAG']:[];
  for(const action of allowed){
    const b=node('button',actions[action],action==='FLAG'?'':'primary');
    b.dataset.action=action;
    b.onclick=()=>perform(async epoch=>{
      await request('files/'+f.id+'/'+action,{method:'POST',headers:{
        'If-Match':'"'+f.version+'"','Idempotency-Key':crypto.randomUUID()}});
      if(epoch!==generation)return;
      await load(epoch);
      if(epoch===generation)message('Đã ghi nhận “'+actions[action]+'” cho '+f.id+'.');
    });
    controls.append(b);
  }
  panel.append(node('h3','Lịch sử xử lý · '+f.events.length));
  if(!f.events.length)panel.append(node('p','Chưa có sự kiện.'));
  const events=node('ol','');
  for(const e of f.events){
    const item=node('li',actions[e.action]+' · '+roleName(e.actor));
    item.append(node('time',new Date(e.happened_at).toLocaleString('vi-VN')));
    events.append(item);
  }
  panel.append(events);
}
async function load(epoch){
  const list=await request('files');
  if(epoch!==generation)return;
  const file=selected?await request('files/'+selected):null;
  if(epoch!==generation)return;
  if(file)Object.assign(list.find(f=>f.id===file.id),{status:file.status,version:file.version});
  rows=list;
  el('stats').replaceChildren();
  for(const [key,label] of Object.entries({'':'Tổng hồ sơ',...labels})){
    const box=node('div',label);
    box.append(node('b',rows.filter(f=>!key||f.status===key).length));
    el('stats').append(box);
  }
  renderList();
  if(file&&selected)detail(file);
}
el('login').onsubmit=e=>{
  e.preventDefault();
  perform(async epoch=>{
    const match=/^(?:Local code (?:A|B|Observer)\s+)?([a-f0-9]{48})$/.exec(el('code').value.trim());
    el('code').value='';
    if(!match)return reset('Mã chưa đúng định dạng. Dán mã từ PowerShell.');
    token=match[1];
    const me=await request('me');
    if(epoch!==generation)return;
    actor=me.actor;
    timer=setTimeout(()=>reset('Phiên đã hết hạn.'),Math.max(0,me.expires-Date.now()));
    el('role').textContent=roleName(actor);
    el('login').hidden=true;
    el('work').hidden=el('exit').hidden=false;
    await load(epoch);
  });
};
el('exit').onclick=()=>reset();
el('refresh').onclick=()=>perform(load);
el('search').oninput=el('filter').onchange=renderList;
window.addEventListener('pagehide',()=>reset());
