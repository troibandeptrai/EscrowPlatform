import { matchesRoom } from "../home/RoomStart";
import { ROOM_PREVIEW } from "@/lib/app-runtime";
import { apiClient } from "@/infrastructure/http/api-client";
import { useEffect, useState } from "react";
import finance from "../../../test-fixtures/admin-demo/finance.js";
import { days, rooms, events, services } from "./reportSamples";
import s from "./AdminConsole.module.css";

export const reportTabs = ["Dòng tiền", "Phòng chờ thanh toán", "Lưu lượng", "Security / SOC", "Nhật ký", "System Health"] as const;
const number = (n:number) => n.toLocaleString("vi-VN");
const money = (n:number|null) => n == null ? "—" : number(n)+" ₫";
const fold = (v:string) => v.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replaceAll("đ","d").trim();

function Metrics({items}:{items:[string,string][]}) {
  return <div className={s.metrics}>{items.map(([label,value]) =>
    <div key={label}><small>{label}</small><strong>{value}</strong></div>)}</div>;
}

function Chart({title,values}:{title:string; values:[string,number][]}) {
  const peak = Math.max(1,...values.map(([,n])=>n));
  return <section className={s.panel}><h2>{title}</h2>
    {values.map(([day,n])=><div className={s.bar} key={day}>
      <span>{day}</span><i><b style={{width:100*n/peak+"%"}}/></i><strong>{number(n)}</strong>
    </div>)}
  </section>;
}

type Row = {id:string; title:string; meta:string; group:string; detail:string; warn?:boolean};
function Directory({title,rows}:{title:string; rows:Row[]}) {
  const [query,search] = useState("");
  const [group,choose] = useState("");
  const found = rows.filter(r=>(!group || r.group===group) &&
    fold([r.id,r.title,r.meta,r.group,r.detail].join(" ")).includes(fold(query)));
  return <section className={s.panel}>
    <div className={s.row}><h2>{title}</h2><small role="status">{found.length} / {rows.length} mục</small></div>
    <div className={s.filters}>
      <input type="search" aria-label="Tìm trong báo cáo" placeholder="Tìm mã hoặc nội dung" value={query} onChange={e=>search(e.target.value)}/>
      <select aria-label="Nhóm báo cáo" value={group} onChange={e=>choose(e.target.value)}>
        <option value="">Tất cả</option>{[...new Set(rows.map(r=>r.group))].map(g=><option key={g}>{g}</option>)}
      </select>
      <button onClick={()=>{search("");choose("");}}>Xóa lọc</button>
    </div>
    {!found.length && <p>Không có dữ liệu phù hợp.</p>}
    {found.map(r=><details key={r.id} className={s.record}>
      <summary><span className={r.warn?s.warn:s.state}>{r.group}</span> <strong>{r.title}</strong>
        <small>{r.id} · {r.meta}</small></summary><p>{r.detail}</p>
    </details>)}
  </section>;
}

