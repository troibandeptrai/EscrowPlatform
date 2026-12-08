import { SectionHeading } from "@/components/ui/SectionHeading";
import { Card } from "@/components/ui/Card";

export const metadata = { title: "Điều khoản sử dụng" };

export default function Page() {
  return (
    <div className="page-stack">
      <SectionHeading
        eyebrow="Tài liệu prototype"
        title="Điều khoản sử dụng (bản nháp)"
        description="Các nguyên tắc dự kiến dành cho người tham gia. Nội dung này chưa phải điều khoản pháp lý để vận hành dịch vụ thật."
      />
      <Card className="prose-card">
        <div className="notice notice--warning">
          <strong>Chưa phải điều khoản có hiệu lực.</strong>
          <p>
            Đây là nội dung định hướng cho bản thử nghiệm giao diện. Trước khi phát hành dịch vụ thật,
            toàn bộ điều khoản cần được rà soát pháp lý, xác định rõ chủ thể vận hành và cập nhật theo
            quy trình xử lý giao dịch được phê duyệt.
          </p>
        </div>

        <h2>1. Phạm vi và trạng thái prototype</h2>
        <p>
          Website hiện tại mô phỏng việc tạo phòng giao dịch, ghi nhận điều kiện, trao đổi giữa hai bên
          và hiển thị các trạng thái của một quy trình giao dịch. Dữ liệu được lưu trong trình duyệt đang
          sử dụng; prototype chưa cung cấp đồng bộ đa thiết bị hoặc dịch vụ lưu ký tài sản.
        </p>

        <h2>2. Hành vi và giao dịch không được phép</h2>
        <p>
          Khi dịch vụ được vận hành chính thức, người tham gia không được sử dụng nền tảng để thực hiện,
          hỗ trợ hoặc che giấu các hành vi trái pháp luật. Các nhóm hành vi dự kiến bị cấm bao gồm:
        </p>
        <ul>
          <li>Trao đổi hàng hóa hoặc dịch vụ bị pháp luật cấm; hàng giả, hàng xâm phạm quyền sở hữu trí tuệ hoặc tài sản không có quyền định đoạt.</li>
          <li>Gian lận, lừa đảo, giả mạo danh tính, chiếm đoạt tài khoản hoặc cố ý cung cấp thông tin sai lệch để gây thiệt hại cho bên còn lại.</li>
          <li>Che giấu nguồn gốc tài sản, hợp thức hóa giao dịch bất hợp pháp hoặc hỗ trợ hoạt động tài chính trái pháp luật.</li>
          <li>Giao dịch hàng hóa, dịch vụ thuộc nhóm bị cấm hoặc hạn chế bởi pháp luật, quy định thanh toán hay chính sách của nhà cung cấp liên quan.</li>
          <li>Thu thập, công khai hoặc sử dụng thông tin cá nhân của người khác khi chưa có căn cứ và sự cho phép phù hợp.</li>
          <li>Cố ý truy cập phòng không thuộc quyền của mình, can thiệp dữ liệu, làm gián đoạn hoặc phá hoại hoạt động của hệ thống.</li>
        </ul>

        <h2>3. Trách nhiệm của người mua và người bán</h2>
        <p>
          Người mua và người bán cần cung cấp trung thực mô tả hàng hóa hoặc dịch vụ, giá trị giao dịch,
          điều kiện bàn giao và thời hạn đã thỏa thuận. Mỗi bên có trách nhiệm đọc kỹ nội dung trước khi
          chấp nhận. Khi điều kiện được thay đổi, các bên phải xem xét và chấp nhận cùng một phiên bản mới.
        </p>
        <p>
          Không chia sẻ link mời hoặc thông tin khôi phục danh tính cho người không có trách nhiệm tham gia.
          Không đưa thông tin ngân hàng, mã xác thực, mật khẩu hoặc dữ liệu cá nhân nhạy cảm vào nội dung
          trao đổi của prototype.
        </p>

        <h2>4. Mã phòng và link mời</h2>
        <p>
          Mã phòng được dùng để tra cứu hoặc nhận diện phòng. Mã phòng không phải bằng chứng xác thực danh
          tính và không tự nó cấp quyền tham gia. Link mời là thông tin truy cập riêng; người tạo hoặc người
          được phép chia sẻ chỉ nên gửi link này cho đúng người dự kiến tham gia.
        </p>

        <h2>5. Thanh toán và xử lý tài chính</h2>
        <p>
          Prototype không kết nối ngân hàng hoặc cổng thanh toán, không thu tiền, không giữ tiền, không
          giải ngân và không hoàn tiền thật. Mọi số dư, mã tham chiếu, trạng thái xác nhận và hướng dẫn
          thanh toán hiển thị trong bản thử nghiệm đều là dữ liệu mô phỏng. Không chuyển tiền dựa trên
          thông tin hiển thị từ prototype.
        </p>

        <h2>6. Tranh chấp và quyền quan sát</h2>
        <p>
          Trong mô hình dự kiến, mỗi bên có thể mở tranh chấp và các bước xử lý tài chính sẽ tạm dừng
          trong thời gian tranh chấp được xem xét. Người quan sát được phân quyền chỉ nhằm xem thông tin
          được phép; họ không được sửa điều kiện, gửi tin nhắn thay hai bên hoặc tự quyết định kết quả tài chính.
        </p>

        <h2>7. Dữ liệu và giới hạn sử dụng</h2>
        <p>
          Dữ liệu prototype hiện được lưu cục bộ trong trình duyệt và có thể mất khi người dùng xóa dữ liệu
          trình duyệt hoặc đổi thiết bị. Không sử dụng bản thử nghiệm cho giao dịch thực tế, không nhập dữ
          liệu thanh toán thật, bí mật xác thực hoặc thông tin nhạy cảm. Việc hiển thị giao diện không đồng
          nghĩa dịch vụ lưu ký, bảo đảm thanh toán hay bảo vệ giao dịch đã được cung cấp.
        </p>
      </Card>
    </div>
  );
}