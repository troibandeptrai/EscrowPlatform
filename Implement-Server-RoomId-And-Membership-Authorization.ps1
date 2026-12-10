$ErrorActionPreference = "Stop"

$RepoRoot = Join-Path $HOME "source\repos\EscrowPlatform-room-code-one-time-claim"
if (-not (Test-Path -LiteralPath $RepoRoot -PathType Container)) {
    throw "Không tìm thấy worktree: $RepoRoot"
}
$RepoRoot = (Resolve-Path -LiteralPath $RepoRoot).Path

$RequiredFiles = @(
    (Join-Path $RepoRoot "package.json"),
    (Join-Path $RepoRoot "apps\web\package.json"),
    (Join-Path $RepoRoot "docs\engineering\API_INTEGRATION_CONTRACT.md")
)
foreach ($RequiredFile in $RequiredFiles) {
    if (-not (Test-Path -LiteralPath $RequiredFile -PathType Leaf)) {
        throw "Thiếu file bắt buộc: $RequiredFile"
    }
}

$ApiRoot = Join-Path $RepoRoot "apps\api"
if (Test-Path -LiteralPath $ApiRoot) {
    throw "apps/api đã tồn tại. Script không ghi đè backend hiện có. Hãy review thủ công trước."
}

$RootPackagePath = Join-Path $RepoRoot "package.json"
$RootPackage = [System.IO.File]::ReadAllText($RootPackagePath)
$ExpectedCheck = '"check": "pnpm verify:structure && pnpm typecheck && pnpm lint && pnpm build"'
if ([regex]::Matches($RootPackage, [regex]::Escape($ExpectedCheck)).Count -ne 1) {
    throw "Root package.json không khớp scripts dự kiến. Dừng để tránh ghi đè thay đổi khác."
}
$ExpectedVerify = '"verify:structure": "node scripts/Verify-Frontend-Structure.mjs"'
if ([regex]::Matches($RootPackage, [regex]::Escape($ExpectedVerify)).Count -ne 1) {
    throw "Không xác định được vị trí chèn API scripts trong root package.json."
}

$ApiContractPath = Join-Path $RepoRoot "docs\engineering\API_INTEGRATION_CONTRACT.md"
$ApiContract = [System.IO.File]::ReadAllText($ApiContractPath)
if ($ApiContract.Contains("## 7. Server-issued Room IDs and mandatory room authorization")) {
    throw "API contract đã có section server-issued Room IDs. Không áp dụng trùng."
}

$Files = [ordered]@{}

$Files["apps/api/package.json"] = @'
{
  "name": "@escrow/api",
  "private": true,
  "version": "0.1.0",
  "scripts": {
    "dev": "tsx watch src/main.ts",
    "build": "tsc -p tsconfig.build.json",
    "start": "node dist/main.js",
    "typecheck": "tsc --noEmit",
    "db:migrate": "tsx src/database/migrate.ts"
  },
  "dependencies": {
    "@nestjs/common": "^11.1.0",
    "@nestjs/core": "^11.1.0",
    "@nestjs/platform-express": "^11.1.0",
    "cookie-parser": "^1.4.7",
    "dotenv": "^16.6.1",
    "drizzle-orm": "^0.45.1",
    "pg": "^8.16.3",
    "reflect-metadata": "^0.2.2",
    "rxjs": "^7.8.2",
    "zod": "^4.1.12"
  },
  "devDependencies": {
    "@types/cookie-parser": "^1.4.9",
    "@types/express": "^5.0.3",
    "@types/node": "^22.18.0",
    "@types/pg": "^8.15.5",
    "tsx": "^4.20.6",
    "typescript": "^5.9.3"
  }
}
'@

$Files["apps/api/tsconfig.json"] = @'
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "Node",
    "lib": ["ES2022"],
    "strict": true,
    "noImplicitOverride": true,
    "noFallthroughCasesInSwitch": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "esModuleInterop": true,
    "forceConsistentCasingInFileNames": true,
    "skipLibCheck": true,
    "types": ["node"],
    "outDir": "dist",
    "rootDir": "src"
  },
  "include": ["src/**/*.ts"],
  "exclude": ["node_modules", "dist"]
}
'@