function CashFlow() {
  const [from,start] = useState("2026-12-12");
  const [to,end] = useState("2026-12-18");
  const data = from && to && from<=to ? finance.report(from,to) : null;
  const download = (fees:boolean) => {
    if(!data?.rows.length) return;
    const content = fees ? finance.feeCsv(data.rows) : finance.csv(data.rows);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob(["\uFEFF",content],{type:"text/csv;charset=utf-8"}));
    link.download = "mau-"+(fees?"phi":"doi-soat")+"-"+from+"-"+to+".csv";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  return <>
    <div className={s.filters}>
      <label>Từ ngày <input type="date" value={from} onChange={e=>start(e.target.value)}/></label>
      <label>Đến ngày <input type="date" value={to} onChange={e=>end(e.target.value)}/></label>
      <button onClick={()=>{start("2026-12-12");end("2026-12-18");}}>Cả tuần mẫu</button>
    </div>
    {!data ? <p role="alert">Chọn đủ hai ngày theo thứ tự thời gian.</p> : !data.rows.length ?
      <p role="status">Không có dữ liệu trong kỳ.</p> : <>
      <Metrics items={[["Số dư đầu kỳ",money(data.start)],["Tiền vào",money(data.incoming)],["Tiền ra",money(data.outgoing)],["Số dư cuối kỳ",money(data.end)]]}/>
      <section className={s.panel}>
        <div className={s.row}><h2>Phí trung gian</h2><button onClick={()=>download(true)}>Xuất CSV phí</button></div>
        <Metrics items={[["Đã tính",money(data.fees.assessed)],["Đã thu có xác nhận",money(data.fees.paid)],["Chờ xác minh",money(data.fees.pending)]]}/>
        <small>Phí chờ xác minh chưa có bằng chứng thu. Phí đã thu nằm trong tiền vào.</small>
      </section>
      <div className={s.charts}>
        <Chart title="Tiền vào (₫)" values={data.daily.map(r=>[r.day,r.incoming])}/>
        <Chart title="Tiền ra (₫)" values={data.daily.map(r=>[r.day,r.outgoing])}/>
      </div>
      <div className={s.row}><strong>{data.issues} mục cần xem · Thừa {money(data.extra)} · Thiếu {money(data.short)}</strong>
        <button onClick={()=>download(false)}>Xuất CSV cả kỳ</button></div>
      <Directory key={from+to} title="Chi tiết đối soát" rows={data.rows.map(r=>({
        id:r.id, title:r.room+" · "+money(r.ledger),meta:r.date+" · "+finance.types[r.type],
        group:finance.labels[r.status],warn:r.status!=="match",
        detail:finance.stages[r.stage]+(r.type==="IN"?" · Phí đã thu "+(r.collected==null?"chưa xác minh":money(r.collected)):"")
      }))}/>
    </>}
  </>;
}

