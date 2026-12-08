import { SectionHeading } from "@/components/ui/SectionHeading";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Quyền riêng tư" };

export default function Page() {
  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Tài liệu prototype" title="Quyền riêng tư và dữ liệu" description="Mô tả cách bản frontend thử nghiệm lưu và hiển thị dữ liệu. Đây chưa phải chính sách bảo mật của dịch vụ thật." />
      <Card className="prose-card">
        <div className="notice notice--warning"><strong>Chỉ dùng dữ liệu giả.</strong><p>Prototype lưu dữ liệu trong localStorage của trình duyệt hiện tại. Dữ liệu có thể mất khi xóa dữ liệu trang hoặc đổi trình duyệt.</p></div>
        <h2>1. Danh tính ẩn danh</h2><p>Frontend tạo một mã danh tính demo và mô phỏng mã khôi phục. Trong hệ thống thật, mã khôi phục phải được tạo và xác minh tại Backend, lưu dưới dạng verifier/hash và có giới hạn thử.</p>
        <h2>2. Số điện thoại</h2><p>Số điện thoại nhập trong prototype là thông tin liên hệ chưa xác minh. Số chỉ được hiển thị cho Buyer và Seller khi cả hai cùng đồng ý. Người quan sát tranh chấp không được xem số điện thoại.</p>
        <h2>3. Email và thông báo</h2><p>Email là tùy chọn. Prototype chỉ mô phỏng xác minh bằng link, chưa gửi email thật. Thông báo trình duyệt chỉ hoạt động sau khi người dùng cấp quyền. SMS không được sử dụng.</p>
        <h2>4. Chat và sự kiện</h2><p>Tin nhắn văn bản và sự kiện hệ thống được lưu trong dữ liệu demo của trình duyệt. Bản thật cần lưu trữ phía server, áp dụng kiểm soát truy cập theo từng phòng và có lịch lưu trữ được phê duyệt.</p>
        <h2>5. Quyền truy cập</h2><p>Giao diện chỉ mô phỏng phân quyền. Kiểm tra quyền thực sự phải được thực hiện ở Backend cho mọi request, bao gồm REST API và WebSocket.</p>
        <h2>6. Xóa dữ liệu demo</h2><p>Chức năng “Làm mới dữ liệu mẫu” trên trang chủ tạo lại bộ dữ liệu thử nghiệm cục bộ. Nó không xóa dữ liệu trên bất kỳ hệ thống máy chủ nào vì prototype chưa có Backend.</p>
      </Card>
    </div>
  );
}
