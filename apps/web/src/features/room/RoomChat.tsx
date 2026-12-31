"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { apiClient, ApiError } from "@/infrastructure/http/api-client";
import { API_BASE_URL, ROOM_PREVIEW } from "@/lib/app-runtime";
import { ROOM_STATUS_META } from "@/domain/rules";
import type { RoomStatus } from "@/domain/models";
import styles from "./RoomChat.module.css";

type Entry = { seq: number; mine: boolean; kind: string; body: string; at: string; role: string | null };
type Page = {
  preview: { enabled: boolean; lastSeq: number | null } | null;
  items: Entry[];
  more: boolean;
  seen: number;
  peerSeen: number;
  peerReceived: number;
  unread: number;
  online: boolean;
  closed: boolean;
};
const role = (r: string | null) => (r === "BUYER" ? "Người mua" : "Người bán");
function bot(entry: Entry) {
  switch (entry.kind) {
    case "DEMO":
    case "DISPUTE":
      return entry.body;
    case "CREATED":
      return "Đã tạo phòng";
    case "JOINED":
      return role(entry.body) + " đã tham gia";
    case "ACCEPTED":
      return role(entry.body) + " đã đồng ý điều khoản";
    default:
      return ROOM_STATUS_META[entry.body as RoomStatus]?.label ?? "Trạng thái phòng đã thay đổi";
  }
}
const time = (date: string) =>
  new Date(date).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });
const denied = (e: unknown) => e instanceof ApiError && [401, 403, 404].includes(e.status);