type SampleResult = {reviewed:boolean; amount:string; id:string; title:string; choice:"REFUND"|"FINISH"; sample:"DEMO"|"DEMO2"};
function RoomResults() {
  const [query,search] = useState("");
  const [filter,choose] = useState("ALL");
  const [page,go] = useState(0);
  const [busyId,mark] = useState("");
  const [problem,warn] = useState("");
  const [revision,reload] = useState(0);
  async function review(id:string) {
    mark(id);
    warn("");
    try {
      await apiClient.request("/preview/results", {method:"POST", headers:{"X-Demo-Room":id}, signal:AbortSignal.timeout(6000)});
      reload(n=>n+1);
    } catch { warn("Chưa xác nhận được thao tác. Kiểm tra lại trạng thái phòng."); }
    finally { mark(""); }
  }
  const [rows,update] = useState<SampleResult[]>();
  const [failed,setFailed] = useState(false);
  useEffect(()=>{
    let active=true, busy=false;
    async function load(){
      if(document.hidden || busy) return;
      busy=true;
      try {
        const result = await apiClient.request<SampleResult[]>("/preview/results",{signal:AbortSignal.timeout(6000)});
        if(active){update(result);setFailed(false);}
      } catch { if(active){update(undefined);setFailed(true);} }
      finally {busy=false;}
    }
    void load();
    const timer=setInterval(load,3000);
    return ()=>{active=false;clearInterval(timer);};
  },[revision]);
  const list = rows ?? [];
  const pending = list.filter(r=>!r.reviewed);
  const visible = list.filter(r=>fold(r.title+" "+r.id).includes(fold(query)) &&
    (filter==="ALL" || (filter==="DONE" ? r.reviewed : !r.reviewed && r.choice===filter)));
  const last=Math.max(0,Math.ceil(visible.length/6)-1);
  const current=Math.min(page,last);
  if(!rows) return <section className={s.panel}>
    {failed ? <><p role="alert">Không tải được danh sách phòng. Kiểm tra kết nối và quyền truy cập.</p>
      <button onClick={()=>reload(n=>n+1)}>Thử lại</button></> : <p role="status">Đang tải phòng…</p>}
  </section>;
  return <>
    <Metrics items={[["Chờ trả người bán",String(pending.filter(r=>r.choice==="FINISH").length)],
      ["Chờ hoàn người mua",String(pending.filter(r=>r.choice==="REFUND").length)],
      ["Đã xử lý",String(list.length-pending.length)]]}/>
    <div className={s.filters}>
      <label>Tìm phòng<input type="search" placeholder="Tên hoặc mã phòng" value={query} onChange={e=> {search(e.target.value);go(0);}}/></label>
      <label>Hiển thị<select aria-label="Hiển thị" value={filter} onChange={e=>{choose(e.target.value);go(0);}}>
        <option value="ALL">Tất cả phòng</option><option value="FINISH">Chờ thanh toán</option>
        <option value="REFUND">Chờ hoàn tiền</option><option value="DONE">Đã xử lý</option>
      </select></label>
      <button onClick={()=>{search("");choose("ALL");go(0);}}>Xóa lọc</button>
    </div>
    <small role="status">{visible.length} / {rows.length} phòng</small>
    {problem && <p role="alert">{problem}</p>}
    {!visible.length ? <p>{list.length?"Không có phòng phù hợp.":"Chưa có kết quả được hai bên xác nhận."}</p> :
      <div className={s.queue}>{visible.sort((a,b)=>Number(a.reviewed)-Number(b.reviewed)).slice(current*6,current*6+6).map(r=>{
        const refund=r.choice==="REFUND";
        return <details key={r.id} data-demo-card="" className={s.tile}>
          <summary>
            <span className={s.row}><b>{refund?"Hoàn tiền":"Thanh toán"}</b>
              <span className={r.reviewed?s.state:s.warn}>{r.reviewed?"✓ Đã xử lý":"Chờ xử lý"}</span></span>
            <strong>{r.title}</strong>
            <small>{r.id}</small>
            <span className={s.row}>{refund?"Người mua":"Người bán"}<b>{money(Number(r.amount))}</b></span>
          </summary>
          <div>
            <small>{refund?"Hai bên đã đồng ý hủy":"Hai bên đã đồng ý hoàn tất"} · Giá trị phòng mẫu</small>
            <p>{refund?"Người mua nhận hoàn":"Người bán nhận thanh toán"}</p>
            <b>{r.sample==="DEMO2"?"Demo B · 0000000002 · DU LIEU MAU B":"Demo · 0000000000 · DU LIEU MAU"}</b>
            {!r.reviewed && <button disabled={!!busyId} onClick={()=>void review(r.id)}>✓ Đánh dấu đã xử lý mẫu</button>}
          </div>
        </details>;
      })}</div>}
    {last>0 && <div className={s.row}>
      <button disabled={!current} onClick={()=>go(current-1)}>Trang trước</button>
      <small>Trang {current+1} / {last+1}</small>
      <button disabled={current===last} onClick={()=>go(current+1)}>Trang sau</button>
    </div>}
  </>;
}

export function Reports({name}:{name:typeof reportTabs[number]}) {
  const [metric,setMetric] = useState<"visits"|"requests">("visits");
  const alerts = events.filter(e=>e.level!=="Thông tin");
  const soc = name==="Security / SOC";
  const total = (k:typeof metric)=>number(days.reduce((sum,d)=>sum+d[k],0));
  return <>
    <header><h1>{name}</h1><p className={s.notice}>Dữ liệu mô phỏng · {ROOM_PREVIEW && name==="Phòng chờ thanh toán" ? "Dấu tích chỉ cập nhật phiên thử, không chuyển tiền." : <>{name==="Dòng tiền" || name==="Lưu lượng"?"12–18":"18"}/12/2026 · Chỉ xem</>}</p></header>
    {name==="Dòng tiền" && <CashFlow/>}
    {name==="Phòng chờ thanh toán" && ROOM_PREVIEW && <RoomResults/>}
    {name==="Phòng chờ thanh toán" && !ROOM_PREVIEW && <SampleQueue/>}
    {name==="Lưu lượng" && <>
      <Metrics items={[["Lượt truy cập",total("visits")],["Yêu cầu HTTP",total("requests")]]}/>
      <div className={s.filters}><button aria-pressed={metric==="visits"} onClick={()=>setMetric("visits")}>Lượt truy cập</button>
        <button aria-pressed={metric==="requests"} onClick={()=>setMetric("requests")}>Yêu cầu HTTP</button></div>
      <Chart title={metric==="visits"?"Lượt truy cập theo ngày":"Yêu cầu HTTP theo ngày"} values={days.map(d=>[d.day,d[metric]])}/>
    </>}
    {(soc || name==="Nhật ký") && <>
      {soc && <Metrics items={["Cao","Cảnh báo"].map(level=>[level,String(alerts.filter(e=>e.level===level).length)])}/>}
      <Directory title={soc?"Cảnh báo cần xem":"Sự kiện hệ thống"} rows={(soc?alerts:events).map(e=>({
        id:e.id,title:e.message,meta:e.time+" · "+e.source,group:soc?e.level:e.kind,
        detail:[e.kind,e.level,e.result].join(" · "),warn:e.level!=="Thông tin"
      }))}/>
    </>}
    {name==="System Health" && <section className={s.panel}><h2>Tình trạng dịch vụ</h2>
      {services.map(r=><div className={s.entry} key={r.name}><div><strong>{r.name}</strong><small>{r.value}</small></div>
        <span className={r.state==="Mẫu chờ"?s.warn:s.state}>{r.state}</span></div>)}
    </section>}
  </>;
}

