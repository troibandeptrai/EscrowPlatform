import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";
import { readdir, readFile } from "node:fs/promises";
import { resolve, relative, extname } from "node:path";
import * as ts from "typescript";
import {
  decryptParticipantPersonalData,
  encryptParticipantPersonalData,
} from "../src/common/personal-data.crypto";
import { assertSafePaymentEventMetadata } from "../src/payments/payment-intent.policy";

type Finding = { file: string; line: number; message: string };

function queryFirstArgumentIsStatic(node: ts.Expression, fileName: string): boolean {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return true;
  // The migration runner executes SQL files shipped with the application; it is not request input.
  const normalized = fileName.replace(/\\/g, "/");
  return (ts.isIdentifier(node)
      && node.text === "migration"
      && normalized.endsWith("src/database/migrate.ts"))
    || (ts.isIdentifier(node)
      && node.text === "migrationSql"
      && normalized.endsWith("scripts/finalize-sensitive-data.ts"));
}

export function inspectSqlSource(sourceText: string, fileName: string): Finding[] {
  const source = ts.createSourceFile(fileName, sourceText, ts.ScriptTarget.Latest, true);
  const findings: Finding[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text;
      if (method === "raw") {
        const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
        findings.push({ file: fileName, line: pos.line + 1, message: "sql.raw() is prohibited in application code." });
      }
      if (["unsafe", "queryRawUnsafe", "$queryRawUnsafe", "executeRawUnsafe", "$executeRawUnsafe"].includes(method)) {
        const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
        findings.push({ file: fileName, line: pos.line + 1, message: "Unsafe query API is prohibited." });
      }
      if (method === "query") {
        const first = node.arguments[0];
        if (!first || !queryFirstArgumentIsStatic(first, fileName)) {
          const pos = source.getLineAndCharacterOfPosition(node.getStart(source));
          findings.push({ file: fileName, line: pos.line + 1, message: "Database query text must be a static literal; pass user data separately as parameters." });
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(source);
  return findings;
}

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(path));
    else if (entry.isFile() && extname(entry.name) === ".ts") files.push(path);
  }
  return files;
}

