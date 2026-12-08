import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { SectionHeading } from "@/components/ui/SectionHeading";
import { Icon } from "@/components/ui/Icon";

const topics = [
  { title: "Tạo phòng giao dịch", text: "Chọn vai trò, nhập số tiền, sau đó điền thông tin và điều kiện. Phòng được tạo sẽ có mã và link mời để chia sẻ với người còn lại." },
  { title: "Tham gia phòng", text: "Nhập mã phòng hoặc mở link mời. Bạn sẽ xem tên giao dịch, giá trị và toàn bộ điều kiện trước khi chấp nhận." },
  { title: "Thống nhất điều kiện", text: "Hai bên phải chấp nhận cùng một phiên bản điều kiện. Nếu điều kiện được cập nhật, các bên cần xác nhận lại phiên bản mới." },
  { title: "Thời hạn bàn giao và kiểm tra", text: "Thời gian bàn giao bắt đầu sau khi điều kiện được đồng ý và thanh toán được xác nhận. Thời gian kiểm tra bắt đầu khi người bán ghi nhận đã bàn giao." },
  { title: "Gia hạn", text: "Chỉ thời gian bàn giao được gia hạn. Một bên gửi đề nghị, bên còn lại cần đồng ý. Có thể gia hạn nhiều lần và thời hạn mới không được ngắn hơn thời hạn hiện tại." },
  { title: "Chat và thông báo", text: "Mỗi phòng có dòng thời gian riêng gồm tin nhắn văn bản và sự kiện do hệ thống ghi nhận. Tin nhắn không thể sửa hoặc xóa trong MVP." },
  { title: "Tranh chấp", text: "Một trong hai bên có thể mở tranh chấp. Các bước hoàn tất và xử lý tài chính tự động sẽ tạm dừng. Người quan sát chỉ xem, không quyết định thay hai bên." },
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
        <div className="faq-intro"><p className="eyebrow">Hướng dẫn sử dụng</p><h2>Mọi thứ bạn cần biết, ở một nơi.</h2><p>Đọc hướng dẫn trước khi dùng dữ liệu thử nghiệm. Các chức năng thanh toán trong prototype không chuyển tiền thật.</p><div className="notice notice--warning"><Icon name="info" size={17}/><p>Đây là bản prototype. Không dùng để thực hiện giao dịch tài chính hoặc lưu dữ liệu cá nhân thật.</p></div></div>
        <Card className="faq-list card--md">
          {topics.map((topic, index) => <details className="faq-item" key={topic.title} open={index === 0}><summary><span>{topic.title}</span><Icon name="chevron-down" size={15}/></summary><p>{topic.text}</p></details>)}
        </Card>
      </div>
    </div>
  );
}