function SampleQueue() {
  const [query, search] = useState("");
  const [kind, choose] = useState("");
  const [state, filter] = useState("");
  const [page, goto] = useState(0);
  const states = ["Chờ xử lý", "Cần xem xét", "Đã hoàn tất"];
  const matches = rooms.filter(r => (!kind || kind === r.kind) && (!state || state === r.state)
    && matchesRoom(query, r.id, r.kind, r.kind === "Hoàn tất" ? "Thanh toán" : "", r.state, r.time, r.kind === "Hoàn tiền" ? "Người mua" : "Người bán"))
    .sort((a,b) => states.indexOf(a.state) - states.indexOf(b.state));
  const pages = Math.ceil(matches.length / 6);
  return <>
    <Metrics items={states.map(label => [label, String(rooms.filter(r => r.state === label).length)])}/>
    <div className={s.filters}>
      <label>Tìm phòng<input aria-label="Tìm trong báo cáo" type="search" value={query} placeholder="Mã, loại hoặc vai trò" onChange={e=>{search(e.target.value);goto(0);}}/></label>
      <label>Loại<select value={kind} onChange={e=>{choose(e.target.value);goto(0);}}>
        <option value="">Tất cả</option><option value="Hoàn tất">Thanh toán</option><option>Hoàn tiền</option>
      </select></label>
      <label>Trạng thái<select aria-label="Nhóm báo cáo" value={state} onChange={e=>{filter(e.target.value);goto(0);}}>
        <option value="">Mọi trạng thái</option>{states.map(value=><option key={value}>{value}</option>)}
      </select></label>
      <button onClick={()=>{search("");choose("");filter("");goto(0);}}>Xóa lọc</button>
    </div>
    <small role="status">{matches.length} / {rooms.length} phòng mẫu</small>
    {!matches.length && <p>Không có phòng phù hợp.</p>}
    <div className={s.queue}>{matches.slice(page*6,page*6+6).map(r=>{
      const refund = r.kind === "Hoàn tiền";
      return <details key={r.id} className={s.tile}>
        <summary>
          <span className={s.row}><b>{r.id}</b><span className={r.state==="Đã hoàn tất"?s.state:s.warn}>{r.state}</span></span>
          <strong>{refund ? "Hoàn tiền" : "Thanh toán"}</strong>
          <span className={s.row}>{refund ? "Người mua" : "Người bán"}<b>{money(r.amount)}</b></span>
        </summary>
        <div><small>{r.time}</small><p>Giá trị mẫu {money(r.amount)}</p>
          <p>{r.state==="Cần xem xét" ? "Phòng mẫu đang chờ xem xét." : "Trạng thái theo báo cáo mẫu."}</p>
        </div>
      </details>;
    })}</div>
    {pages>1 && <div className={s.row}>
      <button disabled={page===0} onClick={()=>goto(page-1)}>Trang trước</button>
      <small>Trang {page+1} / {pages}</small>
      <button disabled={page+1>=pages} onClick={()=>goto(page+1)}>Trang sau</button>
    </div>}
  </>;
}
