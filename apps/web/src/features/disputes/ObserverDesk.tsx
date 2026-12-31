"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient, ApiError } from "@/infrastructure/http/api-client";
import { ROOM_STATUS_META } from "@/domain/rules";
import type { RoomStatus } from "@/domain/models";
import { Facts, type RoomInfo, Events, stamp, who, type Dispute, type Step } from "./DisputePanel";
import s from "./disputes.module.css";
export type Invitation = { roomId: string; id: string; code: string | null; invitedAt: string | null; status: RoomStatus; title: string; createdAt: string };
type Entry = { seq: number; kind: string; role: string | null; body: string; at: string };
type Detail = {
  canReview?: boolean;
  info: RoomInfo;
  items: Entry[];
  events: Step[];
  dispute: Dispute | null;
  more: boolean;
};
const base = "/observer/disputes";
function label(m: Entry) {
  switch (m.kind) {
    case "CREATED":
      return "Phòng được tạo";
    case "JOINED":
      return who(m.body) + " đã tham gia";
    case "ACCEPTED":
      return who(m.body) + " đã đồng ý điều khoản";
    case "STATUS":
      return ROOM_STATUS_META[m.body as RoomStatus]?.label ?? "Đã đổi trạng thái";
    default:
      return m.body;
  }
}
export function invoke<T>(room: Invitation, action: string, props: object = {}) {
  return apiClient.request<T>(base + "/" + encodeURIComponent(room.roomId), {
    method: "POST",
    body: JSON.stringify({ ...props, action, id: room.id }),
    signal: AbortSignal.timeout(9000),
  });
}
export function ObserverDesk({ roomId }: { roomId?: string }) {
  const [rooms, setRooms] = useState<Invitation[]>([]);
  const [selected, setSelected] = useState<Invitation>();
  const [all, setAll] = useState(Boolean(roomId));
  const [filter, setFilter] = useState(roomId ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const revision = useRef(0);
  const load = useCallback(async () => {
    const id = ++revision.current;
    try {
      const list = await apiClient.request<Invitation[]>(base + "/all", { signal: AbortSignal.timeout(9000) });
      if (id !== revision.current) return;
      setUnavailable(false);
      setRooms(list);
    } catch {
      if (id !== revision.current) return;
      setRooms([]);
      setUnavailable(true);
    }
  }, []);
  useEffect(() => {
    if (selected) return;
    const initial = setTimeout(load, 0);
    const t = setInterval(load, 3000);
    return () => {
      clearTimeout(initial);
      clearInterval(t);
    };
  }, [load, selected]);
  async function join(room: Invitation) {
    setBusy(true);
    setError("");
    try {
      await invoke(room, "JOIN");
      revision.current++;
      setSelected(room);
    } catch {
      setError("Không thể tham gia. Hãy tải lại danh sách phòng.");
      await load();
    } finally {
      setBusy(false);
    }
  }
  const exit = useCallback((message: string) => {
    setRooms([]);
    setSelected(undefined);
    setError(message);
  }, []);
  if (selected) return <Room key={selected.id} room={selected} exit={exit} />;
  const priority = rooms.filter(r => r.status === "DISPUTED");
  const found = (all ? rooms : priority).filter(r =>
    [r.code, r.roomId, r.title].join(" ").toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <section className={s.box}>
      <div className={s.row}>
        <h2>Danh sách phòng</h2>
        <span className={s.tag}>{found.length} phòng</span>
      </div>
      <div className={s.row}>
        <button className={!all ? s.primary : ""} aria-pressed={!all}
          onClick={() => { setAll(false); setFilter(""); }}>Tranh chấp ưu tiên ({priority.length})</button>
        <button className={all ? s.primary : ""} aria-pressed={all}
          onClick={() => { setAll(true); setFilter(""); }}>Tất cả phòng ({rooms.length})</button>
      </div>
      <small>Admin có thể quan sát mà không cần lời mời. Mỗi lượt vào phòng đều được ghi nhật ký.</small>
      <input
        aria-label="Tìm phòng quan sát"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="Mã phòng, tên hoặc định danh"
      />
      {error && <p role="alert">{error}</p>}
      {unavailable && <p role="alert">Không thể đọc danh sách. Kiểm tra kết nối và quyền quản trị.</p>}
      <div className={s.row}>
        {filter && <button onClick={() => setFilter("")}>Xóa tìm kiếm</button>}
        <button disabled={busy} onClick={() => void load()}>Tải lại danh sách</button>
      </div>
      {!unavailable && !found.length && <p>{all ? "Không có phòng phù hợp." : "Chưa có tranh chấp phù hợp."}</p>}
      {found.map((r) => (
        <div className={s.entry} key={r.id}>
          <div>
            <strong>{r.code ?? "Mã đã thu hồi"} · {r.title}</strong>
            <small>{ROOM_STATUS_META[r.status]?.label ?? r.status} · {r.invitedAt ? "Mời lúc " + stamp(r.invitedAt) : "Tạo lúc " + stamp(r.createdAt)}</small>
            <small>{r.roomId}</small>
          </div>
          <button className={s.primary} disabled={busy} onClick={() => join(r)}>
            Vào quan sát
          </button>
        </div>
      ))}
    </section>
  );
}
export function Room({ room, exit }: { room: Invitation; exit: (message: string) => void }) {
  const [detail, setDetail] = useState<Detail>();
  const [phone, setPhone] = useState<{ role: string; value: string }>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [disconnected, setDisconnected] = useState(false);
  const privacyEpoch = useRef(0);
  const sending = useRef(false);
  const active = useRef(true),
    reading = useRef(false);
  const load = useCallback(
    async (before?: number) => {
      if (reading.current || !active.current || document.hidden) return;
      const generation = privacyEpoch.current;
      reading.current = true;
      try {
        const data = await invoke<Detail>(room, "READ", { before });
        if (!active.current || generation !== privacyEpoch.current || document.hidden) return;
        if (data.dispute
          ? data.dispute.id !== room.id || data.dispute.closed || data.info.status !== "DISPUTED"
          : room.roomId !== "room_" + room.id) {
          active.current = false;
          exit("Phiên quan sát đã kết thúc.");
          return;
        }
        setDisconnected(false);
        setDetail((old) => {
          if (!old) return data;
          const entries = new Map(old.items.map((e) => [e.seq, e]));
          // If more than one page arrived between polls, start with the newest
          // continuous page so paging backwards can recover every missing entry.
          if (!before && old.items.length && data.items.length &&
              data.items[0].seq > old.items[old.items.length - 1].seq + 1) return data;
          for (const m of data.items) entries.set(m.seq, m);
          const sorted = [...entries.values()].sort((a, b) => a.seq - b.seq);
          return { ...data, items: sorted, more: sorted[0]?.seq > 1 };
        });
      } catch (e) {
        if (active.current) {
          privacyEpoch.current++;
          setPhone(undefined);
          setDetail(undefined);
          if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
            active.current = false;
            exit("Phiên quan sát đã kết thúc.");
          } else setDisconnected(true);
        }
      } finally {
        reading.current = false;
      }
    },
    [room, exit],
  );
  useEffect(() => {
    active.current = true;
    const initial = setTimeout(() => void load(), 0);
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 3000);
    const hide = () => {
      privacyEpoch.current++;
      setPhone(undefined);
      if (document.hidden || !navigator.onLine) {
        setDetail(undefined);
        if (!navigator.onLine) setDisconnected(true);
      } else void load();
    };
    window.addEventListener("offline", hide);
    window.addEventListener("online", hide);
    window.addEventListener("blur", hide);
    document.addEventListener("visibilitychange", hide);
    return () => {
      active.current = false;
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("offline", hide);
      window.removeEventListener("online", hide);
      window.removeEventListener("blur", hide);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [load]);
  useEffect(() => {
    if (!phone) return;
    const timer = setTimeout(() => setPhone(undefined), 15000);
    return () => clearTimeout(timer);
  }, [phone]);
  async function act(action: string, role?: string) {
    if (!active.current || sending.current) return;
    sending.current = true;
    const generation = ++privacyEpoch.current;
    setPhone(undefined);
    setBusy(true);
    setError("");
    try {
      const res = await invoke<{ phone?: string }>(
        room,
        action,
        action === "PHONE" ? { role } : action === "NOTE" ? { text: note } : {},
      );
      if (!active.current) return;
      if (action === "LEAVE") {
        active.current = false;
        exit("");
        return;
      }
      if (generation === privacyEpoch.current && role && res.phone && !document.hidden && document.hasFocus())
        setPhone({ role, value: res.phone });
      if (action === "NOTE") {
        setNote("");
        await load();
      }
    } catch (e) {
      if (e instanceof ApiError && [401, 403, 404].includes(e.status)) {
        active.current = false;
        setDetail(undefined);
        exit("Phiên quan sát đã kết thúc.");
        return;
      }
      setError("Chưa xác nhận được thao tác. Hãy kiểm tra lịch sử.");
      void load();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <section className={s.desk}>
      <div className={s.box}>
        <div className={s.row}>
          <h2>Quan sát · {detail ? (detail.info.code === "Mã đã thu hồi" ? detail.info.title : detail.info.code) : "Đang xác minh"}</h2>
          <button disabled={busy} onClick={() => act("LEAVE")}>
            Rời phòng
          </button>
        </div>
        <span className={s.tag}>Người thứ ba · Chỉ quan sát</span>
        <p>Không thể nhắn tin, sửa điều khoản hoặc quyết định thay hai bên.</p>
        {error && <p role="alert">{error}</p>}
      </div>
      {!detail && <div className={s.box} role="status">
        {disconnected ? "Mất kết nối. Đã ẩn thông tin phòng." : "Đang xác minh quyền quan sát…"}
        <button onClick={() => void load()}>Kiểm tra lại</button>
      </div>}
      {detail && (
        <div className={s.columns}>
          <div className={s.box}>
            <div className={s.row}>
              <h3>Lịch sử trao đổi</h3>
              <button onClick={() => {
                const list = document.getElementById("observer-chat");
                if (list) list.scrollTop = list.scrollHeight;
              }}>Về cuối lịch sử ↓</button>
            </div>
            {detail.more && (
              <button onClick={() => load(detail.items[0]?.seq)}>Xem trao đổi trước</button>
            )}
            <ol id="observer-chat" aria-label="Trao đổi trong phòng" className={s.chat}>
              {detail.items.map((m) => (
                <li key={m.seq}>
                  <small>
                    {m.kind === "MESSAGE" ? who(m.role) : "Hệ thống"} · {stamp(m.at)}
                  </small>
                  <p>{label(m)}</p>
                </li>
              ))}
            </ol>
          </div>
          <div className={s.desk}>
            <div className={s.box}>
              {detail.dispute && <>
              <h3>Lý do tranh chấp</h3>
              <p className={s.quote}>{detail.dispute.reason}</p>
              <small>
                {who(detail.dispute.openedBy)} · {stamp(detail.dispute.openedAt)}
              </small>
              </>}
              <Facts info={detail.info} />
              {detail.canReview && <>
              <small>Lượt xem số được ghi nhật ký. Tự ẩn sau 15 giây.</small>
              <div className={s.row}>
                {["BUYER", "SELLER"].map((r) => (
                  <button
                    key={r}
                    disabled={busy}
                    onClick={() => (phone?.role === r ? setPhone(undefined) : act("PHONE", r))}
                  >
                    {phone?.role === r ? "Ẩn " + phone.value : "Xem SĐT " + who(r).toLowerCase()}
                  </button>
                ))}
              </div></>}
            </div>
            {detail.canReview && <div className={s.box}>
              <details>
                <summary>Nhật ký và ghi chú nội bộ</summary>
                <Events events={detail.events} />
                <textarea
                  readOnly={busy}
                  maxLength={600}
                  aria-label="Ghi chú nội bộ"
                  placeholder="Chỉ quản trị viên có thể xem…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
                <small>{note.length}/600 ký tự · Ghi chú chỉ dành cho quản trị viên. Không nhập thông tin cá nhân.</small>
                <button disabled={!note.trim() || busy} onClick={() => act("NOTE")}>
                  Lưu ghi chú nội bộ
                </button>
              </details>
            </div>}
          </div>
        </div>
      )}
    </section>
  );
}
