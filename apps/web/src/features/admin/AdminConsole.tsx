"use client";

import { SecurityGate, SecurityPanel, type Snapshot } from "./SecurityPanel";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useApp } from "@/providers/AppProvider";
import { ROOM_STATUS_META, isTerminalRoomStatus } from "@/domain/rules";
import { apiClient } from "@/infrastructure/http/api-client";
import { Room, invoke, type Invitation } from "../disputes/ObserverDesk";
import { stamp } from "../disputes/DisputePanel";
import { ROOM_PREVIEW } from "@/lib/app-runtime";
import { ServiceHealth } from "./ServiceHealth";
import dynamic from "next/dynamic";

const PreviewReports = process.env.NODE_ENV === "development" ? dynamic(() => import("nguoitrunggian-preview").then(module => module.Reports)) : null;
const reportTabs = ["Dòng tiền", "Phòng chờ thanh toán", "Lưu lượng", "Security / SOC", "Nhật ký", "System Health"] as const;
const unavailable = {
  "Phòng chờ thanh toán": "Chưa kết nối danh sách phòng chờ thanh toán.",
  "Dòng tiền": "Chưa có nguồn báo cáo dòng tiền cho phiên này.",
  "Lưu lượng": "Chưa có dữ liệu lượt truy cập từ máy chủ.",
  "Security / SOC": "Chưa kết nối nguồn cảnh báo bảo mật.",
  "Nhật ký": "Chưa có nhật ký tổng hợp. Bạn có thể xem lịch sử từng phòng trong chế độ quan sát.",
};
import s from "./AdminConsole.module.css";

const tabs = ["Tổng quan", "Tất cả phòng", "Tranh chấp ưu tiên", ...reportTabs] as const;
const icons = ["activity", "layers", "alert", "wallet", "file", "users", "shield", "clock", "zap"] as const;
const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replaceAll("đ", "d").trim();
const pageSize = 10;

export function AdminConsole({ disputes = false }: { disputes?: boolean }) {
  const { appMode, accessLevel } = useApp();
  if (appMode !== "api" || accessLevel !== "ADMIN") {
    return <p role="alert">Phiên hiện tại không có quyền quan sát.</p>;
  }
  return <SecurityGate>{(security,refreshSecurity)=><Workspace security={security} refreshSecurity={refreshSecurity} initial={disputes ? 2 : 0} />}</SecurityGate>;
}

