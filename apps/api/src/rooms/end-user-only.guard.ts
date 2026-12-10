import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import type { AuthenticatedRequest } from "../common/authenticated-request";

@Injectable()
export class EndUserOnlyGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();

    if (!request.auth || request.auth.accessLevel !== "USER") {
      throw new ForbiddenException(
        "Phiên quản trị không được tạo phòng hoặc chiếm slot giao dịch.",
      );
    }

    return true;
  }
}