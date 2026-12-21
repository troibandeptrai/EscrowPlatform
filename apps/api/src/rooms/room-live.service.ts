import { roomUnlocked } from "./room-access";
import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";
import { HttpAdapterHost } from "@nestjs/core";
import { createHash } from "node:crypto";
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { sql } from "drizzle-orm";
import { WebSocket, WebSocketServer } from "ws";
import { DatabaseService } from "../database/database.service";
import { SESSION_COOKIE_NAME } from "../identity/session-cookie";
import { parsePublicRoomId } from "./room-id";

type Peer = { room: string; user: string; tokenHash: string; alive: boolean };

// The socket is only an invalidation channel. Content always goes through both HTTP guards.
@Injectable()
export class RoomLiveService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly hub = new WebSocketServer({
    noServer: true,
    maxPayload: 256,
    perMessageDeflate: false,
  });
  private readonly peers = new Map<WebSocket, Peer>();
  private heartbeat?: NodeJS.Timeout;
  private server?: Server;
  constructor(
    private readonly db: DatabaseService,
    private readonly adapter: HttpAdapterHost,
  ) {}

  private async identify(room: string, hash: string) {
    const result = await this.db.db.execute<{ id: string }>(sql`
      SELECT p.id FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
      JOIN room_participants m ON m.principal_id=p.id
      WHERE s.token_hash=${hash} AND s.revoked_at IS NULL AND s.expires_at>now()
        AND p.access_level='USER' AND m.room_id=${room} AND m.is_active`);
    if (!result.rows[0] || !(await this.db.db.transaction(tx => roomUnlocked(tx, room, true)))) return;
    return result.rows[0].id;
  }

  online(room: string, user: string) {
    return [...this.peers.values()].some((p) => p.room === room && p.user !== user);
  }

  notify(room: string) {
    for (const [ws, p] of this.peers) {
      if (p.room === room && ws.readyState === WebSocket.OPEN && !ws.bufferedAmount) ws.send("refresh");
    }
  }

  private upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    socket.on("error", () => socket.destroy());
    void this.connect(req, socket, head).catch(() => socket.destroy());
  };

  private async connect(req: IncomingMessage, socket: Duplex, head: Buffer) {
    const match = /^\/api\/v1\/rooms\/(room_[0-9a-f-]+)\/live$/.exec(req.url ?? "");
    const origins = (process.env.FRONTEND_ORIGIN ?? "").split(",").map((s) => s.trim());
    const origin = req.headers.origin;
    const prefix = SESSION_COOKIE_NAME + "=";
    const token = req.headers.cookie
      ?.split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith(prefix))
      ?.slice(prefix.length);
    if (
      !match ||
      !origin ||
      !origins.includes(origin) ||
      !token ||
      req.headers["sec-websocket-protocol"]
    ) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const room = parsePublicRoomId(match[1]);
    const tokenHash = createHash("sha256").update(decodeURIComponent(token)).digest("hex");
    const user = await this.identify(room, tokenHash);
    if (!user || [...this.peers.values()].filter((p) => p.user === user).length >= 12) {
      socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    this.hub.handleUpgrade(req, socket, head, (ws) => {
      const peer = { room, user, tokenHash, alive: true };
      this.peers.set(ws, peer);
      ws.on("pong", () => {
        peer.alive = true;
      });
      ws.on("error", () => ws.terminate());
      ws.on("message", () => ws.close(1008));
      ws.on("close", () => {
        this.peers.delete(ws);
        this.notify(room);
      });
      this.notify(room);
    });
  }

  onApplicationBootstrap() {
    this.server = this.adapter.httpAdapter.getHttpServer();
    this.server?.on("upgrade", this.upgrade);
    this.heartbeat = setInterval(() => {
      for (const [ws, p] of this.peers) {
        if (!p.alive) {
          ws.terminate();
          continue;
        }
        p.alive = false;
        ws.ping();
        void this.identify(p.room, p.tokenHash)
          .then((id) => {
            if (id !== p.user) ws.close(1008);
          })
          .catch(() => ws.terminate());
      }
    }, 15000);
    this.heartbeat.unref();
  }

  onModuleDestroy() {
    clearInterval(this.heartbeat);
    this.server?.off("upgrade", this.upgrade);
    for (const ws of this.peers.keys()) ws.terminate();
    this.hub.close();
  }
}
