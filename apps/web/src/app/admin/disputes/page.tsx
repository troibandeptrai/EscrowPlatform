"use client";

import Link from "next/link";
import { ObserverDesk } from "@/features/disputes/ObserverDesk";
import { useApp } from "@/providers/AppProvider";

export default function AdminDisputesPage() {
  const { appMode, accessLevel } = useApp();
  const allowed = appMode === "api" && accessLevel === "ADMIN";
  return (
    <div className="page-stack">
      <Link className="text-link" href="/">← Quay lại trang chủ</Link>
      {allowed ? (
        <>
          <h1>Quan sát phòng giao dịch</h1>
          <ObserverDesk />
        </>
      ) : (
        <p role="alert">Phiên hiện tại không có quyền quan sát.</p>
      )}
    </div>
  );
}
