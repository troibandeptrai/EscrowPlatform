import { SectionHeading } from "@/components/ui/SectionHeading";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Điều khoản sử dụng" };

export default function Page() {
  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Tài liệu prototype" title="Điều khoản sử dụng (bản nháp)" description="Nội dung này chỉ mô tả cách prototype hoạt động, chưa phải điều khoản pháp lý để vận hành dịch vụ thật." />
      <Card className="prose-card">
        <div className="notice notice--warning"><strong>Chưa phải điều khoản có hiệu lực.</strong><p>Trước khi phát hành dịch vụ thật, nội dung cần được rà soát bởi người có chuyên môn pháp lý và cập nhật theo mô hình vận hành được phê duyệt.</p></div>
        <h2>1. Phạm vi prototype</h2><p>Website hiện tại mô phỏng việc tạo phòng giao dịch, ghi nhận thỏa thuận, trao đổi và hiển thị trạng thái. Tất cả dữ liệu và kết quả thanh toán đều là dữ liệu thử nghiệm.</p>
        <h2>2. Vai trò của các bên</h2><p>Mỗi phòng có hai vai trò là Người mua và Người bán. Người tạo phòng chọn vai trò; bên còn lại tham gia bằng link mời hoặc mã phòng. Hai bên cần chấp nhận cùng một phiên bản điều kiện.</p>
        <h2>3. Thanh toán</h2><p>Prototype không kết nối ngân hàng, không thu tiền, không giữ tiền, không giải ngân và không hoàn tiền thật. Màn hình thanh toán chỉ phục vụ kiểm tra trải nghiệm người dùng.</p>
        <h2>4. Tranh chấp</h2><p>Khi một bên mở tranh chấp, các bước hoàn tất và xử lý tài chính tự động được tạm dừng. Người quan sát chỉ có quyền xem nội dung được phép và không có quyền quyết định thay hai bên.</p>
        <h2>5. Giới hạn của bản thử nghiệm</h2><p>Dữ liệu được lưu cục bộ trong trình duyệt. Không nhập thông tin ngân hàng, mã xác thực thật, thông tin cá nhân nhạy cảm hoặc nội dung giao dịch thực tế.</p>
      </Card>
    </div>
  );
}
