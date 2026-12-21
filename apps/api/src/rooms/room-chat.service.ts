import { roomUnlocked } from "./room-access";
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { DatabaseService } from "../database/database.service";
import { parsePublicRoomId } from "./room-id";
import { RoomLiveService } from "./room-live.service";

const index = z.number().int().min(0).max(2147483647);
const cursor = z
  .string()
  .regex(/^\d{1,10}$/)
  .transform(Number)
  .pipe(index);
const page = z.object({ before: cursor.optional(), after: cursor.optional() }).strict();
const message = z
  .object({
    clientId: z.string().uuid(),
    text: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .regex(/^[^\u0000]*$/u),
  })
  .strict();
const receipt = z.object({ received: index, seen: index }).strict();
const closed = new Set(["COMPLETED", "EXPIRED", "CANCELLED"]);

@Injectable()
export class RoomChatService {
  constructor(
    private readonly db: DatabaseService,
    private readonly live: RoomLiveService,
  ) {}

  private async member(room: string, principal: string) {
    const result = await this.db.db.execute<{ id: string; status: string }>(sql`
      SELECT p.id,r.status FROM room_participants p JOIN rooms r ON r.id=p.room_id
      WHERE p.room_id=${room} AND p.principal_id=${principal} AND p.is_active`);
    if (!result.rows[0]) throw new NotFoundException();
    return result.rows[0];
  }

  async list(publicId: string, user: string, query: unknown) {
    const parsed = page.safeParse(query);
    if (!parsed.success || (parsed.data.before !== undefined && parsed.data.after !== undefined))
      throw new BadRequestException();
    const { before, after } = parsed.data;
    const room = parsePublicRoomId(publicId);
    const me = await this.member(room, user);
    const readable = closed.has(me.status) || await this.db.db.transaction(tx => roomUnlocked(tx, room, true));
    const forward = after !== undefined;
    const items = (
      await this.db.db.execute(sql`
      SELECT t.seq,t.kind,t.body,t.posted_at AS "at",p.role,coalesce(t.actor=${me.id},false) AS mine
      FROM room_timeline t LEFT JOIN room_participants p ON p.id=t.actor
      WHERE t.room_id=${room} AND (${readable} OR t.kind<>'MESSAGE') AND t.seq > ${after ?? 0} AND t.seq < ${before ?? 2147483648}::bigint
      ORDER BY t.seq ${forward ? sql`ASC` : sql`DESC`} LIMIT 51`)
    ).rows;
    const more = items.length > 50;
    if (more) items.pop();
    const info = (
      await this.db.db.execute(sql`
      SELECT coalesce(max(seen) FILTER(WHERE member=${me.id}),0) AS seen,
        coalesce(max(received) FILTER(WHERE member<>${me.id}),0) AS "peerReceived",
        coalesce(max(seen) FILTER(WHERE member<>${me.id}),0) AS "peerSeen"
      FROM room_chat_receipts WHERE room_id=${room}`)
    ).rows[0];
    const count = await this.db.db.execute(sql`
      SELECT count(*)::int AS unread FROM room_timeline
      WHERE room_id=${room} AND actor<>${me.id} AND seq>${Number(info.seen)}`);
    const preview =
      process.env.NODE_ENV === "production"
        ? null
        : ((
            await this.db.db.execute(sql`SELECT enabled,last_seq AS "lastSeq" FROM room_chat_mail_preview
        WHERE room_id=${room} AND member=${me.id}`)
          ).rows[0] ?? { enabled: false, lastSeq: null });
    return {
      preview,
      items: forward ? items : items.reverse(),
      more,
      ...info,
      unread: readable ? count.rows[0].unread : 0,
      closed: closed.has(me.status),
      online: this.live.online(room, user),
    };
  }

