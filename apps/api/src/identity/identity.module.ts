import { AdminSecurityController } from "./admin-security.controller";
import { Module } from "@nestjs/common";
import { IdentityController } from "./identity.controller";
import { IdentityService } from "./identity.service";

@Module({
  controllers: [IdentityController, AdminSecurityController],
  providers: [IdentityService],
  exports: [IdentityService],
})
export class IdentityModule {}