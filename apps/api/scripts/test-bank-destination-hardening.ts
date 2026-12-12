import assert from "node:assert/strict";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import { BankCatalogueService } from "../src/rooms/bank-catalogue.service";
import { canUpdateBankDestination } from "../src/rooms/bank-destination.service";

const validInput = {
  bankCode: "VCB",
  bankName: "Vietcombank",
  accountNumber: "1234567890",
  accountHolderName: "NGUYEN VAN A",
};

async function expectHttpStatus(
  action: () => Promise<unknown>,
  expectedStatus: number,
): Promise<void> {
  let thrown: unknown;
  try {
    await action();
  } catch (error) {
    thrown = error;
  }

  assert.ok(thrown instanceof Error, `Expected HTTP ${expectedStatus} error.`);
  if (thrown instanceof BadRequestException || thrown instanceof ServiceUnavailableException) {
    assert.equal(thrown.getStatus(), expectedStatus);
    return;
  }
  throw thrown;
}

async function main(): Promise<void> {
  const originalFetch = globalThis.fetch;
  let fetchCount = 0;

  try {
    globalThis.fetch = (async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({
        code: "00",
        data: [{
          code: "VCB",
          shortName: "Vietcombank",
          name: "Joint Stock Commercial Bank for Foreign Trade of Vietnam",
        }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }) as typeof fetch;

    const catalogue = new BankCatalogueService();
    const canonical = await catalogue.validateDestination(validInput);
    assert.equal(canonical.bankCode, "VCB");
    assert.equal(canonical.bankName, "Vietcombank");
    await catalogue.validateDestination(validInput);
    assert.equal(fetchCount, 1, "Catalogue should be cached for subsequent validations.");

    await expectHttpStatus(
      () => catalogue.validateDestination({ ...validInput, bankCode: "UNKNOWN" }),
      400,
    );
    await expectHttpStatus(
      () => catalogue.validateDestination({ ...validInput, bankName: "Not Vietcombank" }),
      400,
    );

    assert.equal(
      canUpdateBankDestination("WAITING_FOR_PARTICIPANT", "creator-id", "creator-id"),
      true,
    );
    assert.equal(
      canUpdateBankDestination("WAITING_FOR_PARTICIPANT", "creator-id", "other-id"),
      false,
    );
    assert.equal(
      canUpdateBankDestination("WAITING_FOR_PAYMENT", "creator-id", "creator-id"),
      false,
    );
    assert.equal(
      canUpdateBankDestination("WAITING_FOR_DELIVERY", "creator-id", "creator-id"),
      false,
    );

    globalThis.fetch = (async () => {
      throw new Error("Synthetic provider outage.");
    }) as typeof fetch;
    await expectHttpStatus(
      () => new BankCatalogueService().validateDestination(validInput),
      503,
    );

    process.stdout.write("Bank destination hardening tests: PASS\n");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exitCode = 1;
});