function Workspace({ initial, security, refreshSecurity }: { initial: number; security:Snapshot; refreshSecurity:()=>void }) {
  const [tab, setTab] = useState(initial);
  const [rooms, setRooms] = useState<Invitation[]>();
  const [selected, select] = useState<Invitation>();
  const [query, search] = useState("");
  const [cards, setCards] = useState(true);
  const [status, filter] = useState("");
  const [page, paginate] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, report] = useState("");
  const [offline, setOffline] = useState(false);
  const [updated, setUpdated] = useState("");
  const refresh = useRef<AbortController | null>(null);
  const load = useCallback(async () => {
    if (refresh.current || document.hidden) return;
    const request = new AbortController();
    refresh.current = request;
    try {
      const list = await apiClient.request<Invitation[]>("/observer/disputes/all", {
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(9000)]),
      });
      if (request.signal.aborted) return;
      if (!Array.isArray(list) || list.some(r => !r || typeof r.roomId !== "string" ||
        typeof r.id !== "string" || typeof r.status !== "string" ||
        !Object.hasOwn(ROOM_STATUS_META, r.status) || !Number.isFinite(Date.parse(r.createdAt)))) {
        throw new Error("Invalid room list");
      }
      setRooms(list);
      setOffline(false);
      setUpdated(new Date().toLocaleTimeString("vi-VN"));
    } catch {
      if (!request.signal.aborted) {
        setOffline(true);
        setRooms(undefined);
      }
    } finally {
      if (refresh.current === request) refresh.current = null;
    }
  }, []);
  useEffect(() => {
    if (selected || tab >= 3) return;
    const start = setTimeout(load, 0);
    const timer = setInterval(load, 3000);
    const resume = () => void load();
    document.addEventListener("visibilitychange", resume);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      refresh.current?.abort();
      refresh.current = null;
    };
  }, [load, selected, tab]);
  const exit = useCallback((message: string) => {
    setRooms(undefined);
    select(undefined);
    report(message);
  }, []);
  async function enter(room: Invitation) {
    setBusy(true);
    report("");
    try {
      await invoke(room, "JOIN");
      select(room);
    } catch {
      report("Không thể vào phòng. Hãy kiểm tra quyền và trạng thái phòng.");
      void load();
    } finally {
      setBusy(false);
    }
  }
  function show(next: number, value = "") {
    if (tab >= 3 && next < 3) setRooms(undefined);
    setTab(next);
    search("");
    filter(value);
    paginate(0);
    report("");
  }
  if (selected) return <Room key={selected.id} room={selected} exit={exit} />;
  const section = tabs[tab] as typeof reportTabs[number];
  const list = rooms ?? [];
  const disputes = list.filter(r => r.status === "DISPUTED");
  const active = new Set(list.filter(r => !isTerminalRoomStatus(r.status) && r.status !== "DISPUTED"));
  const done = list.filter(r => r.status === "COMPLETED");
  const groups = [
    ["Tổng số phòng", list.length, ""],
    ["Đang hoạt động", active.size, "active"],
    ["Đã hoàn tất", done.length, "COMPLETED"],
    ["Tranh chấp", disputes.length, "DISPUTED"],
  ] as const;
  const found = (tab === 2 ? disputes : list).filter(r =>
    (!status || (status === "active" ? active.has(r) : r.status === status)) &&
    normalize(query).split(/\s+/).every(word => normalize([r.code, r.title, r.roomId].join(" ")).includes(word)));
  if (tab === 0) found.sort((a,b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const last = Math.max(0, Math.ceil(found.length / pageSize) - 1);
  const current = Math.min(page, last);
  const rows = tab === 0 ? found.slice(0,5) : found.slice(current*pageSize, (current+1)*pageSize);
  return <div className={s.shell}>
    <nav className={s.nav} aria-label="Quản trị">
      <strong><Icon name="shield-check" size={22}/> nguoitrunggian Admin</strong>
      {tabs.map((name,i) => <Fragment key={name}>{i===3 && <small className={s.label}>{ROOM_PREVIEW ? "Báo cáo mẫu" : "Báo cáo và hệ thống"}</small>}<button aria-pressed={tab===i} disabled={busy} onClick={() => show(i)}>
        <Icon name={icons[i]} size={17}/>{!ROOM_PREVIEW && name==="System Health" ? "Tình trạng hệ thống" : name}{i===2 && !!disputes.length && <b>{disputes.length}</b>}
      </button></Fragment>)}
      <Link href="/">← Trang chủ</Link>
    </nav>
    <div className={s.main}>
      {section==="Security / SOC" ? <SecurityPanel data={security} refresh={refreshSecurity}/> : tab >= 3 ? (ROOM_PREVIEW && PreviewReports) ? <PreviewReports key={tab} name={section}/> : <>
        <header><h1>{section === "System Health" ? "Tình trạng hệ thống" : section}</h1></header>
        {section === "System Health" ? <ServiceHealth/> :
          <section className={s.panel}>
            <p role="status">{unavailable[section]}</p>
            <div className={s.row}><button onClick={() => show(1)}>Xem danh sách phòng</button></div>
          </section>}
      </> : <>
      <header className={s.row}>
        <div><h1>{["Tổng quan","Giao dịch","Tranh chấp"][tab]}</h1>
          <small role="status">{rooms ? "Cập nhật lúc " + updated : offline ? "Dữ liệu tạm ẩn" : "Đang tải…"}</small>
        </div>
        <button onClick={() => void load()}>Tải lại danh sách</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {offline && <p role="alert">Không tải được danh sách. Kiểm tra kết nối và quyền quản trị.</p>}
      {rooms && <>
        {tab === 0 && <div className={s.cards}>
          {groups.map(([label,count,key]) => <button key={label} onClick={() => show(key==="DISPUTED"?2:1,key==="DISPUTED"?"":key)}>
            {label}<strong>{count}</strong>
          </button>)}
        </div>}
        {tab === 0 && list.length > 0 && <section className={s.panel}>
          <h2>Phân bố trạng thái phòng</h2>
          {Object.entries(ROOM_STATUS_META).map(([code, meta]) => {
            const count = list.filter(r => r.status === code).length;
            return count > 0 && <button key={code} className={s.breakdown} aria-label={"Lọc theo " + meta.label} onClick={()=>show(1,code)}>
              <span>{meta.label}</span><progress aria-label={meta.label} max={list.length} value={count}/><b>{count}</b>
            </button>;
          })}
        </section>}
        <section className={s.panel}>
          <div className={s.row}>
            <h2>{tab === 0 ? "Phòng mới tạo" : "Danh sách phòng"}</h2>
            {tab === 0 ? <button onClick={() => show(1)}>Xem tất cả →</button> : <small role="status">{found.length} phòng</small>}
          </div>
          {tab !== 0 && <div className={s.filters}>
            <input type="search" aria-label="Tìm phòng quan sát" placeholder="Tên, mã hoặc định danh phòng" value={query}
              onChange={e => {search(e.target.value); paginate(0);}}/>
            {tab === 1 && <select aria-label="Trạng thái phòng" value={status} onChange={e => {filter(e.target.value); paginate(0);}}>
              <option value="">Mọi trạng thái</option><option value="active">Đang hoạt động</option>
              {Object.entries(ROOM_STATUS_META).map(([key,meta]) => <option key={key} value={key}>{meta.label}</option>)}
            </select>}
            {(query || status) && <button onClick={() => {search(""); filter(""); paginate(0);}}>{status ? "Xóa bộ lọc" : "Xóa tìm kiếm"}</button>}
          </div>}
          <div className={s.row}>
            <small>Chỉ quan sát · Mỗi lượt vào phòng đều được ghi nhật ký.</small>
            <div className={s.toggle} role="group" aria-label="Kiểu hiển thị">
              <button aria-pressed={cards} onClick={()=>{setCards(true);paginate(0);}}>Thẻ phòng</button>
              <button aria-pressed={!cards} onClick={()=>{setCards(false);paginate(0);}}>Danh sách</button>
            </div>
          </div>
          {!rows.length && <p>{query || status ? "Không có phòng phù hợp." : tab===2 ? "Hiện không có tranh chấp." : "Chưa có phòng."}</p>}
          <div className={cards ? s.roomGrid : undefined}>
          {rows.map(r => <div className={s.entry} key={r.roomId} data-priority={r.status==="DISPUTED"}>
            <div><strong>{r.title || "Phòng giao dịch"}</strong>
              <small>{r.code ?? "Mã đã thu hồi"} · {r.invitedAt ? "Mời lúc "+stamp(r.invitedAt) : "Tạo lúc "+stamp(r.createdAt)}</small>
              <small>{r.roomId}</small></div>
            <span className={r.status==="DISPUTED"?s.warn:s.state}>{ROOM_STATUS_META[r.status]?.label ?? r.status}</span>
            <button disabled={busy} onClick={() => void enter(r)}>Vào quan sát</button>
          </div>)}
          </div>
          {tab!==0 && last>0 && <div className={s.row}>
            <button disabled={!current} onClick={() => paginate(current-1)}>Trang trước</button>
            <small>Trang {current+1} / {last+1}</small>
            <button disabled={current===last} onClick={() => paginate(current+1)}>Trang sau</button>
          </div>}
        </section>
      </>}
      </>}
    </div>
  </div>;
}