export function RoomChat({
  roomId,
  shown = true,
  history = false,
  onUnread,
  closed = false,
}: {
  roomId: string;
  shown?: boolean;
  history?: boolean;
  onUnread?: (count: number) => void;
  closed?: boolean;
}) {
  const base = "/rooms/" + encodeURIComponent(roomId);
  const [page, setPage] = useState<Page>();
  const [draft, setDraft] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [live, setLive] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const [paging, setPaging] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [away, setAway] = useState(false);
  const [notice, setNotice] = useState("");
  const [retryText, setRetryText] = useState<string | null>(null);
  const submitting = useRef(false);
  const popup = useRef<Notification | null>(null);
  const [alerts, setAlerts] = useState(false);
  const lastTry = useRef<{ text: string; clientId: string } | null>(null);
  const feed = useRef<HTMLDivElement>(null);
  const refresh = useRef(() => {});
  const ack = useRef(() => {});
  const notify = useRef(false);
  const pin = useRef(true);
  const olderHeight = useRef(0);
  const latest = page?.items.at(-1)?.seq ?? 0;
  const first = page?.items[0]?.seq ?? 0;

  const readOnly = closed || page?.closed === true || blocked;
  const unread = blocked ? 0 : (page?.unread ?? 0);

  useEffect(() => {
    if (!unread || readOnly) return;
    const previous = document.title;
    const title = "(" + (unread > 99 ? "99+" : unread) + ") Tin mới · nguoitrunggian";
    document.title = title;
    return () => { if (document.title === title) document.title = previous; };
  }, [unread, readOnly]);

  useEffect(() => {
    const update = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine) refresh.current();
    };
    const clear = () => {
      if (!document.hidden) {
        popup.current?.close();
        popup.current = null;
      }
    };
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    document.addEventListener("visibilitychange", clear);
    if (!navigator.onLine) queueMicrotask(update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      document.removeEventListener("visibilitychange", clear);
      popup.current?.close();
      popup.current = null;
    };
  }, [readOnly]);

  useEffect(() => {
    if (blocked) return;
    let active = true,
      busy = false,
      queued = false,
      initialized = false,
      high = 0,
      retry = 1000;
    let socket: WebSocket | undefined, timer: number | undefined;
    const controller = new AbortController();
    async function sync() {
      if (!active) return;
      if (busy) {
        queued = true;
        return;
      }
      busy = true;
      try {
        do {
          queued = false;
          const p = await apiClient.request<Page>(
            base + "/timeline" + (initialized ? "?after=" + high : ""),
            { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]) },
          );
          if (!active) return;
          if (
            initialized &&
            !closed && !p.closed && document.hidden &&
            notify.current &&
            p.items.some((m) => !m.mine && m.kind === "MESSAGE")
          ) {
            try {
              if (Notification.permission !== "granted") throw Error();
              popup.current?.close();
              const message = new Notification("nguoitrunggian · Có tin nhắn mới", { tag: "nguoitrunggian-room" });
              popup.current = message;
              message.onclick = () => {
                window.focus();
                message.close();
              };
            } catch {
              notify.current = false;
              setAlerts(false);
              setNotice("Thông báo trình duyệt không khả dụng. Bạn vẫn xem được số tin mới trong phòng.");
            }
          }
          if (initialized && p.more) queued = true;
          high = p.items.at(-1)?.seq ?? high;
          // A new subscription (including the transition to read-only) starts
          // with a full page, not a delta from the previous subscription.
          const incremental = initialized;
          initialized = true;
          setPage((prev) => incremental && prev
            ? { ...p, more: prev.more, items: prev.items.concat(p.items) }
            : p);
          setFailed(false);
        } while (queued && active);
      } catch (e) {
        if (active) {
          if (denied(e)) setBlocked(true);
          else setFailed(true);
        }
      } finally {
        busy = false;
      }
    }
    refresh.current = () => void sync();
    function connect() {
      if (!active) return;
      const url = new URL(API_BASE_URL + base + "/live", window.location.origin);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      try {
        socket = new WebSocket(url);
      } catch {
        return;
      }
      socket.onopen = () => {
        if (active) {
          retry = 1000;
          setLive(true);
          void sync();
        }
      };
      socket.onmessage = () => void sync();
      socket.onclose = () => {
        if (!active) return;
        setLive(false);
        void sync();
        timer = window.setTimeout(connect, retry);
        retry = Math.min(30000, retry * 2);
      };
    }
    void sync();
    if (!closed) connect();
    const poll = window.setInterval(sync, 5000);
    document.addEventListener("visibilitychange", sync);
    return () => {
      active = false;
      controller.abort();
      window.clearTimeout(timer);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", sync);
      socket?.close();
    };
  }, [base, blocked, closed]);

  useLayoutEffect(() => {
    const el = feed.current;
    if (!el || !shown) return;
    if (olderHeight.current) {
      el.scrollTop += el.scrollHeight - olderHeight.current;
      olderHeight.current = 0;
    } else if (pin.current) el.scrollTop = el.scrollHeight;
  }, [first, latest, shown]);

  useEffect(() => {
    const el = feed.current;
    if (!el || !latest || blocked) return;
    let visible = false,
      stopped = false,
      sent = -1,
      pending = false;
    async function mark() {
      if (stopped || pending) return;
      const seen =
        shown && visible && document.hasFocus() && !document.hidden && pin.current ? latest : 0;
      if (sent >= seen) return;
      pending = true;
      try {
        await apiClient.post(base + "/receipts", { received: latest, seen });
        sent = seen;
        if (seen && !stopped)
          setPage((p) => (p && p.items.at(-1)?.seq === latest ? { ...p, seen, unread: 0 } : p));
      } catch (e) {
        if (denied(e)) setBlocked(true);
      } finally {
        pending = false;
      }
      if (
        seen === 0 &&
        sent === 0 &&
        shown &&
        visible &&
        document.hasFocus() &&
        !document.hidden &&
        pin.current
      )
        void mark();
    }
    ack.current = () => void mark();
    const observer = new IntersectionObserver(([row]) => {
      visible = row.isIntersecting;
      void mark();
    });
    observer.observe(el.lastElementChild ?? el);
    const retry = window.setInterval(mark, 5000);
    window.addEventListener("focus", mark);
    document.addEventListener("visibilitychange", mark);
    void mark();
    return () => {
      stopped = true;
      observer.disconnect();
      window.clearInterval(retry);
      window.removeEventListener("focus", mark);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [latest, base, blocked, shown]);

  async function older() {
    if (paging || !first) return;
    setPaging(true);
    try {
      const p = await apiClient.get<Page>(base + "/timeline?before=" + first);
      olderHeight.current = shown ? (feed.current?.scrollHeight ?? 0) : 0;
      setPage((prev) => prev && { ...prev, more: p.more, items: p.items.concat(prev.items) });
    } catch (e) {
      if (denied(e)) setBlocked(true);
      else setError("Chưa tải được tin cũ.");
    } finally {
      setPaging(false);
    }
  }

  async function send() {
    const text = draft.trim();
    if (!text || submitting.current || !page || readOnly || offline || !navigator.onLine) return;
    submitting.current = true;
    setRetryText(null);
    setSending(true);
    setError("");
    try {
      if (lastTry.current?.text !== text) lastTry.current = { text, clientId: crypto.randomUUID() };
      await apiClient.request(base + "/messages", {
        method: "POST",
        body: JSON.stringify(lastTry.current),
        signal: AbortSignal.timeout(12000),
      });
      lastTry.current = null;
      setDraft("");
      pin.current = true;
      refresh.current();
    } catch (e) {
      if (denied(e)) setBlocked(true);
      else if (e instanceof ApiError && e.status < 500) setError(e.message);
      else {
        setRetryText(text);
        setError("Chưa xác nhận được kết quả gửi. Thử lại cùng nội dung để tránh gửi trùng.");
      }
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  useEffect(() => {
    onUnread?.(unread);
  }, [onUnread, unread]);
  if (blocked) return <p role="alert">Phiên hoặc quyền xem phòng đã hết. Hãy tải lại trang.</p>;
  return (
    <>
      {history && (
        <section className={styles.panel} aria-label="Lịch sử hoạt động">
          <header>
            <h2>Hoạt động của phòng</h2>
            <small>Mới nhất trước · Chỉ sự kiện hệ thống</small>
          </header>
          {!page ? (
            <p>{failed ? "Chưa tải được hoạt động. Đang thử lại…" : "Đang tải hoạt động…"}</p>
          ) : (
            <ol className={styles.history}>
              {page.items
                .filter((item) => item.kind !== "MESSAGE")
                .reverse()
                .map((item) => (
                  <li key={item.seq}>
                    <time dateTime={item.at}>{time(item.at)}</time>
                    <strong>{bot(item)}</strong>
                  </li>
                ))}
            </ol>
          )}
          {page && !page.items.some((item) => item.kind !== "MESSAGE") && (
            <p>Chưa có sự kiện trong phần lịch sử đã tải.</p>
          )}
          {page?.more && (
            <button type="button" onClick={older} disabled={paging}>
              {paging ? "Đang tải…" : "Tải hoạt động trước"}
            </button>
          )}
          {error && !retryText && <p role="alert">{error}</p>}
        </section>
      )}
      <section hidden={!shown} aria-label="Trao đổi trong phòng" className={styles.panel}>
        <header>
          <div>
            <h2>Trao đổi trong phòng</h2>
            <small role="status">
              {readOnly ? "Chỉ xem lịch sử" : offline ? "Đang ngoại tuyến" : failed
                ? "Mất kết nối · Đang thử lại"
                : !live
                  ? "Đang đồng bộ định kỳ"
                  : page?.online
                    ? "Bên kia đang trực tuyến"
                    : "Đã kết nối · Bên kia ngoại tuyến"}
            </small>
          </div>
          {!readOnly && <button
            type="button"
            aria-pressed={alerts}
            onClick={async () => {
              if (alerts) {
                notify.current = false;
                popup.current?.close();
                popup.current = null;
                setAlerts(false);
                setNotice("Đã tắt thông báo của phòng.");
                return;
              }
              try {
                if (!("Notification" in window)) throw Error();
                const permission = Notification.permission === "default"
                  ? await Notification.requestPermission() : Notification.permission;
                if (permission !== "granted") {
                  setNotice(permission === "denied"
                    ? "Trình duyệt đã chặn thông báo. Bạn có thể đổi quyền trong cài đặt trang."
                    : "Bạn chưa cấp quyền thông báo.");
                  return;
                }
                notify.current = true;
                setAlerts(true);
                setNotice("Chỉ báo tin mới khi thẻ đang ẩn. Không hiện nội dung. Tự tắt khi rời phòng hoặc tải lại.");
              } catch {
                setNotice("Trình duyệt này không hỗ trợ thông báo.");
              }
            }}
          >
            {alerts ? "Tắt thông báo" : "Bật thông báo"}
          </button>}
        </header>
        {!readOnly && notice && <p role="status" className={styles.hint}>{notice}</p>}
        {!readOnly && offline && <p role="status" className={styles.hint}>
          Bản nháp được giữ trong thẻ này. Khi có mạng, hãy nhấn Gửi. Không tự gửi.
        </p>}
        {failed && !offline && <button type="button" onClick={() => refresh.current()}>Đồng bộ lại</button>}
        {page?.more && (
          <button type="button" onClick={older} disabled={paging}>
            {paging ? "Đang tải…" : "Xem tin trước"}
          </button>
        )}
        <div
          className={styles.feed}
          ref={feed}
          role="log"
          aria-label="Lịch sử phòng"
          onScroll={(e) => {
            const el = e.currentTarget;
            pin.current = el.scrollHeight - el.scrollTop - el.clientHeight < 12;
            setAway(!pin.current);
            ack.current();
          }}
        >
          {!page && <small>{failed ? "Chưa tải được lịch sử." : "Đang tải lịch sử…"}</small>}
          {page?.items.map((m) =>
            m.kind === "MESSAGE" ? (
              <article key={m.seq} className={m.mine ? styles.mine : styles.other}>
                <strong>{m.mine ? "Bạn" : role(m.role)}</strong>
                <p>{m.body}</p>
                <small>
                  {time(m.at)}
                  {m.mine &&
                    " · " +
                      (page.peerSeen >= m.seq
                        ? "Đã đọc"
                        : page.peerReceived >= m.seq
                          ? "Đã nhận"
                          : "Đã gửi")}
                </small>
              </article>
            ) : (
              <div key={m.seq} className={styles.bot}>
                Hệ thống · {bot(m)} · {time(m.at)}
              </div>
            ),
          )}
        </div>
        {(away || unread > 0) && (
          <button
            type="button"
            onClick={() => {
              const el = feed.current;
              if (el) {
                el.scrollTop = el.scrollHeight;
                pin.current = true;
                setAway(false);
                ack.current();
              }
            }}
          >
            {unread > 0 ? unread + " tin chưa đọc · Về cuối ↓" : "Về cuối cuộc trò chuyện ↓"}
          </button>
        )}
        {process.env.NODE_ENV === "development" && ROOM_PREVIEW && !closed && !page?.closed && page?.preview && (
          <details className={styles.mail}>
            <summary>Thông báo email mẫu · {page.preview.enabled ? "Đang bật" : "Đang tắt"}</summary>
            <p>Chỉ xem trước trong phòng này. Không gửi email thật.</p>
            <button
              type="button"
              onClick={async () => {
                try {
                  await apiClient.post(base + "/mail-preview", { enabled: !page.preview?.enabled });
                  refresh.current();
                } catch (e) {
                  if (denied(e)) setBlocked(true);
                  else setError("Chưa lưu được tùy chọn.");
                }
              }}
            >
              {page.preview.enabled ? "Tắt email mẫu" : "Bật email mẫu"}
            </button>
            {page.preview.lastSeq && <p>Thư mẫu gần nhất · Bạn có tin nhắn mới. Mở nguoitrunggian để xem.</p>}
          </details>
        )}
        {error && !readOnly && <div className={styles.retry} role="alert">
          <span>{error}</span>
          {retryText && retryText === draft.trim() &&
            <button type="button" disabled={sending || offline} onClick={() => void send()}>Thử gửi lại</button>}
        </div>}
        {closed || page?.closed ? (
          <p>Phòng đã đóng · Chỉ xem lịch sử</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <textarea
              aria-label="Tin nhắn"
              rows={2}
              maxLength={1000}
              value={draft}
              readOnly={sending}
              placeholder="Nhập tin nhắn…"
              onChange={(e) => {
                setDraft(e.target.value);
                if (retryText) {
                  setError("");
                  setRetryText(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <footer>
              <small>Enter gửi · Shift + Enter xuống dòng · {draft.length}/1.000</small>
              <button disabled={!page || !draft.trim() || sending || offline}>
                {sending ? "Đang gửi…" : "Gửi"}
              </button>
            </footer>
          </form>
        )}
      </section>
    </>
  );
}
