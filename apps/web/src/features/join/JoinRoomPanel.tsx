"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/providers/AppProvider";
import { ApiJoinRoomPanel } from "@/features/join/ApiJoinRoomPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { formatMoney, formatDateTime } from "@/lib/format";
import { getRoomCodeCandidate } from "@/lib/room-reference";
import type { ParticipantRole } from "@/domain/models";

function MockJoinRoomPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { state, joinRoom } = useApp();
  const [codeOrLink, setCodeOrLink] = useState(() => searchParams.get("code") ?? "");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneShareConsent, setPhoneShareConsent] = useState(false);
  const [error, setError] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);


  const room = useMemo(() => {
    if (!state || !roomId) return undefined;
    return state.rooms.find((item) => item.id === roomId);
  }, [state, roomId]);

  const preview = () => {
    if (!state || !codeOrLink.trim()) { setError("Nhập mã phòng hoặc dán link tham gia."); return; }
    setLoadingPreview(true);
    const roomCode = getRoomCodeCandidate(codeOrLink);
    const found = roomCode
      ? state.rooms.find((item) => item.code === roomCode && !item.codeReleasedAt)
      : undefined;
    setLoadingPreview(false);
    if (!roomCode) { setError("Mã phòng không hợp lệ. Định dạng: LP-xxxxx."); return; }
    if (!found) { setError("Không tìm thấy phòng hoặc mã phòng không còn hiệu lực."); return; }
    if (state.participants.some((item) => item.roomId === found.id && item.principalId === state.principal.id)) {
      setError("Danh tính hiện tại đã tham gia phòng này."); return;
    }
    if (found.codeReleasedAt || found.joinCodeClaimedAt || (found.buyerParticipantId && found.sellerParticipantId)) {
      setError("Mã phòng đã được sử dụng. Phòng không còn nhận người tham gia."); return;
    }
    if (found.status !== "WAITING_FOR_PARTICIPANT" || new Date(found.setupExpiresAt).getTime() <= Date.now()) {
      setError("Phòng đã hết hạn hoặc không còn nhận người tham gia."); return;
    }
    setRoomId(found.id);
    setError("");
  };

  const submitJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!room) return;
    if (!displayName.trim()) { setError("Nhập tên hiển thị để hai bên dễ nhận biết."); return; }
    const digits = phoneNumber.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) { setError("Số điện thoại cần có từ 8 đến 15 chữ số."); return; }
    const roomCode = getRoomCodeCandidate(codeOrLink);
    if (!roomCode) { setError("Mã phòng không hợp lệ."); return; }
    const result = joinRoom({ roomCode, displayName: displayName.trim(), phoneNumber: phoneNumber.trim(), phoneShareConsent });
    if (result.error) { setError(result.error); return; }
    if (result.roomId) router.push(`/room/${result.roomId}?joined=1`);
  };

  const creatorRole: ParticipantRole = room?.buyerParticipantId ? "BUYER" : "SELLER";
  const joiningRole: ParticipantRole = creatorRole === "BUYER" ? "SELLER" : "BUYER";
  const creator = room && state ? state.participants.find((item) => item.roomId === room.id && item.principalId === room.creatorPrincipalId) : undefined;

  return (
    <div className="page-stack">
      <div className="page-breadcrumb"><Link href="/">Trang chủ</Link><Icon name="arrow-right" size={12}/><span>Tham gia giao dịch</span></div>
      <div className="join-layout">
        <section className="join-visual">
          <div>
            <Badge tone="success">THAM GIA PHÒNG</Badge>
            <h2>Được mời vào một giao dịch?</h2>
            <p>Nhập mã phòng hoặc dán link có chứa cùng mã. Người đầu tiên tham gia thành công sẽ nhận vị trí còn trống.</p>
          </div>
          <div className="join-visual__steps">
            <div className="join-visual__step"><span>1</span> Tìm đúng phòng giao dịch</div>
            <div className="join-visual__step"><span>2</span> Xem vai trò và điều kiện</div>
            <div className="join-visual__step"><span>3</span> Đồng ý hoặc từ chối tham gia</div>
          </div>
        </section>
        <Card className="join-form-card">
          <h2>{room ? "Xem thông tin phòng" : "Nhập mã phòng"}</h2>
          <p>{room ? "Kiểm tra kỹ các điều kiện và vai trò được mời trước khi tham gia." : "Nhập Room Code hoặc link tham gia do người tạo chia sẻ."}</p>
          {!room ? <div className="stack">
            <Field label="Mã phòng hoặc link tham gia" name="join-code" value={codeOrLink} onChange={(event) => setCodeOrLink(event.target.value)} placeholder="LP-aB3x9 hoặc dán link" hint="Phân biệt chữ hoa và chữ thường trong 5 ký tự sau LP-." leading={<Icon name="link" size={16}/>} />
            {error && <p className="inline-error" role="alert">{error}</p>}
            <Button block onClick={preview} disabled={loadingPreview} trailingIcon={<Icon name="arrow-right" size={15}/>}>Tiếp tục</Button>
            <Button block variant="ghost" onClick={() => router.push("/")}>Quay lại trang chủ</Button>
          </div> : <form className="join-result" onSubmit={submitJoin}>
            <div className="room-preview">
              <div className="room-preview__code"><span>MÃ PHÒNG</span><strong>{room.code}</strong></div>
              <h3 className="room-preview__title">{room.terms.title || "Giao dịch chưa đặt tên"}</h3>
              <div className="room-preview__amount">{formatMoney(room.terms.amount)}</div>
              <div className="summary-row"><span>Người tạo</span><strong>{creator?.displayName ?? "Thành viên phòng"}</strong></div>
              <div className="summary-row"><span>Vai trò của bạn</span><strong>{joiningRole === "BUYER" ? "Người mua" : "Người bán"}</strong></div>
              <div className="summary-row"><span>Phòng tạo lúc</span><strong>{formatDateTime(room.createdAt)}</strong></div>
            </div>
            <div className="stack">
              <div><p className="field__label">Điều kiện giao dịch hiện tại</p><div className="terms-preview-list">
                <div><span>Mô tả</span><p>{room.terms.description}</p></div>
                {room.terms.deliveryConditions !== undefined && <div><span>Điều kiện bàn giao</span><p>{room.terms.deliveryConditions}</p></div>}
                {room.terms.deliveryPeriodHours !== undefined && <div><span>Thời gian bàn giao</span><p>{room.terms.deliveryPeriodHours} giờ</p></div>}
                {room.terms.inspectionPeriodHours !== undefined && <div><span>Thời gian kiểm tra</span><p>{room.terms.inspectionPeriodHours} giờ</p></div>}
                {room.terms.additionalTerms && <div><span>Điều khoản bổ sung</span><p>{room.terms.additionalTerms}</p></div>}
              </div></div>
              <div className="divider"/>
              <div className="stack">
                <Field label="Tên hiển thị" name="display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Tên để đối tác nhận biết" required maxLength={50}/>
                <Field label="Số điện thoại liên hệ" name="phone-number" type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="Nhập số điện thoại" hint="Không xác minh OTP trong bản MVP; đây là thông tin liên hệ chưa xác minh." required />
                <label className="checkbox-row"><input type="checkbox" checked={phoneShareConsent} onChange={(event) => setPhoneShareConsent(event.target.checked)}/> Tôi đồng ý chia sẻ số điện thoại với người còn lại nếu họ cũng đồng ý.</label>
              </div>
              <div className="notice notice--warning"><Icon name="info" size={17}/><p>Khi tham gia, bạn sẽ chấp nhận vai trò đối ứng với người tạo. Bạn vẫn cần xác nhận riêng phiên bản điều kiện trong phòng.</p></div>
              {error && <p className="inline-error" role="alert">{error}</p>}
              <div className="field-grid">
                <Button type="button" variant="outline" onClick={() => { setRoomId(null); setError(""); }}>Đổi mã phòng</Button>
                <Button type="submit">Tham gia phòng</Button>
              </div>
            </div>
          </form>}
        </Card>
      </div>
    </div>
  );
}

export function JoinRoomPanel() {
  const { appMode } = useApp();

  return appMode === "api"
    ? <ApiJoinRoomPanel />
    : <MockJoinRoomPanel />;
}