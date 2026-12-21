"use client";
import { type ReactNode, useState, useEffect, useCallback, useRef } from "react";
import { apiClient } from "@/infrastructure/http/api-client";
import type { ParticipantRole } from "@/domain/models";
import { ROOM_STATUS_META } from "@/domain/rules";
import type { RoomStatus } from "@/domain/models";
import s from "./disputes.module.css";

export type Dispute = {
  id: string;
  reason: string;
  openedAt: string;
  openedBy: ParticipantRole;
  invited: boolean;
  closed: boolean;
};
export type Step = {
  id: string;
  kind: string;
  at: string;
  role: ParticipantRole | null;
  body: string | null;
};
type State = {
  info: RoomInfo;
  dispute: Dispute | null;

  observers?: number;
  eligible: boolean;
};
export const stamp = (ts: string) =>
  new Date(ts).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
export const who = (r: string | null) =>
  r === "BUYER" ? "Người mua" : r === "SELLER" ? "Người bán" : "Quản trị viên";
const labels: Record<string, string> = {
  OPEN: "Mở tranh chấp",
  INVITE: "Mời quản trị viên",
  WITHDRAW: "Rút yêu cầu",
  READ: "Xem lại lịch sử",
  JOIN: "Tham gia quan sát",
  LEAVE: "Rời phòng",
  TIMEOUT: "Hết phiên quan sát",
  NOTE: "Ghi chú nội bộ",
  PHONE_BUYER: "Đã xem SĐT người mua",
  PHONE_SELLER: "Đã xem SĐT người bán",
};
export function Events({ events }: { events: Step[] }) {
  return (
    <ol className={s.history}>
      {events.map((e) => (
        <li key={e.id}>
          <strong>{labels[e.kind]}</strong>
          <small>
            {who(e.role)} · {stamp(e.at)}
          </small>
          {e.body && <p>{e.body}</p>}
        </li>
      ))}
    </ol>
  );
}
export type RoomInfo = {
  code: string;
  status: RoomStatus;
  title: string;
  description: string;
  extra: string | null;
  amount: string;
  createdAt: string;
  accepted: number;
  conditions: string | null;
};
export function Facts({ info }: { info: RoomInfo }) {
  return (
    <div className={s.facts}>
      <h3>Thông tin phòng</h3>
      <div className={s.row}>
        <strong>{info.code}</strong>
        <span>{ROOM_STATUS_META[info.status]?.label ?? info.status}</span>
      </div>
      <div className={s.row}>
        <span>Giá trị giao dịch</span>
        <strong>{Number(info.amount).toLocaleString("vi-VN")} ₫</strong>
      </div>
      <small>
        Tạo lúc {stamp(info.createdAt)} · {info.accepted}/2 bên đã đồng ý điều khoản
      </small>
      <hr />
      <h3>Điều khoản giao dịch</h3>
      <strong>{info.title}</strong>
      <p>{info.description}</p>
      {info.conditions && <p>{info.conditions}</p>}
      {info.extra && (
        <>
          <small>Điều khoản bổ sung</small>
          <p>{info.extra}</p>
        </>
      )}
    </div>
  );
}
export function DisputePanel({
  roomId,
  role,
  showInfo = false,
  children,
}: {
  roomId: string;
  role: ParticipantRole;
  showInfo?: boolean;
  children?: ReactNode;
}) {
  const base = "/rooms/" + encodeURIComponent(roomId) + "/dispute";
  const [state, setState] = useState<State>();
  const [draft, setDraft] = useState("");
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  const changing = useRef(false);
  const previous = useRef("");
  const load = useCallback(async () => {
    const seq = ++version.current;
    try {
      const result = await apiClient.request<State>(base, { signal: AbortSignal.timeout(9000) });
      if (seq === version.current) {
        const marker = result.dispute ? result.dispute.id + String(result.dispute.closed) : "empty";
        if (previous.current && previous.current !== marker) {
          setDraft("");
          setOpening(false);
        }
        previous.current = marker;
        setState(result);
      }
    } catch {
      if (seq === version.current) setState(undefined);
    }
  }, [base]);
  useEffect(() => {
    const initial = setTimeout(load, 0);
    return () => clearTimeout(initial);
  }, [load]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !changing.current) void load();
    }, 2500);
    return () => clearInterval(timer);
  }, [load]);
  const d = state?.dispute;
  async function change(action: "OPEN" | "WITHDRAW" | "INVITE") {
    if (changing.current) return;
    changing.current = true;
    version.current++;
    setBusy(true);
    setError("");
    try {
      await apiClient.request(base, {
        method: "POST",
        body: JSON.stringify(action === "OPEN" ? { action, text: draft.trim() } : { action, id: d?.id }),
        signal: AbortSignal.timeout(9000),
      });
      setDraft("");
      setOpening(false);
    } catch {
      setError("Chưa xác nhận được thao tác. Kiểm tra trạng thái phòng rồi thử lại.");
    } finally {
      await load();
      changing.current = false;
      setBusy(false);
    }
  }
  if (!state)
    return (
      <aside className={s.box}>
        <button onClick={load}>Tải lại trạng thái tranh chấp</button>
      </aside>
    );
  const active = d && !d.closed;
  if (!active && !state.eligible && !showInfo) return null;
  return (
    <>
    <aside className={s.box} aria-label="Tranh chấp">
      {!showInfo && (opening || active) && (
        <details className={s.context} open={opening}>
          <summary>Thông tin phòng và điều khoản · {state.info.code}</summary>
          <Facts info={state.info} />
        </details>
      )}
      {showInfo && (
        <details>
          <summary>Thông tin phòng và điều khoản · {state.info.code}</summary>
          <Facts info={state.info} />
        </details>
      )}
      {error && <p role="alert">{error}</p>}
      {active ? (
        <>
          <div className={s.row}>
            <h3>Đang tranh chấp</h3>
            <span role="status" className={s.tag}>
              {state.observers
                ? "Quản trị viên đang quan sát"
                : d.invited
                  ? "Đã báo quản trị viên"
                  : "Chưa báo quản trị viên"}
            </span>
          </div>
          <p className={s.quote}>{d.reason}</p>
          <small>
            {who(d.openedBy)} · {stamp(d.openedAt)} · Tiếp tục trao đổi trong khung chat của phòng.
          </small>
          <p className={s.pause}>Đề nghị hoàn tất và hoàn tiền đang tạm dừng. Chỉ người mở tranh chấp được rút yêu cầu.</p>
          {!d.invited && (
            <button disabled={busy} onClick={() => change("INVITE")}>
              Mời quản trị viên quan sát
            </button>
          )}
          {d.openedBy === role && (
            <button disabled={busy} onClick={() => change("WITHDRAW")}>
              Rút yêu cầu tranh chấp
            </button>
          )}
        </>
      ) : (
        state.eligible &&
        (opening ? (
          <form
            className={s.facts}
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) void change("OPEN");
            }}
          >
            <label>
              Lý do tranh chấp
              <textarea
                readOnly={busy}
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                required
                maxLength={600}
                placeholder="Bạn cần quản trị viên xem xét vấn đề gì?"
              />
            </label>
            <small>
              {draft.length}/600 ký tự · Tránh nhập thông tin cá nhân vào lý do.
            </small>
            <small>
              Khi mở tranh chấp, quản trị viên được mời xem thông tin phòng, điều khoản, lịch sử chat và
              số điện thoại hai bên. Mỗi lần xem số đều được ghi lại.
            </small>
            <div className={s.row}>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDraft("");
                  setOpening(false);
                }}
              >
                Hủy
              </button>
              <button className={s.primary} type="submit" disabled={busy || !draft.trim()}>
                Xác nhận mở tranh chấp
              </button>
            </div>
          </form>
        ) : (
          <button onClick={() => setOpening(true)}>Mở tranh chấp</button>
        ))
      )}
    </aside>
    {!active && state.eligible && !opening && !busy && children}
    </>
  );
}
