"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { apiClient } from "@/infrastructure/http/api-client";
import type { ParticipantRole } from "@/domain/models";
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
  prior?: { id: string; openedAt: string; reason: string; agreement: string }[];
  dispute: Dispute | null;
  events?: Step[];
  observers?: number;
  eligible: boolean;
};
export const stamp = (ts: string) =>
  new Date(ts).toLocaleString("vi-VN", {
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
  PROPOSE: "Đề xuất thỏa thuận",
  ACCEPT: "Đồng ý và đóng tranh chấp",
  DECLINE: "Từ chối đề xuất",
  JOIN: "Tham gia quan sát",
  LEAVE: "Rời phòng",
  TIMEOUT: "Hết phiên quan sát",
  NOTE: "Ghi chú nội bộ",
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
export function DisputePanel({ roomId, role }: { roomId: string; role: ParticipantRole }) {
  const base = "/rooms/" + encodeURIComponent(roomId) + "/dispute";
  const [state, setState] = useState<State>();
  const [draft, setDraft] = useState("");
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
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
      if (!document.hidden) void load();
    }, 2500);
    return () => clearInterval(timer);
  }, [load]);
  const d = state?.dispute;
  const events = state?.events ?? [];
  const last = events.filter((e) => ["PROPOSE", "ACCEPT", "DECLINE"].includes(e.kind)).at(-1);
  const pending = last?.kind === "PROPOSE" ? last : null;
  async function change(action: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    const payload =
      action === "OPEN"
        ? { action, text: draft }
        : action === "PROPOSE"
          ? { action, id: d?.id, text: draft }
          : action === "INVITE"
            ? { action, id: d?.id }
            : { action, id: d?.id, proposal: pending?.id };
    try {
      await apiClient.post(base, payload);
      setDraft("");
      setOpening(false);
    } catch {
      setError("Chưa xác nhận được thao tác. Kiểm tra lại lịch sử trước khi thử lại.");
    } finally {
      await load();
      setBusy(false);
    }
  }
  if (!state)
    return (
      <aside className={s.box}>
        <button onClick={load}>Tải lại trạng thái tranh chấp</button>
      </aside>
    );
  if (!d && !state.eligible) return null;
  const active = d && !d.closed;
  const editor = (
    <>
      <textarea
        aria-label={active ? "Nội dung thỏa thuận" : "Lý do tranh chấp"}
        placeholder={active ? "Ghi rõ nội dung để bên kia xác nhận…" : "Điều gì cần được làm rõ?"}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        maxLength={600}
        rows={3}
      />
      <div className={s.row}>
        <small>{draft.length}/600</small>
        <button
          className={s.primary}
          disabled={busy || !draft.trim()}
          onClick={() => change(active ? "PROPOSE" : "OPEN")}
        >
          {active ? "Gửi đề xuất" : "Xác nhận mở tranh chấp"}
        </button>
      </div>
    </>
  );
  return (
    <aside className={s.box} aria-label="Tranh chấp">
      {error && <p role="alert">{error}</p>}
      {active ? (
        <>
          <div className={s.row}>
            <h2>Đang tranh chấp</h2>
            <span className={s.tag}>
              {state.observers ? "Có quản trị viên quan sát" : d.invited ? "Đã gửi lời mời" : "Hai bên"}
            </span>
          </div>
          <p>{d.reason}</p>
          <small>
            {who(d.openedBy)} · {stamp(d.openedAt)}
          </small>
          <p>Hai bên vẫn có thể nhắn tin. Các thao tác hoàn tất và hoàn tiền đang tạm dừng.</p>
          {!d.invited && (
            <>
              <p>
                Quản trị viên được mời có thể xem điều khoản, lịch sử chat và số điện thoại của hai bên.
                Mỗi lần xem số đều được ghi lại.
              </p>
              <button disabled={busy} onClick={() => change("INVITE")}>
                Mời quản trị viên quan sát
              </button>
            </>
          )}
          <hr />
          <h3>Thỏa thuận giữa hai bên</h3>
          {pending ? (
            <>
              <p className={s.quote}>{pending.body}</p>
              {pending.role === role ? (
                <small>Đợi bên kia phản hồi</small>
              ) : (
                <div className={s.row}>
                  <button disabled={busy} onClick={() => change("DECLINE")}>
                    Từ chối
                  </button>
                  <button className={s.primary} disabled={busy} onClick={() => change("ACCEPT")}>
                    Đồng ý và đóng tranh chấp
                  </button>
                </div>
              )}
            </>
          ) : (
            editor
          )}
          <small>
            Khi hai bên đồng ý, phòng trở lại trạng thái trước tranh chấp. Việc này không xác nhận hoàn
            tất hay hoàn tiền.
          </small>
        </>
      ) : (
        <>
          {d?.closed && <h3>Hai bên đã đóng tranh chấp</h3>}
          {state.eligible && (
            <button
              disabled={busy}
              onClick={() => {
                setOpening(!opening);
                setDraft("");
              }}
            >
              {opening ? "Hủy" : "Mở tranh chấp"}
            </button>
          )}
          {opening && state.eligible && editor}
        </>
      )}
      {d && (
        <details>
          <summary>Lịch sử tranh chấp · {events.length}</summary>
          <p>{d.reason}</p>
          <Events events={events} />
        </details>
      )}
      {state.prior?.map((c) => (
        <details key={c.id}>
          <summary>Đã đóng · {stamp(c.openedAt)}</summary>
          <p>{c.reason}</p>
          <p className={s.quote}>Đã thống nhất · {c.agreement}</p>
        </details>
      ))}
    </aside>
  );
}
