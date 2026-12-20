import { DisputeController, DisputeObserverController } from "./disputes.controller";
import { DisputesService } from "./disputes.service";
import { RoomLiveService } from "./room-live.service";
import { RoomChatService } from "./room-chat.service";
import { Module } from "@nestjs/common";
import { RoomMembershipGuard } from "./room-membership.guard";
import { RoomResourceController, RoomsController } from "./rooms.controller";
import { RoomsService } from "./rooms.service";
import { AdminAuditService } from "./admin-audit.service";
import { EndUserOnlyGuard } from "./end-user-only.guard";
import { RoomCodeClaimService } from "./room-code-claim.service";
import { RoomLifecycleService } from "./room-lifecycle.service";
import { BankDestinationService } from "./bank-destination.service";
import { BankCatalogueService } from "./bank-catalogue.service";

@Module({
  controllers: [DisputeController, DisputeObserverController, RoomsController, RoomResourceController],
  providers: [DisputesService, RoomChatService, RoomLiveService, RoomsService, RoomMembershipGuard, RoomCodeClaimService, AdminAuditService, EndUserOnlyGuard, RoomLifecycleService, BankDestinationService, BankCatalogueService],
})
export class RoomsModule {}