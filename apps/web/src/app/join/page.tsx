import { Suspense } from "react";
import { JoinRoomPanel } from "@/features/join/JoinRoomPanel";

export const metadata = { title: "Tham gia giao dịch" };

export default function Page() {
  return (
    <Suspense fallback={<div className="app-loading"><strong>Đang tải biểu mẫu tham gia...</strong></div>}>
      <JoinRoomPanel />
    </Suspense>
  );
}
