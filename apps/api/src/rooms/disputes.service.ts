import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import type { AuthContext } from "../common/authenticated-request";
import {
  decryptParticipantPersonalData,
  type EncryptedParticipantPersonalData,
} from "../common/personal-data.crypto";
import type { MemberAction, AdminAction } from "./disputes.controller";
import { parsePublicRoomId } from "./room-id";
import { RoomLiveService } from "./room-live.service";

type Tx = Parameters<Parameters<DatabaseService["db"]["transaction"]>[0]>[0];
type Case = {
  id: string;
  reason: string;
  prior: string;
  invited: boolean;
  closed: boolean;
  openedAt: string;
  openedBy: string;
};
const stale = () => new ConflictException("Trạng thái đã thay đổi. Vui lòng kiểm tra lại.");
const available = ["WAITING_FOR_PAYMENT", "TERMS_PENDING", "AWAITING_RESOLUTION", "PAYMENT_DETECTED"];

@Injectable()
export class DisputesService {
  constructor(
    private readonly db: DatabaseService,
    private readonly live: RoomLiveService,
  ) {}
  private async current(tx: Tx, room: string) {
    return (
      await tx.execute<Case>(sql`SELECT d.id,d.reason,d.prior_status AS prior,d.opened_at AS "openedAt",p.role AS "openedBy",
   d.invited_at IS NOT NULL AS invited,d.closed_at IS NOT NULL AS closed
   FROM room_disputes d JOIN room_participants p ON d.opened_by=p.id
   WHERE d.room_id=${room} ORDER BY d.opened_at DESC LIMIT 1`)
    ).rows[0];
  }
  private async log(
    tx: Tx,
    id: string,
    user: string,
    kind: string,
    body: string | null = null,
    proposal: string | null = null,
  ) {
    await tx.execute(
      sql`INSERT INTO room_dispute_events(dispute_id,actor,kind,body,proposal) VALUES(${id},${user},${kind},${body},${proposal})`,
    );
  }
  private async bot(tx: Tx, room: string, label: string) {
    await tx.execute(sql`INSERT INTO room_timeline(room_id,seq,kind,body)
    SELECT ${room},coalesce(max(seq),0)+1,'DISPUTE',${label} FROM room_timeline WHERE room_id=${room}`);
  }
  private async history(tx: Tx, id: string, admin = false) {
    return (
      await tx.execute(sql`SELECT e.id,e.kind,e.body,e.happened_at AS "at",p.role FROM room_dispute_events e
    JOIN room_disputes d ON d.id=e.dispute_id
    LEFT JOIN room_participants p ON p.room_id=d.room_id AND p.principal_id=e.actor
    WHERE e.dispute_id=${id} AND (e.kind IN ('OPEN','INVITE','PROPOSE','DECLINE','ACCEPT','JOIN','LEAVE','TIMEOUT')
     OR (${admin} AND e.kind='NOTE')) ORDER BY e.ordinal`)
    ).rows;
  }
  // All transitions take the room lock before inspecting the latest case or allocating timeline positions.
  private async lock(tx: Tx, room: string) {
    const row = (
      await tx.execute<{ status: string }>(sql`SELECT status FROM rooms WHERE id=${room} FOR UPDATE`)
    ).rows[0];
    if (!row) throw new NotFoundException();
    return row.status;
  }
  private async expire(tx: Tx, room: string, id: string, all = false) {
    const removed = await tx.execute(sql`DELETE FROM dispute_observers o WHERE o.dispute_id=${id}
    AND (${all} OR o.valid_until<=now() OR NOT EXISTS(
      SELECT 1 FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
      WHERE s.id=o.session_id AND p.id=o.principal_id AND s.revoked_at IS NULL AND s.expires_at>now() AND p.access_level='ADMIN'
    )) RETURNING principal_id`);
    for (const row of removed.rows) {
      await this.log(tx, id, String(row.principal_id), all ? "LEAVE" : "TIMEOUT");
      await this.bot(tx, room, "Quản trị viên đã rời phòng");
    }
  }
  async view(publicId: string, auth: AuthContext) {
    const room = parsePublicRoomId(publicId);
    return this.db.db.transaction(async (tx) => {
      const status = await this.lock(tx, room);
      const access = await tx.execute(
        sql`SELECT 1 FROM room_participants WHERE room_id=${room} AND principal_id=${auth.principalId} AND is_active`,
      );
      if (!access.rows.length || auth.accessLevel !== "USER") throw new ForbiddenException();
      const d = await this.current(tx, room);
      if (!d) return { dispute: null, eligible: available.includes(status) };
      await this.expire(tx, room, d.id, status !== "DISPUTED");
      const counts = await tx.execute(
        sql`SELECT count(*)::int AS total FROM dispute_observers WHERE dispute_id=${d.id}`,
      );
      const prior =
        await tx.execute(sql`SELECT old.id,old.opened_at AS "openedAt",old.reason,e.body AS agreement
      FROM room_disputes old JOIN room_dispute_events a ON a.dispute_id=old.id AND a.kind='ACCEPT'
      JOIN room_dispute_events e ON e.id=a.proposal
      WHERE old.room_id=${room} AND old.id<>${d.id} AND old.closed_at IS NOT NULL ORDER BY old.opened_at DESC`);
      return {
        prior: prior.rows,
        dispute: d,
        eligible: available.includes(status),
        events: await this.history(tx, d.id),
        observers: counts.rows[0].total,
      };
    });
  }
  async change(publicId: string, auth: AuthContext, cmd: MemberAction) {
    const room = parsePublicRoomId(publicId),
      user = auth.principalId;
    await this.db.db.transaction(async (tx) => {
      const status = await this.lock(tx, room);
      const people = (
        await tx.execute<{
          id: string;
          principal_id: string;
        }>(sql`SELECT id,principal_id FROM room_participants
     WHERE room_id=${room} AND is_active FOR UPDATE`)
      ).rows;
      const me = people.find((p) => p.principal_id === user);
      if (!me || people.length !== 2 || auth.accessLevel !== "USER") throw new ForbiddenException();
      const d = await this.current(tx, room);
      if (cmd.action === "OPEN") {
        if (!available.includes(status) || (d && !d.closed)) throw stale();
        const row = await tx.execute<{
          id: string;
        }>(sql`INSERT INTO room_disputes(room_id,prior_status,opened_by,reason)
      VALUES(${room},${status},${me.id},${cmd.text}) RETURNING id`);
        await this.log(tx, row.rows[0].id, user, "OPEN");
        await tx.execute(sql`UPDATE rooms SET status='DISPUTED' WHERE id=${room}`);
        return;
      }
      if (!d || d.closed || d.id !== cmd.id || status !== "DISPUTED") throw stale();
      if (cmd.action === "INVITE") {
        if (d.invited) return;
        await tx.execute(sql`UPDATE room_disputes SET invited_at=now() WHERE id=${d.id}`);
        await this.log(tx, d.id, user, "INVITE");
        await this.bot(tx, room, "Đã mời quản trị viên quan sát");
        return;
      }
      const pending = (
        await tx.execute(sql`SELECT id,actor FROM room_dispute_events e WHERE dispute_id=${d.id}
     AND kind='PROPOSE' AND NOT EXISTS(SELECT 1 FROM room_dispute_events r WHERE r.proposal=e.id) LIMIT 1`)
      ).rows[0];
      if (cmd.action === "PROPOSE") {
        if (pending) throw stale();
        await this.log(tx, d.id, user, "PROPOSE", cmd.text);
        await this.bot(tx, room, "Có đề xuất thỏa thuận mới");
        return;
      }
      if (!pending || pending.id !== cmd.proposal || pending.actor === user) throw stale();
      await this.log(tx, d.id, user, cmd.action, null, cmd.proposal);
      if (cmd.action === "ACCEPT") {
        await this.expire(tx, room, d.id, true);
        await tx.execute(sql`UPDATE room_disputes SET closed_at=clock_timestamp() WHERE id=${d.id}`);
        await this.bot(tx, room, "Hai bên đã đồng ý thỏa thuận và đóng tranh chấp");
        await tx.execute(sql`UPDATE rooms SET status=${d.prior} WHERE id=${room}`);
      } else await this.bot(tx, room, "Đề xuất chưa được đồng ý. Hai bên tiếp tục trao đổi");
    });
    this.live.notify(room);
    return { ok: true };
  }
  async list(auth: AuthContext) {
    if (auth.accessLevel !== "ADMIN") throw new ForbiddenException();
    return (
      await this.db.db
        .execute(sql`SELECT d.id,'room_'||r.id AS "roomId",r.code,d.invited_at AS "invitedAt"
     FROM room_disputes d JOIN rooms r ON r.id=d.room_id
     WHERE d.invited_at IS NOT NULL AND d.closed_at IS NULL AND r.status='DISPUTED'
     AND NOT EXISTS(SELECT 1 FROM room_participants p WHERE p.room_id=r.id AND p.principal_id=${auth.principalId})
     ORDER BY d.invited_at`)
    ).rows;
  }
  async observe(publicId: string, auth: AuthContext, cmd: AdminAction) {
    if (auth.accessLevel !== "ADMIN") throw new ForbiddenException();
    const room = parsePublicRoomId(publicId),
      user = auth.principalId,
      sid = auth.sessionId;
    const result = await this.db.db.transaction(async (tx) => {
      const status = await this.lock(tx, room);
      const d = await this.current(tx, room);
      if (!d || d.closed || d.id !== cmd.id || !d.invited || status !== "DISPUTED")
        throw new NotFoundException();
      const valid =
        await tx.execute(sql`SELECT 1 FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
      WHERE s.id=${sid} AND p.id=${user} AND p.access_level='ADMIN' AND s.expires_at>clock_timestamp()
      AND s.revoked_at IS NULL FOR SHARE OF s,p`);
      if (!valid.rows.length) throw new ForbiddenException();
      const self = await tx.execute(
        sql`SELECT 1 FROM room_participants WHERE principal_id=${user} AND room_id=${room}`,
      );
      if (self.rows.length) throw new ForbiddenException();
      await this.expire(tx, room, d.id);
      const active = await tx.execute(
        sql`SELECT 1 FROM dispute_observers WHERE dispute_id=${d.id} AND session_id=${sid} AND principal_id=${user}`,
      );
      if (cmd.action === "JOIN") {
        if (!active.rows.length) {
          await tx.execute(
            sql`INSERT INTO dispute_observers VALUES(${d.id},${sid},${user},now()+interval '45 seconds')`,
          );
          await this.log(tx, d.id, user, "JOIN");
          await this.bot(tx, room, "Quản trị viên đã tham gia quan sát");
        }
        return { ok: true };
      }
      if (!active.rows.length) throw new ForbiddenException();
      if (cmd.action === "LEAVE") {
        await tx.execute(
          sql`DELETE FROM dispute_observers WHERE dispute_id=${d.id} AND session_id=${sid}`,
        );
        await this.log(tx, d.id, user, "LEAVE");
        await this.bot(tx, room, "Quản trị viên đã rời phòng");
        return { ok: true };
      }
      if (cmd.action === "NOTE") {
        await this.log(tx, d.id, user, "NOTE", cmd.text);
        return { ok: true };
      }
      if (cmd.action === "PHONE") {
        const p = (
          await tx.execute<
            EncryptedParticipantPersonalData & { id: string } & Record<string, unknown>
          >(sql`SELECT id,encrypted_personal_data_payload AS "encryptedPersonalDataPayload",
      personal_data_iv AS "personalDataIv",personal_data_auth_tag AS "personalDataAuthTag"
      FROM room_participants WHERE room_id=${room} AND role=${cmd.role} AND is_active`)
        ).rows[0];
        if (!p?.encryptedPersonalDataPayload) throw new NotFoundException();
        const phone = decryptParticipantPersonalData(p, room, p.id).phoneNumber;
        await this.log(tx, d.id, user, "PHONE_" + cmd.role);
        return { phone };
      }
      if (cmd.action !== "READ") throw stale();
      await tx.execute(
        sql`UPDATE dispute_observers SET valid_until=now()+interval '45 seconds' WHERE dispute_id=${d.id} AND session_id=${sid}`,
      );
      const info = (
        await tx.execute(sql`SELECT code,terms->>'title' AS title,terms->>'description' AS description,
      terms->>'additionalTerms' AS extra FROM rooms WHERE id=${room}`)
      ).rows[0];
      const entries = (
        await tx.execute(sql`SELECT t.seq,t.kind,t.body,t.posted_at AS "at",p.role FROM room_timeline t
      LEFT JOIN room_participants p ON p.id=t.actor WHERE t.room_id=${room} AND t.seq<${cmd.before ?? 2147483648}::bigint
      ORDER BY t.seq DESC LIMIT 51`)
      ).rows;
      if (cmd.before) await this.log(tx, d.id, user, "READ");
      return {
        info,
        dispute: d,
        events: await this.history(tx, d.id, true),
        items: entries.slice(0, 50).reverse(),
        more: entries.length > 50,
      };
    });
    if (cmd.action === "JOIN" || cmd.action === "LEAVE") this.live.notify(room);
    return result;
  }
}
