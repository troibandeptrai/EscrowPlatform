import { roomUnlocked } from "./room-access";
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
  private async log(tx: Tx, id: string, user: string, kind: string, body: string | null = null) {
    await tx.execute(
      sql`INSERT INTO room_dispute_events(dispute_id,actor,kind,body) VALUES(${id},${user},${kind},${body})`,
    );
  }
  private async bot(tx: Tx, room: string, label: string) {
    await tx.execute(sql`INSERT INTO room_timeline(room_id,seq,kind,body)
    SELECT ${room},coalesce(max(seq),0)+1,'DISPUTE',${label} FROM room_timeline WHERE room_id=${room}`);
  }
  private async roomInfo(tx: Tx, room: string) {
    return (
      await tx.execute(sql`SELECT CASE WHEN code_released_at IS NULL THEN code ELSE 'Mã đã thu hồi' END AS code,status,created_at AS "createdAt", amount::text AS amount,
    terms->>'title' AS title,terms->>'description' AS description,terms->>'additionalTerms' AS extra,
    terms->>'deliveryConditions' AS conditions,
    (SELECT count(*)::int FROM room_participants WHERE room_id=${room} AND is_active AND terms_accepted_at IS NOT NULL) AS accepted
    FROM rooms WHERE id=${room}`)
    ).rows[0];
  }
  private async history(tx: Tx, id: string, admin = false) {
    return (
      await tx.execute(sql`SELECT e.id,e.kind,e.body,e.happened_at AS "at",p.role FROM room_dispute_events e
    JOIN room_disputes d ON d.id=e.dispute_id
    LEFT JOIN room_participants p ON p.room_id=d.room_id AND p.principal_id=e.actor
    WHERE e.dispute_id=${id} AND (e.kind IN ('OPEN','INVITE','WITHDRAW','JOIN','LEAVE','TIMEOUT')
     OR (${admin} AND e.kind IN ('NOTE','PHONE_BUYER','PHONE_SELLER'))) ORDER BY e.ordinal`)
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
      const info = await this.roomInfo(tx, room);
      if (!d) return { info, dispute: null, eligible: await roomUnlocked(tx, room) };
      await this.expire(tx, room, d.id, status !== "DISPUTED");
      const counts = await tx.execute(
        sql`SELECT count(*)::int AS total FROM dispute_observers WHERE dispute_id=${d.id}`,
      );
      return {
        info,
        dispute: d,
        eligible: await roomUnlocked(tx, room),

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
        if (!(await roomUnlocked(tx, room)) || (d && !d.closed)) throw stale();
        const row = await tx.execute<{
          id: string;
        }>(sql`INSERT INTO room_disputes(room_id,prior_status,opened_by,reason,invited_at)
      VALUES(${room},${status},${me.id},${cmd.text},clock_timestamp()) RETURNING id`);
        await this.endVisits(tx, room, true);
        await this.log(tx, row.rows[0].id, user, "OPEN");
        await this.log(tx, row.rows[0].id, user, "INVITE");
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
      const owner = await tx.execute(
        sql`SELECT 1 FROM room_disputes WHERE id=${d.id} AND opened_by=${me.id}`,
      );
      if (!owner.rows.length) throw new ForbiddenException("Chỉ người mở tranh chấp được rút yêu cầu.");
      await this.log(tx, d.id, user, "WITHDRAW");
      await this.expire(tx, room, d.id, true);
      await tx.execute(sql`UPDATE room_disputes SET closed_at=clock_timestamp() WHERE id=${d.id}`);
      await this.bot(tx, room, "Người mở tranh chấp đã rút yêu cầu");
      await tx.execute(sql`UPDATE rooms SET status=${d.prior} WHERE id=${room}`);
    });
    this.live.notify(room);
    return { ok: true };
  }
  // Keep member rooms out of the observer role, even after a role change.
  async directory(auth: AuthContext) {
    if (auth.accessLevel !== "ADMIN") throw new ForbiddenException();
    return (await this.db.db.execute(sql`
      SELECT 'room_'||r.id AS "roomId",coalesce(d.id,r.id) AS id,
        CASE WHEN r.code_released_at IS NULL THEN r.code END AS code,
        r.status,r.terms->>'title' AS title,r.created_at AS "createdAt",d.invited_at AS "invitedAt"
      FROM rooms r LEFT JOIN room_disputes d ON d.room_id=r.id AND d.closed_at IS NULL AND r.status='DISPUTED'
      WHERE NOT EXISTS(SELECT 1 FROM room_participants p WHERE p.room_id=r.id AND p.principal_id=${auth.principalId})
      ORDER BY (r.status='DISPUTED') DESC,d.opened_at,r.created_at DESC,r.id
    `)).rows;
  }
  private async visitLog(tx: Tx, room: string, actor: string, kind: string, body: string | null = null) {
    await tx.execute(sql`INSERT INTO room_observer_events(room_id,actor,kind,body)
      VALUES(${room},${actor},${kind},${body})`);
  }
  private async endVisits(tx: Tx, room: string, all = false) {
    const expired = await tx.execute<{actor:string}>(sql`
      DELETE FROM room_observer_visits v WHERE room_id=${room}
      AND (${all} OR valid_until<=clock_timestamp() OR NOT EXISTS (
        SELECT 1 FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
        WHERE s.id=v.session_id AND p.id=v.principal_id AND p.access_level='ADMIN'
        AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()))
      RETURNING principal_id AS actor`);
    for (const row of expired.rows) await this.visitLog(tx,room,row.actor,all ? "LEAVE" : "TIMEOUT");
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
      const d = status === "DISPUTED" ? await this.current(tx, room) : null;
      if (d?.closed || cmd.id !== (d?.id ?? room)) throw new NotFoundException();
      const valid =
        await tx.execute(sql`SELECT 1 FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
      WHERE s.id=${sid} AND p.id=${user} AND p.access_level='ADMIN' AND s.expires_at>clock_timestamp()
      AND s.revoked_at IS NULL FOR SHARE OF s,p`);
      if (!valid.rows.length) throw new ForbiddenException();
      const self = await tx.execute(
        sql`SELECT 1 FROM room_participants WHERE principal_id=${user} AND room_id=${room}`,
      );
      if (self.rows.length) throw new ForbiddenException();
      const log = (kind: string, body: string | null = null) => d
        ? this.log(tx, d.id, user, kind, body)
        : this.visitLog(tx, room, user, kind, body);
      if (d) await this.expire(tx, room, d.id);
      else await this.endVisits(tx, room);
      const active = d
        ? await tx.execute(sql`SELECT 1 FROM dispute_observers WHERE dispute_id=${d.id} AND session_id=${sid} AND principal_id=${user}`)
        : await tx.execute(sql`SELECT 1 FROM room_observer_visits WHERE room_id=${room} AND session_id=${sid} AND principal_id=${user}`);
      if (cmd.action === "JOIN") {
        await tx.execute(sql`INSERT INTO admin_audit_logs(admin_principal_id,room_id,action)
          VALUES(${user},${room},'OBSERVER_JOIN')`);
        if (!active.rows.length) {
          if (d) {
            await tx.execute(sql`INSERT INTO dispute_observers VALUES(${d.id},${sid},${user},clock_timestamp()+interval '45 seconds')`);
            await this.bot(tx, room, "Quản trị viên đã tham gia quan sát");
          } else {
            await tx.execute(sql`INSERT INTO room_observer_visits VALUES(${room},${sid},${user},clock_timestamp()+interval '45 seconds')`);
          }
          await log("JOIN");
        } else await log("READ");
        return { ok: true };
      }
      // Commit expired visits and their audit records before denying access.
      if (!active.rows.length) return null;
      if (cmd.action === "LEAVE") {
        if (d) {
          await tx.execute(sql`DELETE FROM dispute_observers WHERE dispute_id=${d.id} AND session_id=${sid}`);
          await this.bot(tx, room, "Quản trị viên đã rời phòng");
        } else {
          await tx.execute(sql`DELETE FROM room_observer_visits WHERE room_id=${room} AND session_id=${sid}`);
        }
        await log("LEAVE");
        return { ok: true };
      }
      if (cmd.action === "NOTE") {
        await log("NOTE", cmd.text);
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
        await log("PHONE_" + cmd.role);
        return { phone };
      }
      if (cmd.action !== "READ") throw stale();
      if (!d) await tx.execute(sql`UPDATE room_observer_visits SET valid_until=clock_timestamp()+interval '45 seconds' WHERE room_id=${room} AND session_id=${sid}`);
      else await tx.execute(
        sql`UPDATE dispute_observers SET valid_until=now()+interval '45 seconds' WHERE dispute_id=${d.id} AND session_id=${sid}`,
      );
      const info = await this.roomInfo(tx, room);
      const entries = (
        await tx.execute(sql`SELECT t.seq,t.kind,t.body,t.posted_at AS "at",p.role FROM room_timeline t
      LEFT JOIN room_participants p ON p.id=t.actor WHERE t.room_id=${room} AND t.seq<${cmd.before ?? 2147483648}::bigint
      ORDER BY t.seq DESC LIMIT 51`)
      ).rows;
      if (cmd.before) await log("READ");
      return {
        info,
        dispute: d,
        canReview: auth.adminRole==="REVIEWER" || auth.adminRole==="SECURITY",
        events: auth.adminRole==="OBSERVER" ? [] : d ? await this.history(tx, d.id, true) : (await tx.execute(sql`
          SELECT id,kind,body,happened_at AS "at",NULL AS role FROM room_observer_events
          WHERE room_id=${room} ORDER BY ordinal`)).rows,
        items: entries.slice(0, 50).reverse(),
        more: entries.length > 50,
      };
    });
    if (result === null) throw new ForbiddenException();
    if (cmd.action === "JOIN" || cmd.action === "LEAVE") this.live.notify(room);
    return result;
  }
}
