"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Icon } from "@/components/ui/Icon";
import styles from "./RoomStart.module.css";

export function RoomStart() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  function submitJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = joinCode.trim();
    if (code) router.push("/join?code=" + encodeURIComponent(code));
  }

  return (
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero__intro">
          <p className="eyebrow">Không gian giao dịch của bạn</p>
          <h1 id="home-title">Thỏa thuận rõ ràng.<br /><em>Theo dõi từng bước.</em></h1>
          <p>Tạo một phòng riêng cho giao dịch của bạn. Hai bên cùng xem điều kiện, trao đổi và theo dõi tiến trình tại một nơi.</p>
          <div className="home-hero__signals">
            <span className="home-hero__signal"><Icon name="shield-check" size={14}/> Lịch sử được ghi nhận</span>
            <span className="home-hero__signal"><Icon name="message" size={14}/> Trao đổi theo từng phòng</span>
          </div>
        </div>

        <div className="action-hub" aria-label="Thao tác giao dịch">
          <div className="action-hub__create">
            <div className="action-hub__icon"><Icon name="plus" size={22}/></div>
            <div>
              <h2>Bắt đầu một giao dịch mới</h2>
              <p>Chọn vai trò, nhập số tiền rồi bổ sung các điều kiện cùng đối tác.</p>
              <Link className="button button--outline button--md" href="/create">Tạo giao dịch <Icon name="arrow-right" size={16}/></Link>
            </div>
          </div>
          <div className="action-hub__join">
            <div>
              <div className="action-hub__icon"><Icon name="log-in" size={17}/></div>
              <h3><Link href="/join">Tham gia bằng mã</Link></h3>
              <p>Nhập mã phòng để xem trước điều khoản.</p>
            </div>
            <form className={`join-inline ${styles.join}`} onSubmit={submitJoin}>
              <input value={joinCode} onChange={(event) => setJoinCode(event.target.value)} placeholder="Ví dụ: LP-Ab12C" aria-label="Mã phòng giao dịch" />
              <button type="submit" disabled={!joinCode.trim()} aria-label="Tiếp tục tham gia"><Icon name="arrow-right" size={17}/></button>
            </form>
          </div>
          <div className="action-hub__join action-hub__join--help">
            <div>
              <div className="action-hub__icon"><Icon name="help" size={17}/></div>
              <h3>Chưa biết bắt đầu?</h3>
              <p>Xem cách tạo phòng và thống nhất điều kiện.</p>
            </div>
            <Link className="text-link" href="/help">Xem hướng dẫn <Icon name="arrow-up-right" size={13}/></Link>
          </div>
        </div>
      </section>
  );
}

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replaceAll("đ", "d");
}

export function matchesRoom(query: string, ...fields: string[]) {
  const text = normalize(fields.join(" "));
  return normalize(query.trim()).split(/\s+/).every(word => text.includes(word));
}
