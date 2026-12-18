"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type { ParticipantRole } from "@/domain/models";
import { ApiError } from "@/infrastructure/http/api-client";
import {
  readResolution, writeResolution, type ResolutionCommand, type ResolutionSnapshot,
} from "@/infrastructure/http/resolution-api";
import { formatDateTime, formatMoney } from "@/lib/format";

type Props = { roomId: string; role: ParticipantRole; amount: number };
type Attempt = { command: ResolutionCommand; key: string; previousId: string | undefined };

export function ResolutionPanel({ roomId, role, amount }: Props) {
  const [data, setData] = useState<ResolutionSnapshot | null>();
  const [error, setError] = useState("");
  const [retry, setRetry] = useState<Attempt | null>(null);
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const reading = useRef(false);
  const activeRead = useRef<symbol | null>(null);

  const refresh = useCallback(async () => {
    if (writing.current || reading.current) return;
    const request = Symbol();
    activeRead.current = request;
    reading.current = true;
    try {
      const snapshot = await readResolution(roomId, role, amount);
      if (request !== activeRead.current) return;
      setData(snapshot);
      // Never re-submit a timed-out command against a newer proposal.
      setRetry((last) => {
        if (!last || !snapshot.eligible || snapshot.proposal?.id !== last.previousId) return null;
        if (last.command.path !== "proposal" && snapshot.proposal?.status !== "PENDING") return null;
        if (!snapshot.refundAvailable && (
          (last.command.path === "proposal" && last.command.body.type === "REFUND") ||
          (last.command.path === "respond" && last.command.body.decision === "ACCEPT" && snapshot.proposal?.type === "REFUND")
        )) return null;
        return last;
      });
    } catch {
      if (request === activeRead.current) setData(null);
    } finally {
      if (request === activeRead.current) {
        reading.current = false;
        setBusy(false);
      }
    }
  }, [roomId, role, amount]);

  useEffect(() => {
    const poll = () => { if (!document.hidden) void refresh(); };
    poll();
    const timer = window.setInterval(poll, 5_000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", poll);
      activeRead.current = null;
      reading.current = false;
    };
  }, [refresh]);

  async function submit(command: ResolutionCommand, idempotencyKey?: string) {
    if (!data?.eligible || writing.current || busy) return;
    const key = idempotencyKey ?? crypto.randomUUID();
    writing.current = true;
    activeRead.current = null;
    reading.current = false;
    setBusy(true);
    setRetry(null);
    setError("");
    try {
      await writeResolution(roomId, command, key);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 408) {
        setError("Yêu cầu bị từ chối. Hãy kiểm tra lại trạng thái và quyền của bạn.");
      } else {
        setRetry({ command, key, previousId: data.proposal?.id });
      }
    } finally {
      writing.current = false;
      await refresh();
    }
  }

  const p = data?.proposal;
  const pending = p?.status === "PENDING";
  const ready = p?.status === "COMPLETION_READY" || p?.status === "REFUND_READY";
  const mine = p?.initiatorRole === role;
  const canPropose = data?.eligible && (!p || p.status === "CANCELLED" || p.status === "DECLINED");
  const refundBlocked = p?.type === "REFUND" && !data?.refundAvailable;
  return (
    <Card>
      <div className="panel-title">
        <div><h2>Kết quả giao dịch</h2><p>Mô phỏng · Không chuyển tiền thật</p></div>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => { setError(""); void refresh(); }}>Cập nhật</Button>
      </div>
      <div className="stack" aria-live="polite" aria-busy={busy}>
        {data === undefined && <p>Đang tải đề xuất…</p>}
        {data === null && <p>Chưa tải được trạng thái đề xuất. Hệ thống sẽ tự thử lại.</p>}
        {data && !data.eligible && !ready && (
          <p>Chưa thể gửi đề xuất. Phòng cần đủ hai bên, thanh toán đã xác nhận và còn hiệu lực.</p>
        )}
        {p && (
          <>
            <div className="summary-row">
              <strong>{p.type === "REFUND" ? "Hoàn tiền" : "Hoàn tất"}</strong>
              <Badge tone={ready ? "success" : pending ? "warning" : "neutral"}>
                {ready ? "Hai bên đã đồng ý" : pending ? "Chờ phản hồi" : p.status === "DECLINED" ? "Đã từ chối" : "Đã hủy"}
              </Badge>
            </div>
            <p>{mine ? "Bạn" : p.initiatorRole === "BUYER" ? "Người mua" : "Người bán"} đã gửi và đồng ý lúc {formatDateTime(p.createdAt)}.</p>
          </>
        )}
        {(canPropose || p?.type === "REFUND") && (
          <p>Số tiền hoàn cho người mua là <strong>{formatMoney(amount)}</strong>, không bao gồm phí trung gian.</p>
        )}
        {data?.eligible && !data.refundAvailable && (canPropose || (pending && refundBlocked)) && (
          <p className="notice notice--warning">Chưa xác minh được tài khoản nhận tiền của người mua. Tạm khóa hoàn tiền.</p>
        )}
        {error && <p role="alert">{error}</p>}
        {busy && <p>Đang cập nhật…</p>}
        {retry && data?.eligible ? (
          <>
            <p>Chưa nhận được xác nhận từ máy chủ. Thử lại sẽ dùng cùng mã yêu cầu.</p>
            <Button disabled={busy} onClick={() => void submit(retry.command, retry.key)}>Thử lại yêu cầu vừa gửi</Button>
          </>
        ) : (
          <>
            {canPropose && (
              <>
                <p>Gửi đề xuất nghĩa là bạn đồng ý với phương án đó. Bên kia có thể đồng ý hoặc từ chối.</p>
                <Button disabled={busy} onClick={() => void submit({ path: "proposal", body: { type: "COMPLETION" } })}>Đề xuất hoàn tất</Button>
                <Button variant="outline" disabled={busy || !data.refundAvailable} onClick={() => void submit({ path: "proposal", body: { type: "REFUND" } })}>Đề xuất hoàn tiền</Button>
              </>
            )}
            {pending && data?.eligible && (mine ? (
              <Button variant="outline" disabled={busy} onClick={() => void submit({ path: "cancel", body: { proposalId: p.id } })}>Hủy đề xuất</Button>
            ) : (
              <>
                <Button disabled={busy || refundBlocked} onClick={() => void submit({ path: "respond", body: { proposalId: p.id, decision: "ACCEPT" } })}>
                  {p.type === "REFUND" ? "Đồng ý hoàn tiền" : "Đồng ý hoàn tất"}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => void submit({ path: "respond", body: { proposalId: p.id, decision: "DECLINE" } })}>Từ chối</Button>
              </>
            ))}
          </>
        )}
      </div>
    </Card>
  );
}
