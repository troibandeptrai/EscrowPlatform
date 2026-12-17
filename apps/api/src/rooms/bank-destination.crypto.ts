import { ServiceUnavailableException } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { BankDestinationDto } from "./bank-destination.dto";

export interface EncryptedBankDestination {
  encryptionVersion: 2;
  bankCode: string;
  bankName: string;
  encryptedPayload: string;
  iv: string;
  authTag: string;
}

export interface BankDestinationCipherRecord {
  encryptionVersion: number;
  bankCode: string;
  bankName: string;
  encryptedPayload: string;
  iv: string;
  authTag: string;
  createdAt: Date;
}

interface DecryptedBankDestination {
  accountNumber: string;
  accountHolderName: string;
  bankCode: string | null;
  bankName: string | null;
}

function getEncryptionKey(): Buffer {
  const encoded = process.env.BANK_DESTINATION_ENCRYPTION_KEY;
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new ServiceUnavailableException("Bank destination encryption is not configured correctly.");
  }
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new ServiceUnavailableException("Bank destination encryption is not configured correctly.");
  }
  return key;
}

function getLegacyAad(roomId: string, participantId: string): Buffer {
  return Buffer.from(`escrow:bank-destination:v1:${roomId}:${participantId}`, "utf8");
}

function getV2Aad(
  roomId: string,
  participantId: string,
  bankCode: string,
  bankName: string,
): Buffer {
  return Buffer.from(JSON.stringify([
    "escrow:bank-destination:v2",
    roomId,
    participantId,
    bankCode,
    bankName,
  ]), "utf8");
}

export function encryptBankDestination(
  input: BankDestinationDto,
  roomId: string,
  participantId: string,
): EncryptedBankDestination {
  const bankCode = input.bankCode.trim();
  const bankName = input.bankName.normalize("NFC").trim();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  cipher.setAAD(getV2Aad(roomId, participantId, bankCode, bankName));

  const plaintext = Buffer.from(JSON.stringify({
    bankCode,
    bankName,
    accountNumber: input.accountNumber,
    accountHolderName: input.accountHolderName.normalize("NFC").trim(),
  }), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    encryptionVersion: 2,
    bankCode,
    bankName,
    encryptedPayload: encrypted.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

function decryptBankDestination(
  record: BankDestinationCipherRecord,
  roomId: string,
  participantId: string,
): DecryptedBankDestination {
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(record.iv, "base64"),
    );
    if (record.encryptionVersion === 1) {
      decipher.setAAD(getLegacyAad(roomId, participantId));
    } else if (record.encryptionVersion === 2) {
      decipher.setAAD(getV2Aad(roomId, participantId, record.bankCode, record.bankName));
    } else {
      throw new Error("Unsupported bank destination encryption version.");
    }
    decipher.setAuthTag(Buffer.from(record.authTag, "base64"));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(record.encryptedPayload, "base64")),
      decipher.final(),
    ]).toString("utf8");
    const parsed: unknown = JSON.parse(plaintext);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("Invalid encrypted bank destination payload.");
    }
    const value = parsed as Record<string, unknown>;
    if (typeof value.accountNumber !== "string" || typeof value.accountHolderName !== "string") {
      throw new Error("Invalid encrypted bank destination fields.");
    }

    if (record.encryptionVersion === 2) {
      if (value.bankCode !== record.bankCode || value.bankName !== record.bankName) {
        throw new Error("Authenticated bank identity does not match its persisted columns.");
      }
      return {
        accountNumber: value.accountNumber,
        accountHolderName: value.accountHolderName,
        bankCode: value.bankCode,
        bankName: value.bankName,
      };
    }

    return {
      accountNumber: value.accountNumber,
      accountHolderName: value.accountHolderName,
      bankCode: null,
      bankName: null,
    };
  } catch {
    throw new Error("Bank destination integrity verification failed.");
  }
}

export function assertBankDestinationIntegrity(
  record: BankDestinationCipherRecord,
  roomId: string,
  participantId: string,
): void {
  if (record.encryptionVersion !== 2) {
    throw new Error("Legacy bank destination is not eligible for beneficiary integrity verification.");
  }
  const decrypted = decryptBankDestination(record, roomId, participantId);
  if (
    decrypted.bankCode !== record.bankCode
    || decrypted.bankName !== record.bankName
  ) {
    throw new Error("Bank destination bank identity integrity check failed.");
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
    bankCode: record.encryptionVersion === 2 ? record.bankCode : "UNVERIFIED",
    bankName: record.encryptionVersion === 2
      ? record.bankName
      : "Thông tin ngân hàng cũ chưa được xác thực",
    accountNumberMasked: maskAccountNumber(decrypted.accountNumber),
    accountHolderNameMasked: maskAccountHolderName(decrypted.accountHolderName),
    integrityVerified: record.encryptionVersion === 2
      && decrypted.bankCode === record.bankCode
      && decrypted.bankName === record.bankName,
    createdAt: record.createdAt.toISOString(),
  };
}