async function main(): Promise<void> {
  // Isolated test key. Never print or persist it.
  process.env.PERSONAL_DATA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const roomId = "50d9bd86-5eaa-4df8-9d61-8ea0d26a3db1";
  const participantId = "6a2c64c1-a8f2-4b95-92b0-3ecf0a4f7c11";
  const personal = {
    displayName: "SYNTHETIC TEST PERSON",
    phoneNumber: "84912345678",
  };
  const legacyPersonalWithFormatting = {
    displayName: "  LEGACY TEST PERSON  ",
    phoneNumber: " +84 912 345 678 ",
  };
  const encryptedLegacyPersonal = encryptParticipantPersonalData(
    legacyPersonalWithFormatting,
    roomId,
    participantId,
  );
  assert.deepEqual(
    decryptParticipantPersonalData(encryptedLegacyPersonal, roomId, participantId),
    legacyPersonalWithFormatting,
    "Backfill encryption must preserve existing personal-data formatting exactly.",
  );

  const encryptedPersonal = encryptParticipantPersonalData(personal, roomId, participantId);
  const encryptedPersonalAgain = encryptParticipantPersonalData(personal, roomId, participantId);
  assert.notEqual(encryptedPersonal.personalDataIv, encryptedPersonalAgain.personalDataIv, "Each encryption must use a fresh random IV.");
  assert.deepEqual(decryptParticipantPersonalData(encryptedPersonal, roomId, participantId), personal);
  assert.equal(Buffer.from(encryptedPersonal.encryptedPersonalDataPayload, "base64").includes(Buffer.from(personal.phoneNumber)), false);
  assert.equal(Buffer.from(encryptedPersonal.encryptedPersonalDataPayload, "base64").includes(Buffer.from(personal.displayName)), false);
  assert.throws(() => decryptParticipantPersonalData(encryptedPersonal, roomId, `${participantId}-wrong`));
  const alteredPersonalIv = randomBytes(12).toString("base64");
  assert.throws(() => decryptParticipantPersonalData({ ...encryptedPersonal, personalDataIv: alteredPersonalIv }, roomId, participantId));
  const alteredPersonalTag = Buffer.from(encryptedPersonal.personalDataAuthTag, "base64");
  alteredPersonalTag[0] = (alteredPersonalTag[0] ?? 0) ^ 1;
  assert.throws(() => decryptParticipantPersonalData({ ...encryptedPersonal, personalDataAuthTag: alteredPersonalTag.toString("base64") }, roomId, participantId));
  process.stdout.write("PASS: participant personal data AES-256-GCM encrypt/decrypt, fresh IVs, AAD binding and tamper rejection.\n");
  const validKey = process.env.PERSONAL_DATA_ENCRYPTION_KEY;
  process.env.PERSONAL_DATA_ENCRYPTION_KEY = "invalid-key";
  assert.throws(() => encryptParticipantPersonalData(personal, roomId, participantId), ServiceUnavailableException);
  if (validKey) process.env.PERSONAL_DATA_ENCRYPTION_KEY = validKey;

  assert.deepEqual(assertSafePaymentEventMetadata({ provider: "mock", currency: "VND" }), { provider: "mock", currency: "VND" });
  assert.throws(() => assertSafePaymentEventMetadata({ phoneNumber: "84912345678" }));
  assert.throws(() => assertSafePaymentEventMetadata({ accountNumber: "1234567890" }));
  assert.throws(() => assertSafePaymentEventMetadata({ provider: "real-provider-secret" }));
  process.stdout.write("PASS: payment-event metadata allowlist rejects PII, account data and unapproved provider values.\n");

  const scopeChecks = [
    "src/database/schema.ts",
    "src/rooms/rooms.service.ts",
    "src/rooms/room-code-claim.service.ts",
    "src/payments/payment-intent.service.ts",
    "src/common/personal-data.crypto.ts",
    "db/migrations/0009_sensitive_data_encryption.sql",
    "db/migrations/0010_remove_legacy_plaintext_sensitive_data.sql",
    "scripts/backfill-sensitive-data.ts",
    "scripts/finalize-sensitive-data.ts",
  ];
  for (const relativePath of scopeChecks) {
    const source = await readFile(resolve(process.cwd(), relativePath), "utf8");
    assert.equal(source.includes("encrypted_terms_payload"), false, `${relativePath} must not encrypt room terms.`);
    assert.equal(source.includes("encryptRoomTerms"), false, `${relativePath} must not encrypt room terms.`);
    assert.equal(source.includes("decryptRoomTerms"), false, `${relativePath} must not decrypt room terms.`);
  }
  const roomSchema = await readFile(resolve(process.cwd(), "src/database/schema.ts"), "utf8");
  assert.match(roomSchema, /terms:\s*jsonb\("terms"\)/, "Room terms must remain queryable JSONB.");
  process.stdout.write("PASS: encryption scope guard confirms only participant personal data is application-encrypted; room terms remain JSONB.\n");

  const unsafeFixture = "pool.query('SELECT * FROM rooms WHERE id = ' + userInput); sql.raw(userInput);";
  assert.equal(inspectSqlSource(unsafeFixture, "fixture.ts").length, 2);
  const unsafeTemplateFixture = "pool.query(`SELECT * FROM rooms WHERE id = ${userInput}`);";
  assert.equal(inspectSqlSource(unsafeTemplateFixture, "fixture.ts").length, 1);
  const safeFixture = 'pool.query("SELECT * FROM rooms WHERE id = $1", [roomId]); db.select().from(rooms).where(eq(rooms.id, roomId));';
  assert.equal(inspectSqlSource(safeFixture, "fixture.ts").length, 0);

  const sourceFiles = [
    ...await walk(resolve(process.cwd(), "src")),
    ...await walk(resolve(process.cwd(), "scripts")),
  ];
  const allFindings: Finding[] = [];
  for (const file of sourceFiles) {
    const sourceText = await readFile(file, "utf8");
    allFindings.push(...inspectSqlSource(sourceText, relative(process.cwd(), file)));
  }
  if (allFindings.length > 0) {
    for (const finding of allFindings) {
      process.stderr.write(`${finding.file}:${finding.line}: ${finding.message}\n`);
    }
    throw new Error("Unsafe SQL construction patterns were found.");
  }
  process.stdout.write(`PASS: SQL construction audit (${sourceFiles.length} API source and script TypeScript files; no dynamic query strings, sql.raw or unsafe APIs).\n`);
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Security tests failed."}\n`);
  process.exitCode = 1;
});
