import { BadRequestException, Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from "@nestjs/common";
import type { AuthenticatedRequest } from "../common/authenticated-request";
import { createRoomSchema } from "./create-room.dto";
import { RoomMembershipGuard } from "./room-membership.guard";
import { RoomsService } from "./rooms.service";
import { AdminAuditService } from "./admin-audit.service";
import { EndUserOnlyGuard } from "./end-user-only.guard";
import { parsePublicRoomId } from "./room-id";
import { RoomCodeClaimService } from "./room-code-claim.service";
import { claimRoomCodeSchema } from "./room-code-claim.dto";
import { roomCodePreviewSchema } from "./room-code-preview.dto";
import { bankDestinationSchema } from "./bank-destination.dto";
import { BankDestinationService } from "./bank-destination.service";

@Controller("rooms")
export class RoomsController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly roomCodeClaim: RoomCodeClaimService,
    private readonly adminAudit: AdminAuditService,
  ) {}

  @Post("lookup")
  @UseGuards(EndUserOnlyGuard)
  async lookup(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = roomCodePreviewSchema.safeParse(body);

    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Room Code không đúng định dạng.",
      });
    }

    const remoteAddress =
      request.ip ?? request.socket.remoteAddress ?? "unknown";

    return this.roomCodeClaim.preview(
      request.auth!.principalId,
      remoteAddress,
      parsed.data.roomCode,
    );
  }
  @Post("claim")
  @UseGuards(EndUserOnlyGuard)
  async claim(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = claimRoomCodeSchema.safeParse(body);

    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Dữ liệu tham gia phòng không hợp lệ.",
        issues: parsed.error.issues,
      });
    }

    const remoteAddress =
      request.ip ?? request.socket.remoteAddress ?? "unknown";

    return this.roomCodeClaim.claim(
      request.auth!.principalId,
      remoteAddress,
      parsed.data,
    );
  }

  @Post()
  @UseGuards(EndUserOnlyGuard)
  async create(@Req() request: AuthenticatedRequest, @Body() body: unknown) {
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({ code: "VALIDATION_ERROR", message: "Dữ liệu tạo phòng không hợp lệ.", issues: parsed.error.issues });
    }
    return this.rooms.create(request.auth!.principalId, parsed.data);
  }

  @Get()
  async listMine(@Req() request: AuthenticatedRequest) {
    const auth = request.auth!;

    if (auth.accessLevel === "ADMIN") {
      await this.adminAudit.recordRoomList(auth.principalId);
    }

    return this.rooms.listMine(auth.principalId, auth.accessLevel);
  }
}

@Controller("rooms/:roomId")
@UseGuards(RoomMembershipGuard)
export class RoomResourceController {
  constructor(
    private readonly rooms: RoomsService,
    private readonly adminAudit: AdminAuditService,
    private readonly bankDestinations: BankDestinationService,
  ) {}

  @Get("bank-destination")
  @UseGuards(EndUserOnlyGuard)
  async getMyBankDestination(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.bankDestinations.getMine(roomId, request.auth!.principalId);
  }

  @Post("bank-destination")
  @UseGuards(EndUserOnlyGuard)
  async createMyBankDestination(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const parsed = bankDestinationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Thông tin tài khoản ngân hàng không hợp lệ.",
        issues: parsed.error.issues,
      });
    }

    return this.bankDestinations.createForMine(
      roomId,
      request.auth!.principalId,
      parsed.data,
    );
  }

  @Patch("bank-destination")
  @UseGuards(EndUserOnlyGuard)
  async updateMyBankDestination(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
    @Body() body: unknown,
  ) {
    const parsed = bankDestinationSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "Thông tin tài khoản ngân hàng không hợp lệ.",
        issues: parsed.error.issues,
      });
    }

    return this.bankDestinations.updateForMine(
      roomId,
      request.auth!.principalId,
      parsed.data,
    );
  }

  // Keep all room-scoped REST handlers in this controller so the membership guard
  // protects every current and future handler at the controller boundary.
  @Get()
  async getRoom(
    @Param("roomId") roomId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const isAdmin = request.auth!.accessLevel === "ADMIN";
    const room = await this.rooms.getMemberRoom(roomId, request.auth!.principalId);

    // Audit only after confirming the target room exists.
    if (isAdmin) {
      await this.adminAudit.recordRoomRead(
        request.auth!.principalId,
        parsePublicRoomId(roomId),
      );
    }

    return room;
  }
}