$Files["apps/api/tsconfig.build.json"] = @'
{
  "extends": "./tsconfig.json",
  "compilerOptions": {
    "declaration": true,
    "sourceMap": false,
    "removeComments": true
  },
  "exclude": ["node_modules", "dist", "**/*.spec.ts"]
}
'@

$Files["apps/api/.env.example"] = @'
NODE_ENV=development
API_PORT=4000
DATABASE_URL=postgres://escrow:escrow_dev_only_change_me@127.0.0.1:55432/escrow_platform
FRONTEND_ORIGIN=http://127.0.0.1:3000
SESSION_TTL_DAYS=30
'@

$Files["apps/api/src/database/schema.ts"] = @'
import { sql } from "drizzle-orm";
import {
  boolean,
  bigint,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const principals = pgTable("principals", {
  id: uuid("id").defaultRandom().primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const browserSessions = pgTable("browser_sessions", {
  id: uuid("id").defaultRandom().primaryKey(),
  principalId: uuid("principal_id").notNull().references(() => principals.id, { onDelete: "cascade" }),
  tokenHash: varchar("token_hash", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("browser_sessions_principal_idx").on(table.principalId)]);

export const rooms = pgTable("rooms", {
  id: uuid("id").defaultRandom().primaryKey(),
  code: varchar("code", { length: 8 }).notNull(),
  creatorPrincipalId: uuid("creator_principal_id").notNull().references(() => principals.id),
  status: varchar("status", { length: 32 }).notNull().default("WAITING_FOR_PARTICIPANT"),
  amount: bigint("amount", { mode: "number" }).notNull(),
  terms: jsonb("terms").$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  setupExpiresAt: timestamp("setup_expires_at", { withTimezone: true }).notNull(),
  joinCodeClaimedAt: timestamp("join_code_claimed_at", { withTimezone: true }),
  codeReleasedAt: timestamp("code_released_at", { withTimezone: true }),
}, (table) => [
  uniqueIndex("rooms_active_code_unique").on(table.code).where(sql`${table.codeReleasedAt} is null`),
  index("rooms_creator_idx").on(table.creatorPrincipalId),
]);

export const roomParticipants = pgTable("room_participants", {
  id: uuid("id").defaultRandom().primaryKey(),
  roomId: uuid("room_id").notNull().references(() => rooms.id, { onDelete: "cascade" }),
  principalId: uuid("principal_id").notNull().references(() => principals.id),
  role: varchar("role", { length: 8 }).notNull(),
  displayName: varchar("display_name", { length: 100 }).notNull(),
  phoneNumber: varchar("phone_number", { length: 32 }).notNull(),
  phoneShareConsent: boolean("phone_share_consent").notNull().default(false),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
}, (table) => [
  uniqueIndex("room_participants_room_role_unique").on(table.roomId, table.role),
  uniqueIndex("room_participants_room_principal_unique").on(table.roomId, table.principalId),
  index("room_participants_principal_active_idx").on(table.principalId, table.isActive),
]);

export const availableRoomCodes = pgTable("available_room_codes", {
  code: varchar("code", { length: 8 }).primaryKey(),
  releasedAt: timestamp("released_at", { withTimezone: true }).notNull().defaultNow(),
});

export const schema = { principals, browserSessions, rooms, roomParticipants, availableRoomCodes };
'@

$Files["apps/api/src/database/database.module.ts"] = @'
import { Global, Module } from "@nestjs/common";
import { DatabaseService } from "./database.service";

@Global()
@Module({
  providers: [DatabaseService],
  exports: [DatabaseService],
})
export class DatabaseModule {}
'@

$Files["apps/api/src/database/database.service.ts"] = @'
import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { schema } from "./schema";

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool: Pool;
  readonly db: NodePgDatabase<typeof schema>;

  constructor() {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is required.");
    this.pool = new Pool({ connectionString, max: 10, connectionTimeoutMillis: 5_000 });
    this.db = drizzle(this.pool, { schema });
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
'@

$Files["apps/api/src/database/migrate.ts"] = @'
import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Pool } from "pg";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required.");
  const migrationPath = resolve(process.cwd(), "db", "migrations", "0001_identity_rooms.sql");
  const migration = await readFile(migrationPath, "utf8");
  const pool = new Pool({ connectionString, max: 1 });
  try {
    await pool.query(migration);
    process.stdout.write("Database migration 0001: PASS\n");
  } finally {
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
'@

$Files["apps/api/db/migrations/0001_identity_rooms.sql"] = @'
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS principals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS browser_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES principals(id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS browser_sessions_principal_idx ON browser_sessions(principal_id);
CREATE INDEX IF NOT EXISTS browser_sessions_active_lookup_idx ON browser_sessions(token_hash, expires_at) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code varchar(8) NOT NULL CHECK (code ~ '^LP-[A-Za-z0-9]{5}$'),
  creator_principal_id uuid NOT NULL REFERENCES principals(id),
  status varchar(32) NOT NULL DEFAULT 'WAITING_FOR_PARTICIPANT',
  amount bigint NOT NULL CHECK (amount > 0),
  terms jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  setup_expires_at timestamptz NOT NULL,
  join_code_claimed_at timestamptz,
  code_released_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS rooms_active_code_unique ON rooms(code) WHERE code_released_at IS NULL;
CREATE INDEX IF NOT EXISTS rooms_creator_idx ON rooms(creator_principal_id);

CREATE TABLE IF NOT EXISTS room_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  principal_id uuid NOT NULL REFERENCES principals(id),
  role varchar(8) NOT NULL CHECK (role IN ('BUYER', 'SELLER')),
  display_name varchar(100) NOT NULL,
  phone_number varchar(32) NOT NULL,
  phone_share_consent boolean NOT NULL DEFAULT false,
  joined_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true,
  CONSTRAINT room_participants_room_role_unique UNIQUE (room_id, role),
  CONSTRAINT room_participants_room_principal_unique UNIQUE (room_id, principal_id)
);
CREATE INDEX IF NOT EXISTS room_participants_principal_active_idx ON room_participants(principal_id, is_active);

CREATE TABLE IF NOT EXISTS available_room_codes (
  code varchar(8) PRIMARY KEY CHECK (code ~ '^LP-[A-Za-z0-9]{5}$'),
  released_at timestamptz NOT NULL DEFAULT now()
);
'@

$Files["apps/api/src/common/public.decorator.ts"] = @'
import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "escrow:is-public";
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
'@

$Files["apps/api/src/common/authenticated-request.ts"] = @'
import type { Request } from "express";

export interface AuthContext {
  principalId: string;
  sessionId: string;
}

export type AuthenticatedRequest = Request & {
  auth?: AuthContext;
  cookies?: Record<string, string | undefined>;
};
'@

$Files["apps/api/src/identity/session-cookie.ts"] = @'
export const SESSION_COOKIE_NAME = process.env.NODE_ENV === "production"
  ? "__Host-escrow_session"
  : "escrow_session";

export const SESSION_TTL_DAYS = (() => {
  const configured = Number(process.env.SESSION_TTL_DAYS ?? "30");
  if (!Number.isInteger(configured) || configured < 1 || configured > 90) {
    throw new Error("SESSION_TTL_DAYS must be an integer from 1 to 90.");
  }
  return configured;
})();
'@

$Files["apps/api/src/identity/identity.service.ts"] = @'
import { Injectable } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { IdentityResult } from "./identity.types";
import { DatabaseService } from "../database/database.service";
import { browserSessions, principals } from "../database/schema";
import { SESSION_TTL_DAYS } from "./session-cookie";

@Injectable()
export class IdentityService {
  constructor(private readonly database: DatabaseService) {}

  async createAnonymousPrincipal(): Promise<IdentityResult> {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

    const created = await this.database.db.transaction(async (tx) => {
      const [principal] = await tx.insert(principals).values({}).returning({ id: principals.id });
      const [session] = await tx.insert(browserSessions).values({
        principalId: principal.id,
        tokenHash,
        expiresAt,
      }).returning({ id: browserSessions.id });
      return { principalId: principal.id, sessionId: session.id };
    });

    return { ...created, token, expiresAt };
  }

  async revokeSession(sessionId: string): Promise<void> {
    const revokedAt = new Date();
    await this.database.db.update(browserSessions)
      .set({ revokedAt })
      .where(eq(browserSessions.id, sessionId));
  }
}
'@

$Files["apps/api/src/identity/identity.types.ts"] = @'
export interface IdentityResult {
  principalId: string;
  sessionId: string;
  token: string;
  expiresAt: Date;
}
'@

$Files["apps/api/src/identity/session.guard.ts"] = @'
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { and, eq, gt, isNull } from "drizzle-orm";
import { createHash } from "node:crypto";
import { DatabaseService } from "../database/database.service";
import { browserSessions } from "../database/schema";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { IS_PUBLIC_KEY } from "../common/public.decorator";
import { SESSION_COOKIE_NAME } from "./session-cookie";

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly database: DatabaseService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = request.cookies?.[SESSION_COOKIE_NAME];
    if (!token) throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");

    const tokenHash = createHash("sha256").update(token, "utf8").digest("hex");
    const [session] = await this.database.db.select({
      id: browserSessions.id,
      principalId: browserSessions.principalId,
    }).from(browserSessions).where(and(
      eq(browserSessions.tokenHash, tokenHash),
      isNull(browserSessions.revokedAt),
      gt(browserSessions.expiresAt, new Date()),
    )).limit(1);

    if (!session) throw new UnauthorizedException("Phiên đăng nhập không hợp lệ.");
    request.auth = { principalId: session.principalId, sessionId: session.id };
    return true;
  }
}
'@

$Files["apps/api/src/identity/identity.controller.ts"] = @'
import { Controller, Get, Post, Req, Res } from "@nestjs/common";
import type { Response } from "express";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { Public } from "../common/public.decorator";
import { IdentityService } from "./identity.service";
import { SESSION_COOKIE_NAME } from "./session-cookie";

@Controller("identity")
export class IdentityController {
  constructor(private readonly identity: IdentityService) {}

  @Post()
  @Public()
  async create(@Res({ passthrough: true }) response: Response) {
    const result = await this.identity.createAnonymousPrincipal();
    response.cookie(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      expires: result.expiresAt,
    });
    return { principalId: result.principalId, expiresAt: result.expiresAt.toISOString() };
  }

  @Get()
  current(@Req() request: AuthenticatedRequest) {
    return { principalId: request.auth!.principalId };
  }

  @Post("logout")
  async logout(@Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.identity.revokeSession(request.auth!.sessionId);
    response.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
    });
    return { status: "ok" as const };
  }
}
'@

