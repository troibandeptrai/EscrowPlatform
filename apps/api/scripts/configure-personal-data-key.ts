import "dotenv/config";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

function isValidKey(value: string | undefined): value is string {
  if (!value || !/^[A-Za-z0-9+/]{43}=$/.test(value)) return false;
  const decoded = Buffer.from(value, "base64");
  return decoded.length === 32 && decoded.toString("base64") === value;
}

async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Local personal-data key generation is disabled in production. Use an approved secret manager.");
  }
  const envPath = resolve(process.cwd(), ".env");
  let content: string;
  try {
    content = await readFile(envPath, "utf8");
  } catch {
    if (process.env.PERSONAL_DATA_ENCRYPTION_KEY) {
      if (!isValidKey(process.env.PERSONAL_DATA_ENCRYPTION_KEY)) {
        throw new Error("PERSONAL_DATA_ENCRYPTION_KEY from the process environment is invalid.");
      }
      process.stdout.write("PERSONAL_DATA_ENCRYPTION_KEY is supplied by the process environment. Ensure it is stored in an approved secret manager. No .env file was changed.\n");
      return;
    }
    throw new Error("apps/api/.env was not found and no valid process key is configured. Configure the key through the approved environment or create the API .env file first.");
  }

  let envIsTracked = false;
  try {
    execFileSync("git", ["ls-files", "--error-unmatch", "--", ".env"], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
    envIsTracked = true;
  } catch {
    envIsTracked = false;
  }
  if (envIsTracked) {
    throw new Error("apps/api/.env is tracked by Git. Remove it from version control safely before storing an encryption key.");
  }

  try {
    execFileSync("git", ["check-ignore", "--quiet", "--", ".env"], {
      cwd: process.cwd(),
      stdio: "ignore",
    });
  } catch {
    throw new Error("apps/api/.env is not ignored by Git. Add it to .gitignore before generating the encryption key.");
  }

  const existingLine = content.split(/\r?\n/).find((line) => /^\s*PERSONAL_DATA_ENCRYPTION_KEY\s*=/.test(line));
  if (existingLine) {
    const value = existingLine.slice(existingLine.indexOf("=") + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!isValidKey(value)) {
      throw new Error("PERSONAL_DATA_ENCRYPTION_KEY already exists but is invalid. Refusing to replace an existing key.");
    }
    process.stdout.write("PERSONAL_DATA_ENCRYPTION_KEY is already configured in apps/api/.env. No file was changed.\n");
    return;
  }

  if (process.env.PERSONAL_DATA_ENCRYPTION_KEY) {
    if (!isValidKey(process.env.PERSONAL_DATA_ENCRYPTION_KEY)) {
      throw new Error("PERSONAL_DATA_ENCRYPTION_KEY from the process environment is invalid.");
    }
    process.stdout.write("PERSONAL_DATA_ENCRYPTION_KEY is supplied by the process environment. Ensure it is stored in your approved secret manager.\n");
    return;
  }

  if (process.env.NGUOITRUNGGIAN_CONFIRM_NEW_PERSONAL_DATA_KEY !== "true") {
    throw new Error("Set NGUOITRUNGGIAN_CONFIRM_NEW_PERSONAL_DATA_KEY=true only when creating the first personal-data encryption key for this development environment.");
  }

  const key = randomBytes(32).toString("base64");
  const separator = content.length === 0 || content.endsWith("\n") ? "" : "\n";
  const next = `${content}${separator}\n# nguoitrunggian application-layer encryption key. Back up securely; never commit this file.\nPERSONAL_DATA_ENCRYPTION_KEY=${key}\n`;
  await writeFile(envPath, next, { encoding: "utf8" });
  process.stdout.write("Generated and stored PERSONAL_DATA_ENCRYPTION_KEY in apps/api/.env. The key was not printed. Back up this secret securely before encrypting existing data.\n");
}

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : "Key configuration failed."}\n`);
  process.exitCode = 1;
});
