import { ServiceUnavailableException } from "@nestjs/common";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";

// Fixed v1 AAD wire bytes. Changing them invalidates previously encrypted rows.
const PARTICIPANT_V1_NAMESPACE = Buffer.from([108, 111, 119, 112, 97, 121]).toString("ascii");

const PARTICIPANT_PERSONAL_DATA_SCHEMA = z.object({
  // Validate without transforming: backfill must preserve the exact legacy value.
  displayName: z.string().min(1).max(100).refine((value) => value.trim().length > 0),
  phoneNumber: z.string().min(1).max(32).refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }),
}).strict();

export type ParticipantPersonalData = z.infer<typeof PARTICIPANT_PERSONAL_DATA_SCHEMA>;

export interface EncryptedParticipantPersonalData {
  encryptedPersonalDataPayload: string;
  personalDataIv: string;
  personalDataAuthTag: string;
}

function getEncryptionKey(): Buffer {
  const encoded = process.env.PERSONAL_DATA_ENCRYPTION_KEY;
  if (!encoded || !/^[A-Za-z0-9+/]{43}=$/.test(encoded)) {
    throw new ServiceUnavailableException(
      "Personal data encryption is not configured correctly.",
    );
  }

  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new ServiceUnavailableException(
      "Personal data encryption is not configured correctly.",
    );
  }
  return key;
}

export function assertPersonalDataEncryptionKeyConfigured(): void {
  getEncryptionKey();
}

function decodeCanonicalBase64(value: string, label: string): Buffer {
  const decoded = Buffer.from(value, "base64");
  if (decoded.length === 0 || decoded.toString("base64") !== value) {
    throw new Error(`Protected data ${label} is malformed.`);
  }
  return decoded;
}

function encryptJson(value: unknown, aad: string): {
  encryptedPayload: string;
  iv: string;
  authTag: string;
} {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv, {
    authTagLength: 16,
  });
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const plaintext = Buffer.from(JSON.stringify(value), "utf8");
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);

  return {
    encryptedPayload: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: cipher.getAuthTag().toString("base64"),
  };
}

function decryptJson(
  record: { encryptedPayload: string; iv: string; authTag: string },
  aad: string,
): unknown {
  const encryptionKey = getEncryptionKey();
  try {
    const iv = decodeCanonicalBase64(record.iv, "IV");
    const authTag = decodeCanonicalBase64(record.authTag, "authentication tag");
    const ciphertext = decodeCanonicalBase64(record.encryptedPayload, "ciphertext");
    if (iv.length !== 12 || authTag.length !== 16) {
      throw new Error("Protected data cryptographic field length is invalid.");
    }

    const decipher = createDecipheriv("aes-256-gcm", encryptionKey, iv, {
      authTagLength: 16,
    });
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]).toString("utf8");
    return JSON.parse(plaintext) as unknown;
  } catch {
    // Do not return ciphertext, plaintext, key material or parser details.
    throw new Error("Protected data integrity verification failed.");
  }
}

export function encryptParticipantPersonalData(
  input: unknown,
  roomId: string,
  participantId: string,
): EncryptedParticipantPersonalData {
  const parsed = PARTICIPANT_PERSONAL_DATA_SCHEMA.parse(input);
  const encrypted = encryptJson(
    parsed,
    `${PARTICIPANT_V1_NAMESPACE}:participant-personal-data:v1:${roomId}:${participantId}`,
  );
  return {
    encryptedPersonalDataPayload: encrypted.encryptedPayload,
    personalDataIv: encrypted.iv,
    personalDataAuthTag: encrypted.authTag,
  };
}

export function decryptParticipantPersonalData(
  record: {
    encryptedPersonalDataPayload: string;
    personalDataIv: string;
    personalDataAuthTag: string;
  },
  roomId: string,
  participantId: string,
): ParticipantPersonalData {
  const value = decryptJson({
    encryptedPayload: record.encryptedPersonalDataPayload,
    iv: record.personalDataIv,
    authTag: record.personalDataAuthTag,
  }, `${PARTICIPANT_V1_NAMESPACE}:participant-personal-data:v1:${roomId}:${participantId}`);
  try {
    return PARTICIPANT_PERSONAL_DATA_SCHEMA.parse(value);
  } catch {
    throw new Error("Participant personal-data integrity verification failed.");
  }
}