$Files["apps/api/src/identity/identity.module.ts"] = @'
import { Module } from "@nestjs/common";
import { IdentityController } from "./identity.controller";
import { IdentityService } from "./identity.service";

@Module({
  controllers: [IdentityController],
  providers: [IdentityService],
  exports: [IdentityService],
})
export class IdentityModule {}
'@

$Files["apps/api/src/rooms/room-id.ts"] = @'
import { BadRequestException, NotFoundException } from "@nestjs/common";

const ROOM_ID_PATTERN = /^room_([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

export function toPublicRoomId(databaseId: string): string {
  return `room_${databaseId}`;
}

export function parsePublicRoomId(value: string): string {
  const match = ROOM_ID_PATTERN.exec(value);
  if (!match) throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
  return match[1];
}

export function assertRoomIdInput(value: string): string {
  try {
    return parsePublicRoomId(value);
  } catch {
    throw new BadRequestException("Room ID không hợp lệ.");
  }
}
'@

$Files["apps/api/src/rooms/room-code.ts"] = @'
import { randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

export function createRoomCode(): string {
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const bytes = randomBytes(32);
    let suffix = "";
    for (const byte of bytes) {
      if (byte >= 248) continue;
      suffix += ALPHABET[byte % 62];
      if (suffix.length === 5) break;
    }
    if (suffix.length === 5) return `LP-${suffix}`;
  }
  throw new Error("Không thể sinh Room Code hợp lệ.");
}
'@

$Files["apps/api/src/rooms/room-membership.guard.ts"] = @'
import { CanActivate, ExecutionContext, Injectable, NotFoundException } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import { roomParticipants } from "../database/schema";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { parsePublicRoomId } from "./room-id";

@Injectable()
export class RoomMembershipGuard implements CanActivate {
  constructor(private readonly database: DatabaseService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const publicRoomId = request.params.roomId;
    if (!publicRoomId || !request.auth?.principalId) {
      throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    }
    const roomId = parsePublicRoomId(publicRoomId);
    const [membership] = await this.database.db.select({ id: roomParticipants.id })
      .from(roomParticipants)
      .where(and(
        eq(roomParticipants.roomId, roomId),
        eq(roomParticipants.principalId, request.auth.principalId),
        eq(roomParticipants.isActive, true),
      ))
      .limit(1);
    if (!membership) {
      throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    }
    return true;
  }
}
'@

$Files["apps/api/src/rooms/create-room.dto.ts"] = @'
import { z } from "zod";

export const createRoomSchema = z.object({
  role: z.enum(["BUYER", "SELLER"]),
  amount: z.number().int().positive().safe(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(5_000),
  deliveryConditions: z.string().trim().min(1).max(5_000),
  deliveryPeriodHours: z.number().int().min(1).max(24 * 90),
  inspectionPeriodHours: z.number().int().min(1).max(24 * 30),
  additionalTerms: z.string().trim().max(5_000),
  displayName: z.string().trim().min(1).max(100),
  phoneNumber: z.string().trim().min(1).max(32),
  phoneShareConsent: z.boolean(),
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
'@

$Files["apps/api/src/rooms/rooms.service.ts"] = @'
import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { and, asc, eq, isNull } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import { availableRoomCodes, roomParticipants, rooms } from "../database/schema";
import type { CreateRoomDto } from "./create-room.dto";
import { createRoomCode } from "./room-code";
import { assertRoomIdInput, toPublicRoomId } from "./room-id";

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "23505";
}

@Injectable()
export class RoomsService {
  constructor(private readonly database: DatabaseService) {}

  async create(principalId: string, input: CreateRoomDto) {
    const phoneDigits = input.phoneNumber.replace(/\D/g, "");
    if (phoneDigits.length < 8 || phoneDigits.length > 15) {
      throw new BadRequestException("Số điện thoại cần có từ 8 đến 15 chữ số.");
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        return await this.database.db.transaction(async (tx) => {
          const [pooled] = await tx.select({ code: availableRoomCodes.code })
            .from(availableRoomCodes)
            .orderBy(asc(availableRoomCodes.releasedAt))
            .limit(1)
            .for("update", { skipLocked: true });
          const createFreshUniqueCode = async (): Promise<string> => {
            for (let codeAttempt = 0; codeAttempt < 32; codeAttempt += 1) {
              const candidate = createRoomCode();
              const [collision] = await tx.select({ id: rooms.id }).from(rooms).where(and(
                eq(rooms.code, candidate),
                isNull(rooms.codeReleasedAt),
              )).limit(1);
              if (!collision) return candidate;
            }
            throw new Error("ROOM_CODE_COLLISION_RETRY");
          };

          let code: string;
          if (pooled) {
            const [activeCollision] = await tx.select({ id: rooms.id }).from(rooms).where(and(
              eq(rooms.code, pooled.code),
              isNull(rooms.codeReleasedAt),
            )).limit(1);
            await tx.delete(availableRoomCodes).where(eq(availableRoomCodes.code, pooled.code));
            code = activeCollision ? await createFreshUniqueCode() : pooled.code;
          } else {
            code = await createFreshUniqueCode();
          }

          const now = new Date();
          const [room] = await tx.insert(rooms).values({
            code,
            creatorPrincipalId: principalId,
            status: "WAITING_FOR_PARTICIPANT",
            amount: input.amount,
            terms: {
              title: input.title,
              description: input.description,
              deliveryConditions: input.deliveryConditions,
              deliveryPeriodHours: input.deliveryPeriodHours,
              inspectionPeriodHours: input.inspectionPeriodHours,
              additionalTerms: input.additionalTerms,
            },
            setupExpiresAt: new Date(now.getTime() + 60 * 60 * 1000),
          }).returning({ id: rooms.id, code: rooms.code, status: rooms.status, createdAt: rooms.createdAt });

          await tx.insert(roomParticipants).values({
            roomId: room.id,
            principalId,
            role: input.role,
            displayName: input.displayName,
            phoneNumber: input.phoneNumber,
            phoneShareConsent: input.phoneShareConsent,
          });

          return {
            roomId: toPublicRoomId(room.id),
            roomCode: room.code,
            status: room.status,
            createdAt: room.createdAt.toISOString(),
          };
        });
      } catch (error) {
        const retryable = isUniqueViolation(error)
          || (error instanceof Error && error.message === "ROOM_CODE_COLLISION_RETRY");
        if (retryable && attempt < 4) continue;
        if (retryable) throw new Error("Không thể cấp Room Code duy nhất sau nhiều lần thử.");
        throw error;
      }
    }
    throw new Error("Không thể tạo phòng.");
  }

  async listMine(principalId: string) {
    const rows = await this.database.db.select({
      roomId: rooms.id,
      roomCode: rooms.code,
      status: rooms.status,
      amount: rooms.amount,
      role: roomParticipants.role,
      createdAt: rooms.createdAt,
    }).from(roomParticipants)
      .innerJoin(rooms, eq(roomParticipants.roomId, rooms.id))
      .where(and(
        eq(roomParticipants.principalId, principalId),
        eq(roomParticipants.isActive, true),
        isNull(rooms.codeReleasedAt),
      ));
    return rows.map((row) => ({
      ...row,
      roomId: toPublicRoomId(row.roomId),
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async getMemberRoom(publicRoomId: string) {
    const roomId = assertRoomIdInput(publicRoomId);
    const [room] = await this.database.db.select().from(rooms).where(and(
      eq(rooms.id, roomId),
      isNull(rooms.codeReleasedAt),
    )).limit(1);
    if (!room) throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
    return {
      roomId: toPublicRoomId(room.id),
      roomCode: room.code,
      status: room.status,
      amount: room.amount,
      terms: room.terms,
      createdAt: room.createdAt.toISOString(),
      setupExpiresAt: room.setupExpiresAt.toISOString(),
      joinCodeClaimedAt: room.joinCodeClaimedAt?.toISOString() ?? null,
    };
  }
}
'@

$Files["apps/api/src/rooms/rooms.controller.ts"] = @'
import { BadRequestException, Body, Controller, Get, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { createRoomSchema } from "./create-room.dto";
import { RoomMembershipGuard } from "./room-membership.guard";
import { RoomsService } from "./rooms.service";

@Controller("rooms")
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Post()
  async create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Dữ liệu tạo phòng không hợp lệ.", issues: parsed.error.issues });
    }
    return this.rooms.create(request.auth!.principalId, parsed.data);
  }

  @Get()
  listMine(@Req() request: AuthenticatedRequest) {
    return this.rooms.listMine(request.auth!.principalId);
  }
}

@Controller("rooms/:roomId")
@UseGuards(RoomMembershipGuard)
export class RoomResourceController {
  constructor(private readonly rooms: RoomsService) {}

  // Keep all room-scoped REST handlers in this controller so the membership guard
  // protects every current and future handler at the controller boundary.
  @Get()
  getRoom(@Param("roomId") roomId: string) {
    return this.rooms.getMemberRoom(roomId);
  }
}
'@

$Files["apps/api/src/rooms/rooms.module.ts"] = @'
import { Module } from "@nestjs/common";
import { RoomMembershipGuard } from "./room-membership.guard";
import { RoomResourceController, RoomsController } from "./rooms.controller";
import { RoomsService } from "./rooms.service";

@Module({
  controllers: [RoomsController, RoomResourceController],
  providers: [RoomsService, RoomMembershipGuard],
})
export class RoomsModule {}
'@

$Files["apps/api/src/app.module.ts"] = @'
import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { DatabaseModule } from "./database/database.module";
import { IdentityModule } from "./identity/identity.module";
import { SessionGuard } from "./identity/session.guard";
import { RoomsModule } from "./rooms/rooms.module";
import { Public } from "./common/public.decorator";

@Controller("health")
class HealthController {
  @Get()
  @Public()
  health() {
    return { status: "ok" as const };
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule, RoomsModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
'@

$Files["apps/api/src/main.ts"] = @'
import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.use(cookieParser());
  app.setGlobalPrefix("api/v1");

  const frontendOrigin = process.env.FRONTEND_ORIGIN;
  if (frontendOrigin) {
    const allowedOrigins = frontendOrigin.split(",").map((value) => value.trim()).filter(Boolean);
    app.enableCors({ origin: allowedOrigins, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] });
  }

  const port = Number(process.env.API_PORT ?? "4000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("API_PORT is invalid.");
  await app.listen(port, "127.0.0.1");
  process.stdout.write(`Escrow API listening on http://127.0.0.1:${port}/api/v1\n`);
}

void bootstrap().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
'@

$Files["compose.backend.yml"] = @'
services:
  postgres:
    image: postgres:18
    container_name: escrow-platform-postgres
    restart: unless-stopped
    environment:
      POSTGRES_DB: escrow_platform
      POSTGRES_USER: escrow
      POSTGRES_PASSWORD: escrow_dev_only_change_me
    ports:
      - "127.0.0.1:55432:5432"
    volumes:
      - escrow-platform-postgres-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U escrow -d escrow_platform"]
      interval: 5s
      timeout: 3s
      retries: 20

volumes:
  escrow-platform-postgres-data:
'@

$ContractAddition = @'

## 7. Server-issued Room IDs and mandatory room authorization

The backend vertical slice implements the first server-owned identity and room-read boundary:

- `POST /api/v1/identity` creates an anonymous principal and a browser session. The raw session secret is returned only as an `HttpOnly`, `SameSite=Lax` cookie (`escrow_session` in development; `__Host-escrow_session` in production). Only a SHA-256 verifier is stored in `browser_sessions`.
- Every API route is authenticated by the global `SessionGuard` unless explicitly marked public (`GET /health` and `POST /identity`). Missing, expired, or revoked sessions return `401`.
- PostgreSQL generates the internal Room primary key (`uuid` default). The API exposes it as `room_<uuid>`. Clients must not submit or choose a Room ID when creating a room.
- `POST /api/v1/rooms` creates the room and creator membership in one database transaction, then returns the server-generated `roomId` and Room Code.
- `GET /api/v1/rooms` returns only rooms for which the authenticated principal has active membership.
- `GET /api/v1/rooms/{roomId}` is protected by `RoomMembershipGuard` at the room-resource controller boundary. It returns the same generic `404` for an unknown room and a room the principal cannot access, avoiding a room-existence oracle.
- Keep future room-scoped REST handlers under `RoomResourceController` or apply the same membership guard at the controller boundary. Do not rely on a page-level check, a client-supplied Room ID, or an opaque ID for authorization.
- The database enforces unique active Room Codes with a partial unique index. Reusable codes are locked and removed from `available_room_codes` within the same transaction that assigns the new room.
- This initial API slice does not yet replace the localStorage mock adapter in the web UI, does not implement the Room Code join/claim endpoint, and does not implement WebSocket authorization. Those integrations must be completed before treating the product as server-backed end-to-end.
'@

# Root package scripts: include backend typecheck/build in the aggregate check.
$UpdatedCheck = '"check": "pnpm verify:structure && pnpm typecheck && pnpm lint && pnpm build && pnpm api:typecheck && pnpm api:build"'
$RootPackage = $RootPackage.Replace($ExpectedCheck, $UpdatedCheck)
$ApiScripts = @'
"api:dev": "pnpm --filter @escrow/api dev",
    "api:typecheck": "pnpm --filter @escrow/api typecheck",
    "api:build": "pnpm --filter @escrow/api build",
    "api:db:migrate": "pnpm --filter @escrow/api db:migrate",
    "verify:structure": "node scripts/Verify-Frontend-Structure.mjs"
'@
$RootPackage = $RootPackage.Replace($ExpectedVerify, $ApiScripts.TrimEnd())

# Validate package.json before any file writes.
$null = $RootPackage | ConvertFrom-Json -ErrorAction Stop

# Prepare API contract in memory.
$ApiContract = $ApiContract.TrimEnd() + "`r`n" + $ContractAddition + "`r`n"

# Back up the two existing files that will be modified.
$Timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$BackupRoot = Join-Path $env:TEMP "EscrowPlatform-ServerRoomAuth-$Timestamp"
New-Item -ItemType Directory -Path $BackupRoot -Force | Out-Null
Copy-Item -LiteralPath $RootPackagePath -Destination (Join-Path $BackupRoot "package.json")
Copy-Item -LiteralPath $ApiContractPath -Destination (Join-Path $BackupRoot "API_INTEGRATION_CONTRACT.md")

# Write source files using absolute paths and UTF-8 without BOM.
$Utf8NoBom = [System.Text.UTF8Encoding]::new($false)
foreach ($RelativePath in $Files.Keys) {
    $Destination = Join-Path $RepoRoot ($RelativePath -replace '/', '\')
    $Parent = Split-Path -Parent $Destination
    if (-not (Test-Path -LiteralPath $Parent -PathType Container)) {
        New-Item -ItemType Directory -Path $Parent -Force | Out-Null
    }
    [System.IO.File]::WriteAllText($Destination, $Files[$RelativePath], $Utf8NoBom)
}
[System.IO.File]::WriteAllText($RootPackagePath, $RootPackage, $Utf8NoBom)
[System.IO.File]::WriteAllText($ApiContractPath, $ApiContract, $Utf8NoBom)

# Verify all written paths and key security boundaries.
$ExpectedPaths = @($Files.Keys | ForEach-Object { Join-Path $RepoRoot ($_ -replace '/', '\') })
foreach ($Path in $ExpectedPaths) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { throw "File write verification failed: $Path" }
}
$GuardPath = Join-Path $ApiRoot "src\identity\session.guard.ts"
$MembershipPath = Join-Path $ApiRoot "src\rooms\room-membership.guard.ts"
$SchemaPath = Join-Path $ApiRoot "src\database\schema.ts"
if (-not ([System.IO.File]::ReadAllText($GuardPath).Contains("SESSION_COOKIE_NAME"))) { throw "SessionGuard verification failed." }
if (-not ([System.IO.File]::ReadAllText($MembershipPath).Contains("roomParticipants.principalId"))) { throw "Room membership guard verification failed." }
if (-not ([System.IO.File]::ReadAllText($SchemaPath).Contains("defaultRandom()"))) { throw "Database-generated Room ID verification failed." }
if (-not (([System.IO.File]::ReadAllText($RootPackagePath) | ConvertFrom-Json).scripts.check.Contains("api:build"))) { throw "Root check script verification failed." }

Write-Host "SERVER ROOM ID + AUTHORIZATION SCAFFOLD: PASS" -ForegroundColor Green
Write-Host "API root: $ApiRoot"
Write-Host "Backup: $BackupRoot"
Write-Host "Files created: $($Files.Count)"
Write-Host "Next: copy apps/api/.env.example to apps/api/.env, start PostgreSQL, install dependencies, run migration and checks."
