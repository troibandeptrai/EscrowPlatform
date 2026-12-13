import "dotenv/config";
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import { AppModule } from "./app.module";
import { assertPersonalDataEncryptionKeyConfigured } from "./common/personal-data.crypto";

async function bootstrap(): Promise<void> {
  assertPersonalDataEncryptionKeyConfigured();
  const app = await NestFactory.create(AppModule, { rawBody: true });
  app.use(cookieParser());

  const trustProxyRaw = process.env.TRUST_PROXY_HOPS ?? "0";
  if (!/^\d+$/.test(trustProxyRaw)) {
    throw new Error("TRUST_PROXY_HOPS must be a non-negative integer.");
  }
  const trustProxyHops = Number(trustProxyRaw);
  if (!Number.isSafeInteger(trustProxyHops) || trustProxyHops > 5) {
    throw new Error("TRUST_PROXY_HOPS must be between 0 and 5.");
  }
  app.getHttpAdapter().getInstance().set("trust proxy", trustProxyHops);
  app.setGlobalPrefix("api/v1");

  const frontendOrigin = process.env.FRONTEND_ORIGIN;
  if (frontendOrigin) {
    const allowedOrigins = frontendOrigin.split(",").map((value) => value.trim()).filter(Boolean);
    app.enableCors({ origin: allowedOrigins, credentials: true, methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"] });
  }

  const port = Number(process.env.API_PORT ?? "4000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("API_PORT is invalid.");
  const host = (process.env.API_HOST ?? "127.0.0.1").trim();

  if (!host) {
    throw new Error("API_HOST must not be empty.");
  }

  await app.listen(port, host);
  process.stdout.write(`Escrow API listening on ${host}:${port}/api/v1\n`);
}

void bootstrap().catch((error: unknown) => {
  if (process.env.NODE_ENV === "production") {
    process.stderr.write("Escrow API startup failed. Check restricted server diagnostics.\n");
  } else {
    process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  }
  process.exitCode = 1;
});
