import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Icon } from "@/components/ui/Icon";

const topics = [
  { title: "Tạo phòng giao dịch", text: "Chọn vai trò, nhập số tiền, sau đó điền thông tin và điều kiện. Phòng được tạo sẽ có mã và liên kết mời để chia sẻ với người còn lại." },
  { title: "Tham gia phòng", text: "Nhập mã phòng hoặc mở liên kết mời. Bạn sẽ xem tên giao dịch, giá trị và toàn bộ điều kiện trước khi chấp nhận." },
  { title: "Thống nhất điều kiện", text: "Hai bên phải chấp nhận cùng một phiên bản điều kiện. Nếu điều kiện được cập nhật, các bên cần xác nhận lại phiên bản mới." },
  { title: "Hoàn tất hoặc hoàn tiền", text: "Khi thanh toán đã được xác nhận, một trong hai bên có thể đề nghị hoàn tất hoặc hoàn tiền. Gửi đề nghị đồng nghĩa với việc đồng ý. Bên còn lại có thể đồng ý hoặc từ chối." },
  { title: "Chat và thông báo", text: "Sau khi cả hai đồng ý điều khoản và thanh toán mô phỏng được xác nhận, phòng mở một khung trao đổi chung gồm tin nhắn văn bản và sự kiện do hệ thống ghi nhận. Tin nhắn không thể sửa hoặc xóa trong phòng." },
  { title: "Tranh chấp", text: "Khi phòng đã mở trao đổi, mỗi bên có thể nêu lý do và mở tranh chấp. Chỉ người mở được rút yêu cầu. Các bước hoàn tất và xử lý tài chính tự động sẽ tạm dừng. Người quan sát chỉ xem, không quyết định thay hai bên." },
];

export default function Page() {
  return (
    <div className="page-stack">
      <SectionHeading eyebrow="Trung tâm trợ giúp" title="Bắt đầu thật dễ dàng" description="Các bước cơ bản để tạo phòng, thống nhất điều kiện và theo dõi giao dịch." />
      <div className="help-quick-grid">
        <Link href="/create" className="help-quick-card"><span><Icon name="plus" size={19}/></span><strong>Tạo giao dịch</strong><small>Bắt đầu phòng mới</small><Icon name="arrow-up-right" size={15}/></Link>
        <Link href="/join" className="help-quick-card"><span><Icon name="log-in" size={19}/></span><strong>Tham gia phòng</strong><small>Nhập mã hoặc link mời</small><Icon name="arrow-up-right" size={15}/></Link>
        <Link href="/recovery" className="help-quick-card"><span><Icon name="key" size={19}/></span><strong>Mã khôi phục</strong><small>Quản lý quyền truy cập</small><Icon name="arrow-up-right" size={15}/></Link>
      </div>
      <div className="faq-grid">
        <div className="faq-intro"><p className="eyebrow">Hướng dẫn sử dụng</p><h2>Cách sử dụng phòng</h2><p>Chọn một câu hỏi để xem hướng dẫn.</p><div className="notice notice--warning"><Icon name="info" size={17}/><p>Thanh toán chỉ được mô phỏng. Không dùng để thực hiện giao dịch tài chính hoặc lưu dữ liệu cá nhân thật.</p></div></div>
        <Card className="faq-list card--md">
          {topics.map((topic, index) => <details className="faq-item" key={topic.title} open={index === 0}><summary><span>{topic.title}</span><Icon name="chevron-down" size={15}/></summary><p>{topic.text}</p></details>)}
        </Card>
      </div>
    </div>
  );
}
