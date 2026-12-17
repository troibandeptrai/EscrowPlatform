import { Controller, Get, Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { DatabaseModule } from "./database/database.module";
import { IdentityModule } from "./identity/identity.module";
import { SessionGuard } from "./identity/session.guard";
import { RoomsModule } from "./rooms/rooms.module";
import { PaymentsModule } from "./payments/payments.module";
import { LedgerModule } from "./ledger/ledger.module";
import { ResolutionModule } from "./resolutions/resolution.module";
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
  imports: [DatabaseModule, IdentityModule, RoomsModule, PaymentsModule, LedgerModule, ResolutionModule],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: SessionGuard }],
})
export class AppModule {}
