import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from "@nestjs/common";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingHttpHeaders } from "node:http";
import type {
  PaymentWebhookAdapter,
  VerifiedPaymentWebhookEvent,
} from "./payment-webhook.types";

const MAX_BODY_BYTES = 64 * 1024;
const MAX_CLOCK_SKEW_MS = 5 * 60 * 1000;

function readHeader(headers: IncomingHttpHeaders, name: string): string | undefined {
  const value = headers[name];
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

@Injectable()
export class MockHmacWebhookAdapter implements PaymentWebhookAdapter {
  verifyAndNormalize(
    rawBody: Buffer,
    headers: IncomingHttpHeaders,
  ): VerifiedPaymentWebhookEvent {
    if (rawBody.length < 1 || rawBody.length > MAX_BODY_BYTES) {
      throw new BadRequestException("Webhook body size is invalid.");
    }

    const timestampHeader = readHeader(headers, "x-nguoitrunggian-test-timestamp");
    const eventId = readHeader(headers, "x-nguoitrunggian-test-event-id");
    const signatureHeader = readHeader(headers, "x-nguoitrunggian-test-signature");

    if (
      !timestampHeader || !/^\d{10}$/.test(timestampHeader) ||
      !eventId || !/^[A-Za-z0-9._:-]{16,128}$/.test(eventId) ||
      !signatureHeader || !/^sha256=[a-f0-9]{64}$/i.test(signatureHeader)
    ) {
      throw new UnauthorizedException("Webhook authentication headers are invalid.");
    }

    const timestampSeconds = Number(timestampHeader);
    const signedAt = new Date(timestampSeconds * 1000);
    if (
      !Number.isSafeInteger(timestampSeconds) ||
      !Number.isFinite(signedAt.getTime()) ||
      Math.abs(Date.now() - signedAt.getTime()) > MAX_CLOCK_SKEW_MS
    ) {
      throw new UnauthorizedException("Webhook timestamp is outside the accepted window.");
    }

    const secret = process.env.NGUOITRUNGGIAN_TEST_WEBHOOK_SECRET ?? "";
    if (Buffer.byteLength(secret, "utf8") < 32) {
      throw new ServiceUnavailableException("Test webhook adapter is not configured.");
    }

    const expected = createHmac("sha256", secret)
      .update(`${timestampHeader}.${eventId}.`, "utf8")
      .update(rawBody)
      .digest();
    const supplied = Buffer.from(signatureHeader.slice("sha256=".length), "hex");

    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      throw new UnauthorizedException("Webhook signature is invalid.");
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new BadRequestException("Webhook payload is not valid JSON.");
    }

    if (!isRecord(parsed)) throw new BadRequestException("Webhook payload must be an object.");

    const providerReference = parsed.providerReference;
    const amount = parsed.amount;
    const currency = parsed.currency;
    const eventType = parsed.eventType;
    const occurredAtRaw = parsed.occurredAt;
    const occurredAt = typeof occurredAtRaw === "string"
      ? new Date(occurredAtRaw)
      : new Date(Number.NaN);

    if (
      eventType !== "PAYMENT_NOTIFICATION" ||
      typeof providerReference !== "string" ||
      providerReference.length < 1 || providerReference.length > 128 ||
      /[\u0000-\u001f\u007f]/.test(providerReference) ||
      !Number.isSafeInteger(amount) || (amount as number) <= 0 ||
      currency !== "VND" ||
      !Number.isFinite(occurredAt.getTime()) ||
      occurredAt.getTime() > Date.now() + MAX_CLOCK_SKEW_MS
    ) {
      throw new BadRequestException("Webhook payload fields are invalid.");
    }

    return {
      providerEventId: eventId,
      eventType,
      providerReference,
      amount: amount as number,
      currency: "VND",
      occurredAt,
      signedAt,
      payloadHash: createHash("sha256").update(rawBody).digest("hex"),
    };
  }
}