import { source, traffic } from "./soc";
import { Body, Controller, ForbiddenException, Get, Header, HttpException, Post, Req, Res, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Response } from "express";
import { z } from "zod";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { DatabaseService } from "../database/database.service";
import { authenticate, settings } from "./admin-policy";
import { SESSION_COOKIE_NAME } from "./session-cookie";

function admin(req:AuthenticatedRequest){
  if(req.auth?.accessLevel!=="ADMIN") throw new ForbiddenException();
  if(req.method==="POST"){
    const origin=req.headers.origin;
    if(!origin || origin==="null" || !(process.env.FRONTEND_ORIGIN||"").split(",").map(s=>s.trim()).includes(origin))
      throw new ForbiddenException();
  }
  return req.auth;
}
@Controller("admin/security")
export class AdminSecurityController {
  constructor(private readonly database:DatabaseService){}
  @Get()
  @SetMetadata("adminChallenge",true)
  @Header("Cache-Control","private, no-store")
  async status(@Req() req:AuthenticatedRequest){
    const a=admin(req);
    if(!a.adminRole)return {verified:false,configured:!!settings(a.principalId)};
    const cfg=settings(a.principalId);
    if(!cfg) throw new ForbiddenException();
    const sessions=await this.database.db.execute(sql`
      SELECT s.id,s.id=${a.sessionId} AS current,g.verified_at AS started,least(s.expires_at,g.expires_at) AS expires
      FROM browser_sessions s JOIN admin_grants g ON g.session_id=s.id AND g.principal_id=s.principal_id
      WHERE s.principal_id=${a.principalId} AND s.revoked_at IS NULL AND s.expires_at>now() AND g.expires_at>now() AND g.config_id=${cfg.version}
      ORDER BY g.verified_at DESC`);
    const events=await this.database.db.execute(sql`
      SELECT action, created_at AS at, principal_id=${a.principalId} AS mine FROM admin_auth_events
      WHERE principal_id=${a.principalId} OR ${a.adminRole==="SECURITY"} ORDER BY id DESC LIMIT 30`);
    return {verified:true,role:a.adminRole,sessions:sessions.rows,events:events.rows};
  }

  @Post("verify")
  @SetMetadata("adminChallenge",true)
  @Header("Cache-Control","private, no-store")
  async verify(@Req() req:AuthenticatedRequest,@Body() body:unknown,@Res({passthrough:true}) res:Response){
    const a=admin(req), id=a.principalId, sid=a.sessionId;
    const cfg=settings(id);
    const input=z.object({password:z.string().min(1).max(256),code:z.string().regex(/^[0-9]{6}$/)}).strict().safeParse(body);
    if(!cfg||!input.success)throw new ForbiddenException();
    const {tag,device}=source(req.ip,req.headers["user-agent"]);
    const token=randomBytes(32).toString("base64url");
    const hash=createHash("sha256").update(token).digest("hex");
    const old=createHash("sha256").update(req.cookies![SESSION_COOKIE_NAME]!).digest("hex");
    const result=await this.database.db.transaction(async tx=>{
      await tx.execute(sql`INSERT INTO admin_auth_state(principal_id) VALUES(${id}) ON CONFLICT DO NOTHING`);
      const state=(await tx.execute(sql`SELECT last_step,failures,blocked_until>clock_timestamp() AS blocked
        FROM admin_auth_state WHERE principal_id=${id} FOR UPDATE`)).rows[0];
      if(state.blocked)return "LOCKED";
      const session=(await tx.execute(sql`SELECT s.id FROM browser_sessions s JOIN principals p ON p.id=s.principal_id
        WHERE s.id=${sid} AND p.id=${id} AND p.access_level='ADMIN' AND s.token_hash=${old}
        AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() FOR UPDATE OF s,p`)).rows[0];
      if(!session) throw new UnauthorizedException();
      const step=await authenticate(cfg,input.data.password,input.data.code,Number(state.last_step),Date.now());
      if(step<0){
        const failures=Number(state.failures)%5+1;
        const action=failures===5?"LOCKED":"DENIED";
        await tx.execute(sql`UPDATE admin_auth_state SET failures=${failures},
          blocked_until=CASE WHEN ${failures}::int=5 THEN clock_timestamp()+interval '15 minutes' ELSE NULL END WHERE principal_id=${id}`);
        await tx.execute(sql`INSERT INTO admin_auth_events(principal_id,action,source_tag,device,signal)
          VALUES(${id},${action},${tag},${device},${failures===5?"LOCKOUT":failures===3?"REPEATED":null})`);
        return action;
      }
      await tx.execute(sql`UPDATE admin_auth_state SET last_step=${step},failures=0,blocked_until=NULL WHERE principal_id=${id}`);
      const row=(await tx.execute(sql`UPDATE browser_sessions SET token_hash=${hash} WHERE id=${sid}
        RETURNING floor(extract(epoch FROM expires_at)*1000)::bigint AS expires_ms`)).rows[0];
      const expires=new Date(Number(row?.expires_ms));
      if(!Number.isFinite(expires.getTime()) || expires.getTime()<=Date.now())
        throw new UnauthorizedException();
      await tx.execute(sql`INSERT INTO admin_grants(session_id,principal_id,role,config_id,expires_at)
        VALUES(${sid},${id},${cfg.role},${cfg.version},now()+interval '30 minutes')
        ON CONFLICT(session_id) DO UPDATE SET role=excluded.role,config_id=excluded.config_id,verified_at=now(),expires_at=excluded.expires_at`);
      await tx.execute(sql`INSERT INTO admin_auth_events(principal_id,action,source_tag,device) VALUES(${id},'VERIFIED',${tag},${device})`);
      return expires;
    });
    if(result==="LOCKED")throw new HttpException("Tạm khóa 15 phút.",429);
    if(!(result instanceof Date))throw new ForbiddenException();
    res.cookie(SESSION_COOKIE_NAME,token,{secure:process.env.NODE_ENV==="production",sameSite:"lax",httpOnly:true,path:"/",expires:result});
    return {verified:true};
  }

