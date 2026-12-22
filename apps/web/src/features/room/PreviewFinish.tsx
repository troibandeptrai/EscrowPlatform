"use client";

import { useEffect, useRef, useState } from "react";
import type { ParticipantRole } from "@/domain/models";
import { apiClient } from "@/infrastructure/http/api-client";
import { Button } from "@/components/ui/Button";

type Snapshot = { choice: "FINISH" | "REFUND" | null; status: string; version: number; proposer: ParticipantRole | null };
type Choice = "REFUND" | "REQUEST" | "ACCEPT" | "DECLINE" | "CANCEL";

// Only mounted in the isolated web preview. The route exists only in the test runner.
export function PreviewFinish({ roomId, role }: { roomId: string; role: ParticipantRole }) {
  const path = "/preview/finish/" + encodeURIComponent(roomId);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const writing = useRef(false);
  const generation = useRef(0);

  useEffect(() => {
    let active = true;
    let reading = false;
    async function read() {
      if (writing.current || reading || document.hidden) return;
      reading = true;
      const version = generation.current;
      try {
        const result = await apiClient.request<Snapshot>(path, { signal: AbortSignal.timeout(5000) });
        if (active && generation.current === version) {
          setSnapshot(result.status === "AWAITING_RESOLUTION" && Number.isSafeInteger(result.version)
            && [null, "BUYER", "SELLER"].includes(result.proposer) ? result : null);
        }
      } catch {
        if (active && generation.current === version) setSnapshot(null);
      } finally {
        reading = false;
      }
    }
    void read();
    const timer = window.setInterval(read, 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, [path, refresh]);

  async function act(action: Choice) {
    if (!snapshot || writing.current) return;
    writing.current = true;
    generation.current++;
    setSnapshot(null);
    setError("");
    try {
      await apiClient.request(path, {
        method: "POST", signal: AbortSignal.timeout(5000),
        headers: { "X-Demo-Action": action, "X-Demo-Version": String(snapshot.version) },
      });
    } catch {
      setError("Chưa xác nhận được kết quả. Kiểm tra trạng thái mới trước khi thử lại.");
    } finally {
      writing.current = false;
      setRefresh(value => value + 1);
    }
  }

  const refund = snapshot?.choice === "REFUND";
  return <section className="notice notice--info" aria-label="Hoàn tất phòng mẫu">
    <div className="stack">
      {error && <p role="alert">{error}</p>}
      {!snapshot ? <span>Đang đồng bộ kết quả phòng mẫu…</span>
        : !snapshot.proposer ? <>
          <span>Người gửi tự đồng ý. Bên kia có thể đồng ý hoặc từ chối.</span>
          <Button onClick={() => act("REQUEST")}>Đề nghị hoàn tất</Button>
          <Button variant="outline" onClick={() => act("REFUND")}>Yêu cầu hủy giao dịch</Button>
        </> : snapshot.proposer === role ? <>
          <span>{refund ? "Đã yêu cầu hủy giao dịch. " : ""}Đang chờ bên kia phản hồi.</span>
          <Button onClick={() => act("CANCEL")}>Rút đề nghị</Button>
        </> : <>
          <span>{refund ? "Bên kia đề nghị hủy và hoàn cho người mua (mô phỏng)." : "Bên kia đề nghị hoàn tất phòng mẫu."}</span>
          <Button onClick={() => act("ACCEPT")}>{refund ? "Đồng ý hủy giao dịch" : "Đồng ý hoàn tất"}</Button>
          <Button variant="outline" onClick={() => act("DECLINE")}>Từ chối</Button>
        </>}
    </div>
  </section>;
}

export function PreviewReceipt({roomId, refund}: {roomId:string; refund:boolean}) {
  const [done,setDone] = useState<boolean>();
  const [error,setError] = useState(false);
  useEffect(()=>{
    let active=true;
    let timer:number;
    async function load(){
      try {
        const result = await apiClient.request<{reviewed?:boolean}>("/preview/finish/"+encodeURIComponent(roomId),{signal:AbortSignal.timeout(5000)});
        if(!active) return;
        setError(false);
        setDone(result.reviewed);
        if(result.reviewed!==false) return;
      } catch {
        if(!active) return;
        setError(true);
      }
      timer=window.setTimeout(load,3000);
    }
    void load();
    return ()=>{active=false; window.clearTimeout(timer);};
  },[roomId]);
  if(error) return <p role="status">Chưa tải được trạng thái xử lý mẫu.</p>;
  if(done===undefined) return null;
  return <section role="status" className="notice notice--info">
    <div><strong>{done?"Đã xử lý mẫu":refund?"Chờ xử lý hoàn tiền":"Chờ xử lý thanh toán"}</strong>
      <p>{refund?"Hai bên đã đồng ý hủy phòng.":"Hai bên đã xác nhận hoàn tất phòng."} {done?"Quản trị viên đã đánh dấu trong phiên thử.":"Đang chờ quản trị viên xác nhận trong phiên thử."} Không có chuyển tiền thật.</p>
    </div>
  </section>;
}
