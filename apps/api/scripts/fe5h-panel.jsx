import { useEffect, useRef, useState } from "react";

// Bundled only by fe5-browser.cjs. This control has no payment provider.
export function DemoStep({ room, role }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const endpoint = "/chat-test/flow/" + room.roomId;
  const refresh = useRef(null);
  const sending = useRef(false);
  useEffect(() => {
    let active = true,
      seq = 0;
    async function read() {
      const ticket = ++seq;
      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: AbortSignal.timeout(4000) });
        if (!response.ok) throw Error();
        const state = await response.json();
        if (active && ticket === seq) setData(state);
      } catch {
        if (active && ticket === seq) setData(null);
      }
    }
    refresh.current = read;
    read();
    const timer = setInterval(() => {
      if (!document.hidden && !sending.current) read();
    }, 1500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [endpoint]);
  async function act(action) {
    if (sending.current || !data) return;
    sending.current = true;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "X-Demo-Action": action, "X-Demo-Version": String(data.version) },
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) throw Error();
    } catch {
      setError("Hãy kiểm tra trạng thái mới nhất trước khi thao tác lại.");
    } finally {
      await refresh.current();
      sending.current = false;
      setBusy(false);
    }
  }
  const button = (action, label, light = false) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => act(action)}
      style={{
        padding: "11px 15px",
        border: "1px solid #b8cec6",
        borderRadius: 10,
        background: light ? "#fff" : "#175f4c",
        color: light ? "#175f4c" : "white",
        fontWeight: 650,
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );
  const mine = data?.proposer === role;
  let content;
  if (!data || data.status !== room.status) content = <span>Đang đồng bộ trạng thái phòng…</span>;
  else if (data.status === "WAITING_FOR_PAYMENT")
    content =
      role === "BUYER" ? (
        <>
          <span>Chỉ chuyển kịch bản mẫu. Không phát sinh giao dịch.</span>
          {button("SCENARIO", "Mô phỏng đã thanh toán")}
        </>
      ) : (
        <span>Chờ người mua chuyển sang bước tiếp theo.</span>
      );
  else if (data.status === "DISPUTED")
    content = <span>Đang tranh chấp. Đề nghị hoàn tất trước đó không còn hiệu lực.</span>;
  else if (data.status === "COMPLETED")
    content = <strong>Hai bên đã xác nhận kết thúc phòng mẫu.</strong>;
  else if (data.status === "AWAITING_RESOLUTION") {
    if (!data.proposer)
      content = (
        <>
          <span>Gửi đề nghị nghĩa là bạn đã đồng ý. Bên kia sẽ xác nhận hoặc từ chối.</span>
          {button("REQUEST", "Đề nghị hoàn tất")}
        </>
      );
    else if (mine)
      content = (
        <>
          <strong>Đang chờ bên kia xác nhận</strong>
          {button("CANCEL", "Rút đề nghị hoàn tất", true)}
        </>
      );
    else
      content = (
        <>
          <strong>Bên kia đề nghị hoàn tất phòng mẫu.</strong>
          {button("ACCEPT", "Đồng ý hoàn tất")}
          {button("DECLINE", "Từ chối", true)}
        </>
      );
  }
  return (
    <section
      aria-label="Tiến trình mô phỏng"
      aria-live="polite"
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        alignItems: "center",
        background: "#eef8f3",
        borderRadius: 14,
        padding: 16,
      }}
    >
      {content}
      {error && <span role="alert">{error}</span>}
    </section>
  );
}
