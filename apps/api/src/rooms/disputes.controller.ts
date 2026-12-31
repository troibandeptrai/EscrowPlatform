import { RoomOriginGuard } from "./room-origin.guard";
import {
  ForbiddenException,
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Param,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import { z } from "zod";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { RoomMembershipGuard } from "./room-membership.guard";
import { EndUserOnlyGuard } from "./end-user-only.guard";
import { DisputesService } from "./disputes.service";

const content = z
  .string()
  .trim()
  .min(1)
  .max(600)
  .refine((v) => !v.includes("\x00"));
const id = z.string().uuid();
const member = z.discriminatedUnion("action", [
  z.object({ action: z.literal("OPEN"), text: content }).strict(),
  z.object({ action: z.literal("INVITE"), id }).strict(),
  z.object({ action: z.literal("WITHDRAW"), id }).strict(),
]);
const admin = z.discriminatedUnion("action", [
  z.object({ action: z.enum(["JOIN", "LEAVE"]), id }).strict(),
  z
    .object({
      action: z.literal("READ"),
      id,
      before: z.number().int().positive().max(2147483647).optional(),
    })
    .strict(),
  z.object({ action: z.literal("NOTE"), id, text: content }).strict(),
  z.object({ action: z.literal("PHONE"), id, role: z.enum(["BUYER", "SELLER"]) }).strict(),
]);
export type MemberAction = z.infer<typeof member>;
export type AdminAction = z.infer<typeof admin>;

@Controller("rooms/:roomId/dispute")
@UseGuards(RoomMembershipGuard, EndUserOnlyGuard)
export class DisputeController {
  constructor(private readonly service: DisputesService) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  view(@Param("roomId") room: string, @Req() req: AuthenticatedRequest) {
    return this.service.view(room, req.auth!);
  }
  @Post()
  @UseGuards(RoomOriginGuard)
  @Header("Cache-Control", "private, no-store")
  change(@Param("roomId") room: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = member.safeParse(body);
    if (!input.success) throw new BadRequestException("Nội dung không hợp lệ.");
    return this.service.change(room, req.auth!, input.data);
  }
}

@Controller("observer/disputes")
export class DisputeObserverController {
  constructor(private readonly service: DisputesService) {}
  @Get()
  @Header("Cache-Control", "private, no-store")
  list(@Req() req: AuthenticatedRequest) {
    return this.service.list(req.auth!);
  }
  @Get("all")
  @Header("Cache-Control", "private, no-store")
  directory(@Req() req: AuthenticatedRequest) {
    return this.service.directory(req.auth!);
  }
  @Post(":roomId")
  @UseGuards(RoomOriginGuard)
  @Header("Cache-Control", "private, no-store")
  observe(@Param("roomId") room: string, @Req() req: AuthenticatedRequest, @Body() body: unknown) {
    const input = admin.safeParse(body);
    if (!input.success) throw new BadRequestException("Yêu cầu không hợp lệ.");
    if ((input.data.action==="PHONE" || input.data.action==="NOTE") &&
        !["REVIEWER","SECURITY"].includes(req.auth!.adminRole || "")) throw new ForbiddenException();
    return this.service.observe(room, req.auth!, input.data);
  }
}
