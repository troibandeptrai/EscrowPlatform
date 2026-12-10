"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useApp } from "@/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Badge } from "@/components/ui/Badge";

export function NotificationSettings() {
  const { state, updateNotificationPreferences, verifyDemoEmail, appMode } = useApp();
  const preferences = state?.notificationPreferences;
  const [email, setEmail] = useState(preferences?.emailAddress ?? "");
  const [saved, setSaved] = useState(false);
  const [browserMessage, setBrowserMessage] = useState("");

  if (appMode === "api") {
    return (
      <div className="page-stack">
        <SectionHeading
          eyebrow="Cập nhật giao dịch"
          title="Thông báo Backend chưa được tích hợp"
          description="Các cài đặt thông báo hiện tại chỉ thuộc prototype local."
        />
        <Card className="card--md">
          <div className="notice notice--info">
            <Icon name="info" size={17}/>
            <p>API mode chưa lưu notification preferences hoặc gửi thông báo qua Backend. Màn hình cài đặt local được khóa để tránh hiển thị trạng thái lưu không có thật.</p>
          </div>
          <Link href="/">Về trang chủ</Link>
        </Card>
      </div>
    );
  }

  const requestBrowser = async () => {
    if (!("Notification" in window)) { setBrowserMessage("Trình duyệt này chưa hỗ trợ thông báo."); return; }
    let permission: NotificationPermission;
    try {
      permission = await Notification.requestPermission();
    } catch {
      setBrowserMessage("Không thể yêu cầu quyền thông báo trong môi trường hiện tại.");
      return;
    }
    if (permission === "granted") {
      updateNotificationPreferences({ browserEnabled: true });
      setBrowserMessage("Đã cấp quyền thông báo cho trình duyệt này.");
      new Notification("Thông báo đã được bật", { body: "Đây là thông báo thử nghiệm của prototype." });
    } else {
      updateNotificationPreferences({ browserEnabled: false });
      setBrowserMessage(permission === "denied" ? "Bạn đã từ chối quyền thông báo trong trình duyệt." : "Chưa cấp quyền thông báo.");
    }
  };

  const saveEmail = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    updateNotificationPreferences({ emailAddress: email.trim(), emailVerified: false, emailEnabled: false });
    setSaved(true);
  };

  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Tùy chỉnh cập nhật" title="Cài đặt thông báo" description="Chọn cách nhận thông tin khi có hoạt động mới trong các phòng giao dịch của bạn." />
      <div className="settings-layout">
        <Card className="settings-nav">
          <Link href="/recovery"><Icon name="key" size={16}/> Mã khôi phục</Link>
          <Link href="/settings/notifications" className="is-active"><Icon name="bell" size={16}/> Thông báo</Link>
          <Link href="/privacy"><Icon name="shield" size={16}/> Quyền riêng tư</Link>
        </Card>
        <div className="settings-content">
          <Card className="card--md">
            <div className="panel-title"><div><h2>Thông báo trong website</h2><p>Luôn hiển thị ở biểu tượng chuông và số chưa đọc.</p></div><Badge tone={preferences?.inAppEnabled ? "success" : "neutral"}>{preferences?.inAppEnabled ? "Đang bật" : "Đang tắt"}</Badge></div>
            <div className="settings-row"><div className="settings-row__copy"><strong>Thông báo trong website</strong><span>Thông báo tham gia phòng, tin nhắn, thanh toán và trạng thái giao dịch.</span></div><button className={`switch${preferences?.inAppEnabled ? " is-on" : ""}`} aria-label="Bật thông báo trong website" aria-pressed={preferences?.inAppEnabled} onClick={() => updateNotificationPreferences({ inAppEnabled: !preferences?.inAppEnabled })}/></div>
          </Card>
          <Card className="card--md">
            <div className="panel-title"><div><h2>Thông báo trình duyệt</h2><p>Chỉ gửi sau khi bạn cấp quyền cho trình duyệt.</p></div><Badge tone={preferences?.browserEnabled ? "success" : "neutral"}>{preferences?.browserEnabled ? "Đã bật" : "Chưa bật"}</Badge></div>
            <div className="settings-row"><div className="settings-row__copy"><strong>Cho phép thông báo trên thiết bị</strong><span>Prototype chỉ gửi một thông báo thử để kiểm tra quyền.</span></div><Button size="sm" variant="outline" onClick={requestBrowser}>Kiểm tra quyền</Button></div>
            {browserMessage && <p className="field__hint">{browserMessage}</p>}
          </Card>
          <Card className="card--md">
            <div className="panel-title"><div><h2>Thông báo Email</h2><p>Email là tùy chọn; phải xác minh trước khi bật gửi thông báo.</p></div><Badge tone={preferences?.emailVerified ? "success" : "neutral"}>{preferences?.emailVerified ? "Đã xác minh" : "Chưa xác minh"}</Badge></div>
            <form className="stack" onSubmit={saveEmail}>
              <Field label="Địa chỉ Email" name="notification-email" type="email" value={email} required onChange={(event) => { setEmail(event.target.value); setSaved(false); }} placeholder="ban@example.com" hint="Đây là bản demo; chưa có email nào được gửi đi." />
              <Button type="submit" variant="outline" disabled={!email.trim()}>Lưu địa chỉ Email</Button>
              {saved && <p className="inline-success">Đã lưu địa chỉ trong dữ liệu demo. Bạn có thể mô phỏng bước xác minh tiếp theo.</p>}
              {preferences?.emailAddress && !preferences.emailVerified && <div className="notice notice--warning"><Icon name="mail" size={16}/><p>Địa chỉ chưa xác minh. Trong bản thật, hệ thống sẽ gửi một link xác minh. Nút dưới chỉ mô phỏng việc người dùng đã mở link đó.</p></div>}
              {preferences?.emailAddress && !preferences.emailVerified && <Button type="button" onClick={verifyDemoEmail}>Mô phỏng xác minh Email</Button>}
              {preferences?.emailVerified && <div className="notice"><Icon name="check-circle" size={16}/><p>Email demo đã được đánh dấu xác minh. Có thể bật/tắt nhận thông báo bằng cấu hình bên dưới.</p></div>}
              {preferences?.emailVerified && <div className="settings-row"><div className="settings-row__copy"><strong>Nhận thông báo qua Email</strong><span>Không gửi nội dung nhạy cảm trong email.</span></div><button className={`switch${preferences.emailEnabled ? " is-on" : ""}`} aria-label="Bật thông báo email" aria-pressed={preferences.emailEnabled} onClick={() => updateNotificationPreferences({ emailEnabled: !preferences.emailEnabled })}/></div>}
            </form>
          </Card>
          <div className="notice notice--info"><Icon name="info" size={17}/><p>SMS không được sử dụng. Nội dung thông báo trình duyệt và email cần hạn chế thông tin cá nhân, số tiền và dữ liệu giao dịch nhạy cảm.</p></div>
        </div>
      </div>
    </div>
  );
}
