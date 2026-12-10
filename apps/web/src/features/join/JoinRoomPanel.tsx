"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useApp } from "@/providers/AppProvider";
import { ApiJoinRoomPanel } from "@/features/join/ApiJoinRoomPanel";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Icon } from "@/components/ui/Icon";
import { formatMoney, formatDateTime } from "@/lib/format";
import { getRoomCodeCandidate } from "@/lib/room-reference";
import type { ParticipantRole } from "@/domain/models";

function MockJoinRoomPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { state, joinRoom } = useApp();
  const [codeOrLink, setCodeOrLink] = useState(() => searchParams.get("code") ?? "");
  const [roomId, setRoomId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [phoneShareConsent, setPhoneShareConsent] = useState(false);
  const [error, setError] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);


  const room = useMemo(() => {
    if (!state || !roomId) return undefined;
    return state.rooms.find((item) => item.id === roomId);
  }, [state, roomId]);

  const preview = () => {
    if (!state || !codeOrLink.trim()) { setError("Nhß║¡p m├ú ph├▓ng hoß║╖c d├ín link tham gia."); return; }
    setLoadingPreview(true);
    const roomCode = getRoomCodeCandidate(codeOrLink);
    const found = roomCode
      ? state.rooms.find((item) => item.code === roomCode && !item.codeReleasedAt)
      : undefined;
    setLoadingPreview(false);
    if (!roomCode) { setError("M├ú ph├▓ng kh├┤ng hß╗úp lß╗ç. ─Éß╗ïnh dß║íng: LP-xxxxx."); return; }
    if (!found) { setError("Kh├┤ng t├¼m thß║Ñy ph├▓ng hoß║╖c m├ú ph├▓ng kh├┤ng c├▓n hiß╗çu lß╗▒c."); return; }
    if (state.participants.some((item) => item.roomId === found.id && item.principalId === state.principal.id)) {
      setError("Danh t├¡nh hiß╗çn tß║íi ─æ├ú tham gia ph├▓ng n├áy."); return;
    }
    if (found.codeReleasedAt || found.joinCodeClaimedAt || (found.buyerParticipantId && found.sellerParticipantId)) {
      setError("M├ú ph├▓ng ─æ├ú ─æ╞░ß╗úc sß╗¡ dß╗Ñng. Ph├▓ng kh├┤ng c├▓n nhß║¡n ng╞░ß╗¥i tham gia."); return;
    }
    if (found.status !== "WAITING_FOR_PARTICIPANT" || new Date(found.setupExpiresAt).getTime() <= Date.now()) {
      setError("Ph├▓ng ─æ├ú hß║┐t hß║ín hoß║╖c kh├┤ng c├▓n nhß║¡n ng╞░ß╗¥i tham gia."); return;
    }
    setRoomId(found.id);
    setError("");
  };

  const submitJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!room) return;
    if (!displayName.trim()) { setError("Nhß║¡p t├¬n hiß╗ân thß╗ï ─æß╗â hai b├¬n dß╗à nhß║¡n biß║┐t."); return; }
    const digits = phoneNumber.replace(/\D/g, "");
    if (digits.length < 8 || digits.length > 15) { setError("Sß╗æ ─æiß╗çn thoß║íi cß║ºn c├│ tß╗½ 8 ─æß║┐n 15 chß╗» sß╗æ."); return; }
    const roomCode = getRoomCodeCandidate(codeOrLink);
    if (!roomCode) { setError("M├ú ph├▓ng kh├┤ng hß╗úp lß╗ç."); return; }
    const result = joinRoom({ roomCode, displayName: displayName.trim(), phoneNumber: phoneNumber.trim(), phoneShareConsent });
    if (result.error) { setError(result.error); return; }
    if (result.roomId) router.push(`/room/${result.roomId}?joined=1`);
  };

  const creatorRole: ParticipantRole = room?.buyerParticipantId ? "BUYER" : "SELLER";
  const joiningRole: ParticipantRole = creatorRole === "BUYER" ? "SELLER" : "BUYER";
  const creator = room && state ? state.participants.find((item) => item.roomId === room.id && item.principalId === room.creatorPrincipalId) : undefined;

  return (
    <div className="page-stack">
      <div className="page-breadcrumb"><Link href="/">Trang chß╗º</Link><Icon name="arrow-right" size={12}/><span>Tham gia giao dß╗ïch</span></div>
      <div className="join-layout">
        <section className="join-visual">
          <div>
            <Badge tone="success">THAM GIA PH├ÆNG</Badge>
            <h2>─É╞░ß╗úc mß╗¥i v├áo mß╗Öt giao dß╗ïch?</h2>
            <p>Nhß║¡p m├ú ph├▓ng hoß║╖c d├ín link c├│ chß╗⌐a c├╣ng m├ú. Ng╞░ß╗¥i ─æß║ºu ti├¬n tham gia th├ánh c├┤ng sß║╜ nhß║¡n vß╗ï tr├¡ c├▓n trß╗æng.</p>
          </div>
          <div className="join-visual__steps">
            <div className="join-visual__step"><span>1</span> T├¼m ─æ├║ng ph├▓ng giao dß╗ïch</div>
            <div className="join-visual__step"><span>2</span> Xem vai tr├▓ v├á ─æiß╗üu kiß╗çn</div>
            <div className="join-visual__step"><span>3</span> ─Éß╗ông ├╜ hoß║╖c tß╗½ chß╗æi tham gia</div>
          </div>
        </section>
        <Card className="join-form-card">
          <h2>{room ? "Xem th├┤ng tin ph├▓ng" : "Nhß║¡p m├ú ph├▓ng"}</h2>
          <p>{room ? "Kiß╗âm tra kß╗╣ c├íc ─æiß╗üu kiß╗çn v├á vai tr├▓ ─æ╞░ß╗úc mß╗¥i tr╞░ß╗¢c khi tham gia." : "Nhß║¡p Room Code hoß║╖c link tham gia do ng╞░ß╗¥i tß║ío chia sß║╗."}</p>
          {!room ? <div className="stack">
            <Field label="M├ú ph├▓ng hoß║╖c link tham gia" name="join-code" value={codeOrLink} onChange={(event) => setCodeOrLink(event.target.value)} placeholder="LP-aB3x9 hoß║╖c d├ín link" hint="Ph├ón biß╗çt chß╗» hoa v├á chß╗» th╞░ß╗¥ng trong 5 k├╜ tß╗▒ sau LP-." leading={<Icon name="link" size={16}/>} />
            {error && <p className="inline-error" role="alert">{error}</p>}
            <Button block onClick={preview} disabled={loadingPreview} trailingIcon={<Icon name="arrow-right" size={15}/>}>Tiß║┐p tß╗Ñc</Button>
            <Button block variant="ghost" onClick={() => router.push("/")}>Quay lß║íi trang chß╗º</Button>
          </div> : <form className="join-result" onSubmit={submitJoin}>
            <div className="room-preview">
              <div className="room-preview__code"><span>M├â PH├ÆNG</span><strong>{room.code}</strong></div>
              <h3 className="room-preview__title">{room.terms.title || "Giao dß╗ïch ch╞░a ─æß║╖t t├¬n"}</h3>
              <div className="room-preview__amount">{formatMoney(room.terms.amount)}</div>
              <div className="summary-row"><span>Ng╞░ß╗¥i tß║ío</span><strong>{creator?.displayName ?? "Th├ánh vi├¬n ph├▓ng"}</strong></div>
              <div className="summary-row"><span>Vai tr├▓ cß╗ºa bß║ín</span><strong>{joiningRole === "BUYER" ? "Ng╞░ß╗¥i mua" : "Ng╞░ß╗¥i b├ín"}</strong></div>
              <div className="summary-row"><span>Ph├▓ng tß║ío l├║c</span><strong>{formatDateTime(room.createdAt)}</strong></div>
            </div>
            <div className="stack">
              <div><p className="field__label">─Éiß╗üu kiß╗çn giao dß╗ïch hiß╗çn tß║íi</p><div className="terms-preview-list">
                <div><span>M├┤ tß║ú</span><p>{room.terms.description}</p></div>
                <div><span>─Éiß╗üu kiß╗çn b├án giao</span><p>{room.terms.deliveryConditions}</p></div>
                <div><span>Thß╗¥i gian b├án giao</span><p>{room.terms.deliveryPeriodHours} giß╗¥ kß╗â tß╗½ khi thanh to├ín ─æ╞░ß╗úc x├íc nhß║¡n</p></div>
                <div><span>Thß╗¥i gian kiß╗âm tra</span><p>{room.terms.inspectionPeriodHours} giß╗¥ kß╗â tß╗½ khi ng╞░ß╗¥i b├ín x├íc nhß║¡n b├án giao</p></div>
                {room.terms.additionalTerms && <div><span>─Éiß╗üu khoß║ún bß╗ò sung</span><p>{room.terms.additionalTerms}</p></div>}
              </div></div>
              <div className="divider"/>
              <div className="stack">
                <Field label="T├¬n hiß╗ân thß╗ï" name="display-name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="T├¬n ─æß╗â ─æß╗æi t├íc nhß║¡n biß║┐t" required maxLength={50}/>
                <Field label="Sß╗æ ─æiß╗çn thoß║íi li├¬n hß╗ç" name="phone-number" type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} placeholder="Nhß║¡p sß╗æ ─æiß╗çn thoß║íi" hint="Kh├┤ng x├íc minh OTP trong bß║ún MVP; ─æ├óy l├á th├┤ng tin li├¬n hß╗ç ch╞░a x├íc minh." required />
                <label className="checkbox-row"><input type="checkbox" checked={phoneShareConsent} onChange={(event) => setPhoneShareConsent(event.target.checked)}/> T├┤i ─æß╗ông ├╜ chia sß║╗ sß╗æ ─æiß╗çn thoß║íi vß╗¢i ng╞░ß╗¥i c├▓n lß║íi nß║┐u hß╗ì c┼⌐ng ─æß╗ông ├╜.</label>
              </div>
              <div className="notice notice--warning"><Icon name="info" size={17}/><p>Khi tham gia, bß║ín sß║╜ chß║Ñp nhß║¡n vai tr├▓ ─æß╗æi ß╗⌐ng vß╗¢i ng╞░ß╗¥i tß║ío. Bß║ín vß║½n cß║ºn x├íc nhß║¡n ri├¬ng phi├¬n bß║ún ─æiß╗üu kiß╗çn trong ph├▓ng.</p></div>
              {error && <p className="inline-error" role="alert">{error}</p>}
              <div className="field-grid">
                <Button type="button" variant="outline" onClick={() => { setRoomId(null); setError(""); }}>─Éß╗òi m├ú ph├▓ng</Button>
                <Button type="submit">Tham gia ph├▓ng</Button>
              </div>
            </div>
          </form>}
        </Card>
      </div>
    </div>
  );
}

export function JoinRoomPanel() {
  const { appMode } = useApp();

  return appMode === "api"
    ? <ApiJoinRoomPanel />
    : <MockJoinRoomPanel />;
}