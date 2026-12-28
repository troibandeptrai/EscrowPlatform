"use client";

import { ROOM_PREVIEW } from "@/lib/app-runtime";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useApp } from "@/providers/AppProvider";
import { RoomStart } from "@/features/home/RoomStart";
import { Brand } from "@/components/layout/Brand";
import { RecoveryCodeNotice } from "@/components/layout/RecoveryCodeNotice";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { formatRelative } from "@/lib/format";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, hydrated, accessLevel, persistenceWarning, unreadNotifications, markAllNotificationsRead, markNotificationRead, appMode, runtimeError } = useApp();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profile = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!profileOpen) return;
    function dismiss(event: Event) {
      if (event.target instanceof Node && !profile.current?.contains(event.target)) setProfileOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setProfileOpen(false);
        profile.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [profileOpen]);
  const notifications = state?.notificationPreferences.inAppEnabled ? state.notifications : [];
  const unread = notifications.filter((item) => !item.readAt);

  if (runtimeError) {
    const publicPage = ["/help", "/privacy", "/terms"].includes(pathname);
    return <div className="app-frame">
      <header className="app-header"><div className="app-header__inner">
        <Brand/><Link href="/help" className="utility-link">Trợ giúp</Link>
      </div></header>
      <main className="app-main page-stack">
        {pathname === "/" && <RoomStart/>}
        <section role="alert" className="connection-panel">
          <Icon name="alert" size={20}/>
          <div><h2>Chưa kết nối được với máy chủ</h2>
            <p>Phòng và thông tin riêng tư tạm ẩn. Kiểm tra kết nối rồi thử lại.</p></div>
          <Button variant="outline" onClick={() => window.location.reload()}>Thử kết nối lại</Button>
        </section>
        {publicPage ? children : pathname !== "/" && <Link href="/" className="text-link">Về trang chủ</Link>}
      </main>
    </div>;
  }

  if (!hydrated || !state) {
    return <div className="app-loading"><div className="loader-mark"><Icon name="shield-check" size={25} /></div><strong>Đang chuẩn bị không gian giao dịch</strong><span>Đang tải dữ liệu của bạn…</span></div>;
  }

  return (
    <>
      <div className="app-frame">
        <a className="skip-main" href="#main-content">Đến nội dung chính</a>
        <div className="prototype-ribbon"><span className="prototype-ribbon__dot" /> {ROOM_PREVIEW ? "KIỂM THỬ PHÒNG · DỮ LIỆU MẪU · KHÔNG NHẬP THÔNG TIN THẬT" : appMode === "mock" ? "BẢN THỬ NGHIỆM · DỮ LIỆU MÔ PHỎNG · KHÔNG CÓ THANH TOÁN THẬT" : "Thanh toán mô phỏng · Không chuyển tiền hoặc nhập thông tin thật"}</div>
        <header className="app-header">
          <div className="app-header__inner">
            <Brand />
            <div className="app-header__tools">
              {accessLevel === "ADMIN" && !pathname.startsWith("/admin") && <Link href="/admin" className="admin-entry" aria-label="Trung tâm quản trị"><Icon name="shield-check" size={17}/><span>Quản trị</span></Link>}
              <Link href="/help" aria-label="Trợ giúp" className={`utility-link${pathname === "/help" ? " is-active" : ""}`}><Icon name="help" size={17} /><span>Trợ giúp</span></Link>
              {appMode === "api" ? <Link href="/settings/notifications" className="icon-button" aria-label="Cài đặt thông báo"><Icon name="bell" size={19}/></Link> :
              <button className={`icon-button notification-trigger${notificationsOpen ? " is-active" : ""}`} aria-label="Mở thông báo" onClick={() => setNotificationsOpen(true)}>
                <Icon name="bell" size={19} />
                {unreadNotifications > 0 && <span className="notification-count">{unreadNotifications > 9 ? "9+" : unreadNotifications}</span>}
              </button>}
              <div className="profile-wrap" ref={profile}>
                <button className="profile-trigger" aria-label="Quản lý danh tính" onClick={() => setProfileOpen((value) => !value)} aria-expanded={profileOpen}>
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
        <main className="app-main" id="main-content" tabIndex={-1}>
          {persistenceWarning && <div className="notice notice--danger persistence-warning"><Icon name="alert" size={16}/><p>Trình duyệt không thể lưu dữ liệu trên thiết bị. Hạn chế tải lại trang cho đến khi xử lý dung lượng hoặc quyền lưu trữ.</p></div>}
          {children}
        </main>
        <footer className="app-footer">
          <div className="app-footer__inner">
            <div className="app-footer__brand"><Brand compact /><span>Ghi nhận rõ ràng từng bước giao dịch.</span></div>
            <div className="app-footer__links"><Link href="/help">Trợ giúp</Link><Link href="/terms">Điều khoản</Link><Link href="/privacy">Quyền riêng tư</Link><Link href="/settings/notifications">Thông báo</Link></div>
            <p>© {new Date().getFullYear()} · LowPay</p>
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
