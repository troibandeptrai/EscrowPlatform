import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";

export default function NotFound() {
  return <div className="not-found"><Card className="not-found__card"><span className="not-found__icon"><Icon name="search" size={25}/></span><p className="eyebrow">404 · Không tìm thấy</p><h1>Trang này không tồn tại</h1><p>Đường dẫn có thể đã thay đổi hoặc không còn khả dụng.</p><Link href="/" className="button button--primary button--md">Về trang chủ</Link></Card></div>;
}