  @Post("revoke")
  @Header("Cache-Control","private, no-store")
  async revoke(@Req() req:AuthenticatedRequest,@Body() body:unknown){
    const a=admin(req);
    const input=z.object({id:z.string().uuid()}).strict().safeParse(body);
    if(!input.success||!a.adminRole)throw new ForbiddenException();
    await this.database.db.transaction(async tx=>{
      const rows=await tx.execute(sql`UPDATE browser_sessions SET revoked_at=now()
        WHERE principal_id=${a.principalId} AND id=${input.data.id} AND revoked_at IS NULL RETURNING id`);
      if(rows.rows.length!==1)throw new ForbiddenException();
      await tx.execute(sql`INSERT INTO admin_auth_events(principal_id,action) VALUES(${a.principalId},'REVOKED')`);
    });
    return {revoked:true};
  }
  @Get("soc")
  @Header("Cache-Control","private, no-store")
  async monitor(@Req() req:AuthenticatedRequest) {
    const a=admin(req);
    if(a.adminRole!=="SECURITY") throw new ForbiddenException();
    const alerts=await this.database.db.execute(sql`
      SELECT e.id::text AS id,e.signal,e.source_tag AS tag,e.device,e.created_at AS at,
        r.reviewed_at AS reviewed,r.reviewed_by=${a.principalId} AS mine
      FROM admin_auth_events e LEFT JOIN admin_soc_receipts r ON r.event_id=e.id
      WHERE e.signal IS NOT NULL
      ORDER BY (r.event_id IS NULL) DESC,e.id DESC LIMIT 30`);
    const recent=await this.database.db.execute(sql`
      SELECT action,source_tag AS tag,device,created_at AS at FROM admin_auth_events
      WHERE device IS NOT NULL ORDER BY id DESC LIMIT 10`);
    return {traffic:traffic.snapshot(),alerts:alerts.rows,recent:recent.rows};
  }

  @Post("soc/review")
  @Header("Cache-Control","private, no-store")
  async review(@Req() req:AuthenticatedRequest,@Body() body:unknown) {
    const a=admin(req);
    const input=z.object({id:z.string().regex(/^[1-9][0-9]{0,18}$/)}).strict().safeParse(body);
    if(a.adminRole!=="SECURITY" || !input.success || BigInt(input.data.id)>9223372036854775807n)
      throw new ForbiddenException();
    const row=await this.database.db.execute(sql`
      WITH alert AS (
        SELECT id FROM admin_auth_events WHERE id=${input.data.id} AND signal IS NOT NULL
      ), receipt AS (
        INSERT INTO admin_soc_receipts(event_id,reviewed_by)
        SELECT id,${a.principalId} FROM alert ON CONFLICT(event_id) DO NOTHING
      ) SELECT id FROM alert`);
    if(!row.rows.length) throw new ForbiddenException();
    return {reviewed:true};
  }
}
