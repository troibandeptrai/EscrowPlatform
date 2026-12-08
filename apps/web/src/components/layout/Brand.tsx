import Link from "next/link";
import { Icon } from "@/components/ui/Icon";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={`brand${compact ? " brand--compact" : ""}`} aria-label="Về trang chủ">
      <span className="brand__mark"><Icon name="arrow-right" size={18} /></span>
      <span className="brand__copy"><strong>Giao dịch</strong><small>NỀN TẢNG TRUNG GIAN</small></span>
    </Link>
  );
}
