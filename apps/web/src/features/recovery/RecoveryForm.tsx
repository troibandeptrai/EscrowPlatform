"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useApp } from "@/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";

export function RecoveryForm() {
  const { state, checkRecoveryCode, rotateRecoveryCode, appMode } = useApp();
  const [code, setCode] = useState("");
  const [result, setResult] = useState<"idle" | "valid" | "invalid">("idle");
  const [checking, setChecking] = useState(false);

  if (appMode === "api") {
    return (
      <div className="page-stack">
        <SectionHeading
          eyebrow="Bảo vệ danh tính"
          title="Khôi phục danh tính chưa được bật"
          description="Backend Identity hiện mới hỗ trợ tạo session, đọc danh tính và thu hồi session."
        />
        <Card className="card--md">
          <div className="notice notice--info">
            <Icon name="info" size={17}/>
            <p>Recovery Code chưa có API phát hành, xác minh hoặc xoay mã. Vì vậy màn hình recovery local được khóa trong API mode để tránh tạo cảm giác dữ liệu đã được lưu ở Backend.</p>
          </div>
          <Link href="/">Về trang chủ</Link>
        </Card>
      </div>
    );
  }

  const verify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChecking(true);
    const valid = await checkRecoveryCode(code);
    setResult(valid ? "valid" : "invalid");
    setChecking(false);
  };

  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Bảo vệ danh tính" title="Mã khôi phục" description="Mã khôi phục giúp lấy lại quyền truy cập danh tính khi không còn phiên trình duyệt cũ. Giữ mã ở nơi riêng tư." />
      <div className="settings-layout">
        <Card className="settings-nav">
          <Link href="/recovery" className="is-active"><Icon name="key" size={16}/> Mã khôi phục</Link>
          <Link href="/settings/notifications"><Icon name="bell" size={16}/> Thông báo</Link>
          <Link href="/privacy"><Icon name="shield" size={16}/> Quyền riêng tư</Link>
        </Card>
        <div className="settings-content">
          <Card className="card--md">
            <div className="panel-title"><div><h2>Danh tính hiện tại</h2><p>Mã nhận diện nội bộ của danh tính ẩn danh trên trình duyệt này.</p></div><span className="participant-avatar"><Icon name="user" size={16}/></span></div>
            <div className="summary-row"><span>Principal ID</span><strong>{state?.principal.id ?? "—"}</strong></div>
            <div className="summary-row"><span>Ngày tạo</span><strong>{state?.principal.createdAt ? new Date(state.principal.createdAt).toLocaleString("vi-VN") : "—"}</strong></div>
            <div className="summary-row"><span>Mã khôi phục</span><strong>{state?.principal.recoveryCodeAcknowledged ? "Đã cấp · chỉ hiển thị một lần" : "Chưa lưu"}</strong></div>
          </Card>
          <Card className="card--md">
            <div className="panel-title"><div><h2>Kiểm tra mã khôi phục</h2><p>Kiểm tra mã trong dữ liệu prototype hiện có trên trình duyệt.</p></div><Badge tone="warning">Demo local</Badge></div>
            <form className="stack" onSubmit={verify}>
              <Field label="Mã khôi phục" name="recovery-code" value={code} onChange={(event) => { setCode(event.target.value.toUpperCase().replace(/\s/g, "")); setResult("idle"); }} placeholder="Nhập mã khôi phục" autoComplete="off" required />
              {result === "valid" && <div className="notice"><Icon name="check-circle" size={16}/><p>Mã khớp với danh tính đang lưu trên trình duyệt này. Đây chưa phải luồng khôi phục giữa hai thiết bị.</p></div>}
              {result === "invalid" && <p className="inline-error">Mã không khớp hoặc không tồn tại trong dữ liệu demo hiện tại.</p>}
              <Button type="submit" block disabled={checking}>{checking ? "Đang kiểm tra…" : "Kiểm tra mã"}</Button>
            </form>
            <div className="divider" style={{ margin: "18px 0" }}/>
            <div className="stack">
              <div><h3 className="subheading">Tạo mã mới</h3><p className="field__hint">Mã hiện tại sẽ bị thay thế. Mã mới chỉ hiển thị một lần và cần được lưu lại.</p></div>
              <Button variant="outline" leadingIcon={<Icon name="refresh" size={15}/>} onClick={() => void rotateRecoveryCode()}>Cấp mã khôi phục mới</Button>
            </div>
          </Card>
          <div className="notice notice--warning"><Icon name="info" size={17}/><p>Prototype chỉ lưu dữ liệu trong localStorage của trình duyệt. Khôi phục trên thiết bị khác cần Backend lưu verifier, kiểm tra mã, xoay mã và thu hồi phiên cũ. Không dùng luồng demo này để bảo vệ giao dịch hoặc dữ liệu thật.</p></div>
        </div>
      </div>
    </div>
  );
}
