import { Module } from "@nestjs/common";
import { EndUserOnlyGuard } from "../rooms/end-user-only.guard";
import { RoomMembershipGuard } from "../rooms/room-membership.guard";
import { ResolutionController } from "./resolution.controller";
import { ResolutionService } from "./resolution.service";

@Module({
  controllers: [ResolutionController],
  providers: [ResolutionService, RoomMembershipGuard, EndUserOnlyGuard],
})
export class ResolutionModule {}