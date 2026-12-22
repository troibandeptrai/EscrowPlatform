"use strict";
// Loaded only by test-fe5.cjs, on its newly created, disposable chat database.
const { createHash } = require("node:crypto");
const { Pool } = require("pg");
const assert = require("node:assert/strict");

module.exports = async function install(app, connectionString, mainPreview = false) {
  const url = new URL(connectionString);
  assert.equal(url.hostname, "127.0.0.1");
  assert.match(url.pathname, /^\/chat_[a-f0-9]{32}$/);
  const pool = new Pool({ connectionString });
  await pool.query(`ALTER TABLE room_timeline DROP CONSTRAINT room_timeline_kind_check;
    ALTER TABLE room_timeline ADD CONSTRAINT room_timeline_kind_check
      CHECK(kind IN ('CREATED','JOINED','ACCEPTED','STATUS','MESSAGE','DISPUTE','DEMO'));
    CREATE TABLE demo_steps(
      room_id uuid REFERENCES rooms(id), seq int, proposer text CHECK(proposer IN ('BUYER','SELLER')),
      choice text CHECK(choice IN ('FINISH','REFUND')), sample text CHECK(sample IN ('DEMO','DEMO2')),
      PRIMARY KEY(room_id,seq), FOREIGN KEY(room_id,seq) REFERENCES room_timeline(room_id,seq)
    )`);
  const seeded = new Set();
  const fixtures = new Set();
  const live = app.get(require("../dist/rooms/room-live.service").RoomLiveService);
  const reviewed = new Set(); // Ephemeral UI marks only, discarded with this demo.
  if (mainPreview) {
    app.getHttpAdapter().getInstance().all("/api/v1/preview/results", async (req,res)=>{
      if (!["GET","POST"].includes(req.method)) return res.sendStatus(405);
      if (req.method === "POST" && req.headers.origin !== process.env.FRONTEND_ORIGIN) return res.sendStatus(403);
      res.set("Cache-Control","private, no-store");
      const token = req.cookies.escrow_session;
      if (!token) return res.sendStatus(401);
      try {
        const result = await pool.query(`SELECT a.id, COALESCE((
          SELECT json_agg(json_build_object('id','room_'||d.room_id,'choice',d.choice,
            'amount',r.amount::text,'sample',d.sample,'title',r.terms->>'title') ORDER BY t.posted_at DESC)
          FROM demo_steps d JOIN rooms r ON r.id=d.room_id
          JOIN room_timeline t USING(room_id,seq)
          WHERE d.sample IS NOT NULL AND NOT EXISTS
          (SELECT 1 FROM room_participants p WHERE p.room_id=d.room_id AND p.principal_id=a.id)
        ),'[]'::json) AS items FROM browser_sessions s JOIN principals a ON a.id=s.principal_id
        WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND a.access_level='ADMIN'`,
          [createHash("sha256").update(token).digest("hex")]);
        if (!result.rowCount) return res.sendStatus(403);
        const items = result.rows[0].items;
        if (req.method === "POST") {
          const id = req.headers["x-demo-room"];
          if (!items.some(item => item.id === id)) return res.sendStatus(404);
          reviewed.add(id);
          return res.sendStatus(204);
        }
        res.json(items.map(item => ({...item, reviewed: reviewed.has(item.id)})));
      } catch {res.sendStatus(500);}
    });
  }
  app
    .getHttpAdapter()
    .getInstance()
    .all(mainPreview ? "/api/v1/preview/finish/:id" : "/chat-test/flow/:id", async (req, res) => {
      res.set("Cache-Control", "private, no-store");
      const room = req.params.id.slice(5);
      if (!fixtures.has(req.params.id)) return res.sendStatus(404);
      const writing = req.method === "POST";
      if (!writing && req.method !== "GET") return res.sendStatus(405);
      if (writing && req.headers.origin !== process.env.FRONTEND_ORIGIN) return res.sendStatus(403);
      const token = req.cookies.escrow_session;
      if (!token) return res.sendStatus(401);
      let client;
      try {
        client = await pool.connect();
        await client.query("BEGIN");
        const fail = async (code) => {
          await client.query("ROLLBACK");
          return res.sendStatus(code);
        };
        const {
          rows: [r],
        } = await client.query("SELECT status, EXISTS(SELECT 1 FROM demo_steps WHERE room_id=$1 AND sample IS NOT NULL) AS resolved FROM rooms WHERE id=$1 FOR UPDATE", [room]);
        const {
          rows: [member],
        } = await client.query(
          `SELECT p.role FROM browser_sessions s
        JOIN principals a ON a.id=s.principal_id JOIN room_participants p ON p.principal_id=a.id
        WHERE p.room_id=$1 AND p.is_active AND a.access_level='USER' AND s.token_hash=$2
        AND s.revoked_at IS NULL AND s.expires_at>now() FOR SHARE OF s,a,p`,
          [room, createHash("sha256").update(token).digest("hex")],
        );
        if (!member) return await fail(403);
        // Any status transition, including opening or withdrawing a dispute, supersedes the old request.
        const {
          rows: [latest],
        } = await client.query(
          `SELECT t.seq, d.proposer, d.choice FROM room_timeline t
         LEFT JOIN demo_steps d USING(room_id,seq) WHERE t.room_id=$1 AND t.kind IN ('STATUS','DEMO')
         ORDER BY t.seq DESC LIMIT 1`,
          [room],
        );
        if (!writing) {
          await client.query("COMMIT");
          return res.json({ ...(mainPreview && r.resolved ? {reviewed: reviewed.has(req.params.id)} : {}), status: r.status, version: latest.seq, proposer: latest.proposer, choice: latest.choice });
        }
        if (String(latest.seq) !== req.headers["x-demo-version"]) return await fail(409);
        const { rows: accepted } = await client.query(
          "SELECT role FROM room_participants WHERE room_id=$1 AND is_active AND terms_accepted_at IS NOT NULL FOR SHARE",
          [room],
        );
        if (accepted.length !== 2) return await fail(409);
        const action = req.headers["x-demo-action"];
        const role = member.role;
        const label = role === "BUYER" ? "Người mua" : "Người bán";
        let choice = latest.choice, sample = null;
        const subject = choice === "REFUND" ? "hủy giao dịch" : "hoàn tất";
        let next = null,
          proposer = null,
          note;
        if (!mainPreview && action === "SCENARIO" && r.status === "WAITING_FOR_PAYMENT" && role === "BUYER") {
          note = "Thanh toán đã xác nhận (mô phỏng)";
          await require("./fe6a1-fixture.cjs")(client,room);
          next = "AWAITING_RESOLUTION";
        } else if (r.status === "AWAITING_RESOLUTION") {
          if ((action === "REQUEST" || (mainPreview && action === "REFUND")) && !latest.proposer) {
            choice = action === "REFUND" ? "REFUND" : "FINISH";
            proposer = role;
            note = label + (choice === "REFUND" ? " yêu cầu hủy giao dịch và đã đồng ý" : " đề nghị hoàn tất và đã đồng ý");
          } else if (action === "CANCEL" && latest.proposer === role) {
            note = label + " đã rút đề nghị " + subject;
          } else if (
            latest.proposer &&
            latest.proposer !== role &&
            ["ACCEPT", "DECLINE"].includes(action)
          ) {
            note = label + (action === "ACCEPT" ? " đã đồng ý " : " đã từ chối ") + subject;
            if (action === "ACCEPT") {
              next = choice === "REFUND" ? "CANCELLED" : "COMPLETED";
              if (mainPreview) {
                const profile = await client.query(`SELECT b.bank_code FROM room_participants p
                  JOIN participant_bank_destinations b ON b.room_id=p.room_id AND b.participant_id=p.id
                  WHERE p.room_id=$1 AND p.role=$2 AND p.is_active FOR SHARE OF p,b`,
                  [room, choice === "REFUND" ? "BUYER" : "SELLER"]);
                sample = profile.rows[0]?.bank_code;
                if (!profile.rowCount && seeded.has(room)) sample = choice === "REFUND" ? "DEMO" : "DEMO2";
                else if (profile.rowCount !== 1 || !["DEMO","DEMO2"].includes(sample)) return await fail(409);
              }
            }
          }
        }
        if (!note) return await fail(409);
        const {
          rows: [entry],
        } = await client.query(
          `INSERT INTO room_timeline(room_id,seq,kind,body)
         SELECT $1,coalesce(max(seq),0)+1,'DEMO',$2 FROM room_timeline WHERE room_id=$1 RETURNING seq`,
          [room, note],
        );
        await client.query("INSERT INTO demo_steps VALUES($1,$2,$3,$4,$5)", [room, entry.seq, proposer, choice, sample]);
        if (next) await client.query("UPDATE rooms SET status=$2 WHERE id=$1", [room, next]);
        await client.query("COMMIT");
        live.notify(room);
        res.sendStatus(204);
      } catch {
        if (client) await client.query("ROLLBACK").catch(() => {});
        res.sendStatus(500);
      } finally {
        client?.release();
      }
    });
  return {
    async includeConfirmed(room, preset = false) {
      if (preset) seeded.add(room);
      assert.ok(mainPreview);
      const result = await pool.query("SELECT id FROM rooms WHERE id=$1 AND status='AWAITING_RESOLUTION'", [room]);
      assert.equal(result.rowCount, 1);
      fixtures.add("room_" + room);
    },
    async prepare(room) {
      const result = await pool.query(
        `UPDATE rooms SET status='WAITING_FOR_PAYMENT',join_code_claimed_at=now()
        WHERE id=$1 AND status IN ('TERMS_PENDING','WAITING_FOR_PARTICIPANT')
        AND (SELECT count(*) FROM room_participants WHERE room_id=$1 AND is_active AND terms_accepted_at IS NOT NULL)=2`,
        [room],
      );
      assert.equal(result.rowCount, 1);
      fixtures.add("room_" + room);
    },
    close: () => pool.end(),
  };
};
