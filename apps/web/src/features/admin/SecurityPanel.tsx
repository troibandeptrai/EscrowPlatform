"use client";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { apiClient, ApiError } from "@/infrastructure/http/api-client";
import s from "./SecurityPanel.module.css";

type Session = {id:string;current:boolean;started:string;expires:string};
const actions = {VERIFIED:"Xác thực thành công", DENIED:"Xác thực thất bại", LOCKED:"Tạm khóa xác thực", LOGOUT:"Đăng xuất", REVOKED:"Thu hồi phiên"};
const roles = {OBSERVER:"Quan sát",REVIEWER:"Xem xét",SECURITY:"Quản trị bảo mật"};
export type Snapshot = {verified:true;role:keyof typeof roles;sessions:Session[];events:{at:string;action:keyof typeof actions;mine:boolean}[]};
type State=Snapshot|{verified:false;configured:boolean};
const base="/admin/security";
const date=(x:string)=>new Date(x).toLocaleString("vi-VN");

export function SecurityGate({children}:{children:(data:Snapshot,refresh:()=>void)=>ReactNode}) {
  const [data,setData]=useState<State>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const seq=useRef(0);
  const [revision,bump]=useState(0);
  const refresh=useCallback(async()=>{
    const id=++seq.current;
    try{
      const next=await apiClient.request<State>(base,{signal:AbortSignal.timeout(8000)});
      if(id!==seq.current)return;
      if(next.verified && (!Object.hasOwn(roles,next.role)||!next.sessions.some(x=>x.current)))throw Error();
      setData(next);
      setError("");
    }catch{
      if(id===seq.current){setData(undefined);setError("Không xác nhận được quyền. Kiểm tra kết nối hoặc đăng nhập lại.");}
    }
  },[]);
  useEffect(()=>{
    const start=setTimeout(refresh,0);
    const timer=setInterval(refresh,20000);
    window.addEventListener("focus",refresh);
    return ()=>{clearTimeout(start);clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[refresh,revision]);
  if(data?.verified)return children(data,()=>bump(n=>n+1));
  return <section className={s.gate}>
    <h1>Xác thực quản trị</h1>
    {!data ? error ? <button onClick={refresh}>Thử lại</button> : <p>Đang kiểm tra phiên…</p> :
    !data.configured ? <p>Tài khoản chưa được cấu hình xác thực hai yếu tố. Liên hệ người quản lý hệ thống.</p> :
    <form onSubmit={async e=>{
      e.preventDefault();
      if(busy)return;
      const form=e.currentTarget;
      const payload=Object.fromEntries(new FormData(form));
      form.reset();setBusy(true);setError("");
      try{await apiClient.post(base+"/verify",payload);await refresh();}
      catch(e){setError(e instanceof ApiError && e.status===429?"Đã tạm khóa. Thử lại sau 15 phút.":"Xác thực chưa thành công. Kiểm tra mật khẩu và dùng mã mới.");}
      finally{setBusy(false);}
    }}>
      <label>Mật khẩu quản trị<input type="password" name="password" autoComplete="current-password" required maxLength={256}/></label>
      <label>Mã từ ứng dụng xác thực<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required maxLength={6}/></label>
      <button disabled={busy}>{busy?"Đang xác thực…":"Xác thực"}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

export function SecurityPanel({data,refresh}:{data:Snapshot;refresh:()=>void}){
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  return <section className={s.panel}>
    <header><h1>Bảo mật và phiên</h1><p>{roles[data.role]} · Đã xác thực hai yếu tố</p></header>
    {data.role==="SECURITY" && <Soc key={data.sessions.find(x=>x.current)?.id}/>}
    <article><h2>Phiên quản trị của bạn</h2>
      {data.sessions.map(x=><div className={s.row} key={x.id}>
        <div><strong>{x.current?"Phiên hiện tại":"Phiên khác"}</strong><p>{date(x.started)} · Hết hạn {date(x.expires)}</p></div>
        <button disabled={busy} onClick={async()=>{
          if(!window.confirm(x.current?"Đăng xuất khỏi phiên này?":"Thu hồi phiên đã chọn?"))return;
          setBusy(true);setError("");
          try{
            await apiClient.post(base+"/revoke",{id:x.id});
            if(x.current)window.location.replace("/");else refresh();
          }catch{setError("Chưa xác nhận được kết quả. Hãy tải lại danh sách.");}
          finally{setBusy(false);}
        }}>{x.current?"Đăng xuất":"Thu hồi"}</button>
      </div>)}
      {error&&<p role="alert">{error}</p>}
    </article>
    <article><div className={s.row}><h2>Nhật ký xác thực</h2><button onClick={refresh}>Làm mới</button></div>
      <p>{data.role==="SECURITY"?"Tất cả quản trị viên":"Tài khoản của bạn"} · Tối đa 30 sự kiện gần nhất</p>
      {!data.events.length&&<p>Chưa có sự kiện.</p>}
      {data.events.map((x,i)=><div key={i} className={s.row}><span>{actions[x.action]} · {x.mine?"Bạn":"Quản trị viên khác"}</span><time dateTime={x.at}>{date(x.at)}</time></div>)}
    </article>
  </section>;
}

type Attempt={at:string;tag:string|null;device:"MOBILE"|"DESKTOP"|"UNKNOWN"};
type Monitor={
  traffic:{total:number;denied:number;errors:number};
  alerts:(Attempt & {id:string;signal:"REPEATED"|"LOCKOUT";reviewed:string|null;mine:boolean|null})[];
  recent:(Attempt & {action:keyof typeof actions})[];
};
const devices={MOBILE:"Di động",DESKTOP:"Máy tính",UNKNOWN:"Chưa rõ"};
function originLabel(x:Attempt){
  return devices[x.device]+" · "+(x.tag?"Nguồn "+x.tag:"Chưa rõ nguồn");
}

function Soc(){
  const [result,setResult]=useState<Monitor>();
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const seq=useRef(0);
  const load=useCallback(async()=>{
    const n=++seq.current;
    try{
      const data=await apiClient.request<Monitor>(base+"/soc",{signal:AbortSignal.timeout(8000)});
      if(n===seq.current){setResult(data);setError("");}
    }catch{
      if(n===seq.current){setResult(undefined);setError("Không tải được dữ liệu giám sát.");}
    }
  },[]);
  useEffect(()=>{
    const first=setTimeout(load,0);
    const interval=setInterval(load,20000);
    return ()=>{clearTimeout(first);clearInterval(interval);seq.current++;};
  },[load]);
  async function review(id:string){
    setSaving(true);
    try{
      await apiClient.request(base+"/soc/review",{method:"POST",body:JSON.stringify({id}),signal:AbortSignal.timeout(8000)});
      await load();
    }catch{
      ++seq.current;
      setResult(undefined);
      setError("Chưa xác nhận được kết quả. Hãy tải lại để kiểm tra.");
    }finally{setSaving(false);}
  }
  return <article className={s.soc}>
    <div className={s.row}><h2>Giám sát bảo mật</h2><button disabled={saving} onClick={load}>Cập nhật</button></div>
    {error&&<p role="alert">{error}</p>}
    {!result&&!error&&<p role="status">Đang tải dữ liệu giám sát…</p>}
    {result&&<>
      <p>15 phút gần nhất, gồm phút hiện tại · Các phản hồi qua bộ kiểm tra phiên trên tiến trình API này</p>
      <dl className={s.metrics}>
        <div><dt>Tổng phản hồi</dt><dd>{result.traffic.total}</dd></div>
        <div><dt>Từ chối hoặc giới hạn</dt><dd>{result.traffic.denied}</dd></div>
        <div><dt>Lỗi máy chủ</dt><dd>{result.traffic.errors}</dd></div>
      </dl>
      <h2>Cảnh báo xác thực</h2>
      <p>Tối đa 30 cảnh báo, ưu tiên mục chưa xem. Xác nhận đã xem không mở khóa tài khoản.</p>
      {!result.alerts.length&&<p>Chưa có cảnh báo.</p>}
      {result.alerts.map(x=><div className={s.row} key={x.id}>
        <div><strong>{x.signal==="LOCKOUT"?"Tạm khóa sau 5 lần sai":"3 lần xác thực sai liên tiếp"}</strong>
          <p>{date(x.at)} · {originLabel(x)}</p></div>
        {x.reviewed?<span>{x.mine?"Bạn":"Quản trị viên khác"} đã xem · {date(x.reviewed)}</span>:
          <button disabled={saving} onClick={()=>review(x.id)}>Xác nhận đã xem</button>}
      </div>)}
      <details><summary>Thiết bị và nguồn xác thực gần đây</summary>
        <p>Mã nguồn thay đổi mỗi ngày theo UTC hoặc khi API khởi động lại. Loại thiết bị chỉ là ước tính.</p>
        {!result.recent.length&&<p>Chưa có lượt xác thực.</p>}
        {result.recent.map((x,i)=><div className={s.row} key={i}><span>{actions[x.action]} · {originLabel(x)}</span><time dateTime={x.at}>{date(x.at)}</time></div>)}
      </details>
    </>}
  </article>;
}
