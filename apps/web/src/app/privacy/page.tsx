import { SectionHeading } from "@/components/ui/SectionHeading";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Quyền riêng tư" };

export default function Page() {
  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Thông tin sử dụng" title="Quyền riêng tư và dữ liệu" description="Phạm vi lưu trữ phụ thuộc vào chế độ bạn đang sử dụng." />
      <Card className="prose-card">
        <div className="notice notice--warning"><strong>Chỉ dùng dữ liệu giả.</strong><p>Không nhập thông tin ngân hàng thật, số điện thoại thật hoặc mã bí mật vào phòng.</p></div>
        <h2>1. Dữ liệu trên thiết bị</h2><p>Chế độ mô phỏng lưu các phòng mẫu trong trình duyệt. Xóa dữ liệu trang có thể làm mất quyền truy cập.</p>
        <h2>2. Phòng kết nối máy chủ</h2><p>Máy chủ lưu thông tin phòng, lịch sử trao đổi và sự kiện. Xóa dữ liệu trình duyệt không xóa các bản ghi trên máy chủ.</p>
        <h2>3. Quyền quan sát</h2><p>Quản trị viên được cấp quyền có thể xem phòng và lịch sử trao đổi ngay cả khi chưa có tranh chấp. Họ không được nhắn tin hay quyết định thay hai bên.</p>
        <h2>4. Thông tin liên hệ</h2><p>Hai bên chỉ chia sẻ số điện thoại với nhau khi cùng đồng ý. Trong phiên thử có hỗ trợ xem số mẫu, lượt xem của quản trị viên được ghi nhật ký.</p>
        <h2>5. Thông báo</h2><p>Trình duyệt cần được cấp quyền để hiển thị thông báo. Hệ thống chưa gửi email hoặc SMS.</p>
      </Card>
    </div>
  );
}
