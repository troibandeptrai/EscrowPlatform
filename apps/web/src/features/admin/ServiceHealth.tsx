import { useEffect, useState } from "react";
import { apiClient } from "@/infrastructure/http/api-client";
import styles from "./AdminConsole.module.css";

export function ServiceHealth() {
  const [revision, setRevision] = useState(0);
  const [check, setCheck] = useState<{ ok: boolean; at: string; elapsed: number }>();
  useEffect(() => {
    const request = new AbortController();
    const start = performance.now();
    const finish = (ok: boolean) => {
      if (!request.signal.aborted) setCheck({
        ok, at: new Date().toLocaleTimeString("vi-VN"),
        elapsed: Math.round(performance.now() - start),
      });
    };
    void apiClient.request<{ status?: string }>("/health", {
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(6000)]),
    }).then(result => finish(result?.status === "ok"), () => finish(false));
    return () => request.abort();
  }, [revision]);

  return <section className={styles.panel}>
    <div className={styles.row}>
      <h2>Kết nối API</h2>
      <button disabled={!check} onClick={() => { setCheck(undefined); setRevision(n => n + 1); }}>Kiểm tra lại</button>
    </div>
    <div role="status">
      {!check ? "Đang kiểm tra…" : <>
        <span className={check.ok ? styles.state : styles.warn}>{check.ok ? "API phản hồi" : "Chưa xác nhận được kết nối"}</span>
        <small>Kiểm tra lúc {check.at}{check.ok && " · " + check.elapsed + " ms"}</small>
      </>}
    </div>
    <p>Kết quả chỉ phản ánh kết nối từ trình duyệt đến API tại thời điểm kiểm tra.</p>
  </section>;
}
