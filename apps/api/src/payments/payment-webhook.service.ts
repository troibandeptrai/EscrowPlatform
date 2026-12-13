import {
  ConflictException,
  Inject,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DatabaseService } from "../database/database.service";
import { paymentProviderEventInbox } from "../database/schema";
import {
  PAYMENT_WEBHOOK_ADAPTERS,
  type PaymentWebhookAdapter,
} from "./payment-webhook.types";

@Injectable()
export class PaymentWebhookService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(PAYMENT_WEBHOOK_ADAPTERS)
    private readonly adapters: Map<string, PaymentWebhookAdapter>,
  ) {}

  async accept(
    provider: string,
    rawBody: Buffer,
    headers: import("node:http").IncomingHttpHeaders,
  ): Promise<{ accepted: true; duplicate: boolean; inboxId: string }> {
    if (!/^[a-z0-9_-]{1,32}$/.test(provider)) {
      throw new ServiceUnavailableException("Webhook provider is not configured.");
    }

    const adapter = this.adapters.get(provider);
    if (!adapter) throw new ServiceUnavailableException("Webhook provider is not configured.");

    const event = adapter.verifyAndNormalize(rawBody, headers);

    const [inserted] = await this.database.db
      .insert(paymentProviderEventInbox)
      .values({
        provider,
        providerEventId: event.providerEventId,
        eventType: event.eventType,
        providerReference: event.providerReference,
        amount: event.amount,
        currency: event.currency,
        occurredAt: event.occurredAt,
        payloadHash: event.payloadHash,
        signedAt: event.signedAt,
        processingStatus: "RECEIVED",
      })
      .onConflictDoNothing({
        target: [paymentProviderEventInbox.provider, paymentProviderEventInbox.providerEventId],
      })
      .returning({ id: paymentProviderEventInbox.id });

    if (inserted) {
      return { accepted: true, duplicate: false, inboxId: inserted.id };
    }

    const [existing] = await this.database.db.select({
      id: paymentProviderEventInbox.id,
      payloadHash: paymentProviderEventInbox.payloadHash,
    }).from(paymentProviderEventInbox).where(and(
      eq(paymentProviderEventInbox.provider, provider),
      eq(paymentProviderEventInbox.providerEventId, event.providerEventId),
    )).limit(1);

    if (!existing) throw new ServiceUnavailableException("Webhook inbox could not be verified.");
    if (existing.payloadHash !== event.payloadHash) {
      throw new ConflictException("Provider event ID was reused with a different payload.");
    }

    return { accepted: true, duplicate: true, inboxId: existing.id };
  }
}