  async preference(publicId: string, user: string, body: unknown) {
    if (process.env.NODE_ENV === "production") throw new NotFoundException();
    const parsed = z.object({ enabled: z.boolean() }).strict().safeParse(body);
    if (!parsed.success) throw new BadRequestException();
    const room = parsePublicRoomId(publicId);
    const me = await this.member(room, user);
    await this.db.db.execute(sql`INSERT INTO room_chat_mail_preview AS prefs(room_id,member,enabled)
      VALUES(${room},${me.id},${parsed.data.enabled})
      ON CONFLICT(room_id,member) DO UPDATE SET enabled=excluded.enabled,
      last_seq=CASE WHEN excluded.enabled THEN prefs.last_seq ELSE NULL END`);
    this.live.notify(room);
    return { ok: true };
  }

  async send(publicId: string, user: string, body: unknown) {
    const parsed = message.safeParse(body);
    if (!parsed.success) throw new BadRequestException("Tin nhắn không hợp lệ.");
    const { text, clientId } = parsed.data;
    const room = parsePublicRoomId(publicId);
    const result = await this.db.db.transaction(async (tx) => {
      const who = (
        await tx.execute<{ id: string; status: string }>(sql`
        SELECT p.id,r.status FROM rooms r JOIN room_participants p ON p.room_id=r.id
        WHERE r.id=${room} AND p.principal_id=${user} AND p.is_active FOR UPDATE OF r,p`)
      ).rows[0];
      if (!who) throw new NotFoundException();
      if (!(await roomUnlocked(tx, room, true))) throw new ConflictException("Phòng chưa đủ điều kiện nhắn tin.");
      const old = (
        await tx.execute(sql`SELECT seq,body FROM room_timeline
        WHERE room_id=${room} AND actor=${who.id} AND client_id=${clientId}`)
      ).rows[0];
      if (old) {
        if (old.body !== text) throw new ConflictException("Mã gửi đã dùng cho nội dung khác.");
        return { seq: old.seq };
      }
      if (closed.has(who.status)) throw new ConflictException("Phòng đã đóng.");
      const rate = await tx.execute(sql`SELECT 1 FROM room_timeline WHERE room_id=${room}
        AND actor=${who.id} AND posted_at>clock_timestamp()-interval '10 seconds' OFFSET 9 LIMIT 1`);
      if (rate.rows.length) throw new HttpException("Bạn gửi quá nhanh. Vui lòng chờ 10 giây.", 429);
      const entry = (
        await tx.execute(sql`INSERT INTO room_timeline(room_id,seq,kind,body,actor,client_id)
        SELECT ${room},coalesce(max(seq),0)+1,'MESSAGE',${text},${who.id},${clientId}
        FROM room_timeline WHERE room_id=${room} RETURNING seq`)
      ).rows[0];
      if (process.env.NODE_ENV !== "production") {
        await tx.execute(sql`UPDATE room_chat_mail_preview AS prefs SET last_seq=${Number(entry.seq)}
          FROM room_participants AS p WHERE prefs.room_id=${room} AND prefs.member=p.id AND p.is_active
          AND prefs.enabled AND prefs.member<>${who.id}`);
      }
      return entry;
    });
    this.live.notify(room);
    return result;
  }

  async mark(publicId: string, user: string, body: unknown) {
    const parsed = receipt.safeParse(body);
    if (!parsed.success || parsed.data.seen > parsed.data.received) throw new BadRequestException();
    const { seen, received } = parsed.data;
    const room = parsePublicRoomId(publicId);
    const me = await this.member(room, user);
    const last = (
      await this.db.db.execute(
        sql`SELECT coalesce(max(seq),0) AS last FROM room_timeline WHERE room_id=${room}`,
      )
    ).rows[0];
    if (received > Number(last.last)) throw new BadRequestException();
    const update = await this.db.db.execute(sql`
      INSERT INTO room_chat_receipts AS c(room_id,member,received,seen) VALUES(${room},${me.id},${received},${seen})
      ON CONFLICT(room_id,member) DO UPDATE SET received=greatest(c.received,excluded.received),
        seen=greatest(c.seen,excluded.seen) WHERE c.received<excluded.received OR c.seen<excluded.seen RETURNING seen`);
    if (update.rows.length) this.live.notify(room);
    return { ok: true };
  }
}
