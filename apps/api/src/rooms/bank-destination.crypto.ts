import { ServiceUnavailableException } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { BankDestinationDto } from "./bank-destination.dto";

export interface EncryptedBankDestination {
  bankCode: string;
  bankName: string;
  encryptedPayload: string;
  iv: string;
  authTag: string;
}

export interface BankDestinationCipherRecord extends EncryptedBankDestination {
  createdAt: Date;
}

function getEncryptionKey(): Buffer {
  const encoded = process.env.BANK_DESTINATION_ENCRYPTION_KEY;
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new ServiceUnavailableException(
      "Bank destination encryption is not configured correctly.",
    );
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new ServiceUnavailableException(
      "Bank destination encryption is not configured correctly.",
    );
  }

  return key;
}

function getAad(roomId: string, participantId: string): Buffer {
  return Buffer.from(
    `escrow:bank-destination:v1:${roomId}:${participantId}`,
    "utf8",
  );
}

export function encryptBankDestination(
  input: BankDestinationDto,
  roomId: string,
  participantId: string,
): EncryptedBankDestination {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  cipher.setAAD(getAad(roomId, participantId));

  const plaintext = Buffer.from(JSON.stringify({
    accountNumber: input.accountNumber,
    accountHolderName: input.accountHolderName.trim(),
  }), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    bankCode: input.bankCode.trim().toUpperCase(),
    bankName: input.bankName.trim(),
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

function decryptBankDestination(
  record: EncryptedBankDestination,
  roomId: string,
  participantId: string,
): { accountNumber: string; accountHolderName: string } {
  const encryptionKey = getEncryptionKey();
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      encryptionKey,
      Buffer.from(record.iv, "base64"),
    );
    decipher.setAAD(getAad(roomId, participantId));
    decipher.setAuthTag(Buffer.from(record.authTag, "base64"));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(record.encryptedPayload, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const parsed: unknown = JSON.parse(plaintext);

    if (typeof parsed !== "object" || parsed === null) {
      throw new Error("Invalid encrypted bank destination payload.");
    }
    const value = parsed as Record<string, unknown>;
    if (
      typeof value.accountNumber !== "string"
      || typeof value.accountHolderName !== "string"
    ) {
      throw new Error("Invalid encrypted bank destination fields.");
    }

    return {
      accountNumber: value.accountNumber,
      accountHolderName: value.accountHolderName,
    };
  } catch {
    throw new Error("Bank destination integrity verification failed.");
  }
}

function maskAccountNumber(value: string): string {
  return `•••• ${value.slice(-4)}`;
}

function maskAccountHolderName(value: string): string {
  return value.trim().split(/\s+/).filter(Boolean).map((word) => {
    const characters = Array.from(word);
    const visible = characters[0] ?? "*";
    const hiddenCount = Math.max(1, Math.min(5, characters.length - 1));
    return `${visible}${"*".repeat(hiddenCount)}`;
  }).join(" ");
}

export function toSafeBankDestination(
  record: BankDestinationCipherRecord,
  roomId: string,
  participantId: string,
) {
  const decrypted = decryptBankDestination(record, roomId, participantId);
  return {
    bankCode: record.bankCode,
    bankName: record.bankName,
    accountNumberMasked: maskAccountNumber(decrypted.accountNumber),
    accountHolderNameMasked: maskAccountHolderName(decrypted.accountHolderName),
    createdAt: record.createdAt.toISOString(),
  };
}
