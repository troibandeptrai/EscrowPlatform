"use client";

import { useState } from "react";
import { useApp } from "@/providers/AppProvider";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Modal } from "@/components/ui/Modal";

export function RecoveryCodeNotice() {
  const { pendingRecoveryCode, acknowledgeRecoveryCode } = useApp();
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const copy = async () => {
    if (!pendingRecoveryCode) return;
    try {
      await navigator.clipboard.writeText(pendingRecoveryCode);
      setCopied(true);
      setCopyError(false);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <Modal
      open={Boolean(pendingRecoveryCode)}
      title="Lưu mã khôi phục danh tính"
      description="Mã này chỉ hiển thị một lần. Hãy lưu ở nơi riêng tư mà bạn kiểm soát."
      dismissible={false}
    >
      <div className="recovery-code-box">
        <div className="recovery-code-box__label"><Icon name="key" size={15} /> MÃ KHÔI PHỤC CỦA BẠN</div>
        <code>{pendingRecoveryCode}</code>
        <Button variant="outline" block leadingIcon={<Icon name="copy" size={16} />} onClick={copy}>{copied ? "Đã sao chép" : "Sao chép mã"}</Button>
      </div>
      <div className="notice notice--warning"><Icon name="alert" size={18} /><p>Không gửi mã này qua chat, email hoặc cho người khác. Người có mã có thể khôi phục quyền truy cập danh tính demo.</p></div>
      {copyError && <p className="field__hint field__hint--error">Không thể tự sao chép. Hãy chọn và sao chép mã thủ công.</p>}
      <label className="checkbox-row"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /> Tôi đã lưu mã khôi phục ở nơi an toàn.</label>
      <Button block disabled={!confirmed} onClick={acknowledgeRecoveryCode}>Đã lưu, tiếp tục</Button>
      <p className="fine-print">Đây là mã demo được tạo trên trình duyệt. Bản thật sẽ được cấp và xác minh bởi Backend; không dùng mã này cho giao dịch thật.</p>
    </Modal>
  );
}
