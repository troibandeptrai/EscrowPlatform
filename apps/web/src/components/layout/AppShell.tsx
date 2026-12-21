"use client";

import { ROOM_PREVIEW } from "@/lib/app-runtime";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/providers/AppProvider";
import { Brand } from "@/components/layout/Brand";
import { RecoveryCodeNotice } from "@/components/layout/RecoveryCodeNotice";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatRelative } from "@/lib/format";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, hydrated, persistenceWarning, unreadNotifications, markAllNotificationsRead, markNotificationRead, appMode, runtimeError } = useApp();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const notifications = state?.notificationPreferences.inAppEnabled ? state.notifications : [];
  const unread = notifications.filter((item) => !item.readAt);

  if (runtimeError) {
    return (
      <div className="app-loading">
        <div className="loader-mark"><Icon name="alert" size={25} /></div>
        <strong>Không thể khởi tạo phiên Backend</strong>
        <span>{runtimeError}</span>
        <Button onClick={() => window.location.reload()}>Thử kết nối lại</Button>
      </div>
    );
  }

  if (!hydrated || !state) {
    return <div className="app-loading"><div className="loader-mark"><Icon name="shield-check" size={25} /></div><strong>Đang chuẩn bị không gian giao dịch</strong><span>Đang tải dữ liệu mô phỏng trên thiết bị này…</span></div>;
  }

  return (
    <>
      <div className="app-frame">
        <div className="prototype-ribbon"><span className="prototype-ribbon__dot" /> {ROOM_PREVIEW ? "KIỂM THỬ PHÒNG · DỮ LIỆU MẪU · KHÔNG NHẬP THÔNG TIN THẬT" : appMode === "mock" ? "BẢN THỬ NGHIỆM · DỮ LIỆU MÔ PHỎNG · KHÔNG CÓ THANH TOÁN THẬT" : "API INTEGRATION · PHIÊN DANH TÍNH BACKEND · NGHIỆP VỤ GIAO DỊCH ĐANG TÍCH HỢP"}</div>
        <header className="app-header">
          <div className="app-header__inner">
            <Brand />
            <div className="app-header__tools">
              <Link href="/help" className={`utility-link${pathname === "/help" ? " is-active" : ""}`}><Icon name="help" size={17} /><span>Trợ giúp</span></Link>
              <button className={`icon-button notification-trigger${notificationsOpen ? " is-active" : ""}`} aria-label="Mở thông báo" onClick={() => setNotificationsOpen(true)}>
                <Icon name="bell" size={19} />
                {unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 9 ? "9+" : unreadNotifications}</span>}
              </button>
              <div className="profile-wrap">
                <button className="profile-trigger" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen}>
                  <span className="profile-avatar">Ẩ</span><span className="profile-trigger__copy"><strong>Danh tính ẩn danh</strong><small>Quản lý danh tính</small></span><Icon name="chevron-down" size={15}/>
                </button>
                {profileOpen && <div className="profile-menu">
                  <Link href="/recovery" onClick={() => setProfileOpen(false)}><Icon name="shield-check" size={16}/> Mã khôi phục</Link>
                  <Link href="/settings/notifications" onClick={() => setProfileOpen(false)}><Icon name="settings" size={16}/> Cài đặt thông báo</Link>
                  <Link href="/privacy" onClick={() => setProfileOpen(false)}><Icon name="file" size={16}/> Quyền riêng tư</Link>
                </div>}
              </div>
            </div>
          </div>
        </header>
        <main className="app-main">
          {persistenceWarning && <div className="notice notice--danger persistence-warning"><Icon name="alert" size={16}/><p>Trình duyệt không thể lưu dữ liệu prototype. Hạn chế tải lại trang cho đến khi xử lý dung lượng hoặc quyền lưu trữ.</p></div>}
          {children}
        </main>
        <footer className="app-footer">
          <div className="app-footer__inner">
            <div className="app-footer__brand"><Brand compact /><span>Ghi nhận rõ ràng từng bước giao dịch.</span></div>
            <div className="app-footer__links"><Link href="/help">Trợ giúp</Link><Link href="/terms">Điều khoản</Link><Link href="/privacy">Quyền riêng tư</Link><Link href="/settings/notifications">Thông báo</Link></div>
            <p>© {new Date().getFullYear()} · Bản prototype phục vụ kiểm thử giao diện.</p>
          </div>
        </footer>
      </div>
      <RecoveryCodeNotice />
      <Modal open={notificationsOpen} title="Thông báo" description="Cập nhật từ các phòng bạn tham gia." onClose={() => setNotificationsOpen(false)}>
        <div className="notification-list">
          {notifications.length === 0 ? <div className="empty-state empty-state--compact"><Icon name="bell" size={24}/><strong>Chưa có thông báo</strong><span>Khi có cập nhật, thông báo sẽ xuất hiện tại đây.</span></div> : notifications.map((item) => (
            <button className={`notification-item${item.readAt ? " is-read" : ""}`} key={item.id} onClick={() => { markNotificationRead(item.id); setNotificationsOpen(false); if (item.roomId) router.push(`/room/${item.roomId}`); }}>
              <span className="notification-item__icon"><Icon name={item.category === "CHAT" ? "message" : item.category === "PAYMENT" ? "wallet" : "activity"} size={17}/></span>
              <span className="notification-item__content"><strong>{item.title}</strong><span>{item.body}</span><small>{formatRelative(item.createdAt)}</small></span>
              {!item.readAt && <i className="unread-dot"/>}
            </button>
          ))}
        </div>
        {unread.length > 0 && <div className="modal__footer"><Button variant="outline" block onClick={markAllNotificationsRead}>Đánh dấu tất cả đã đọc</Button></div>}
      </Modal>
    </>
  );
}
