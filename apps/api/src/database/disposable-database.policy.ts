export interface DisposableDatabaseTargetInput {
  nodeEnvironment?: string;
  confirmation?: string;
  connectionString?: string;
  expectedDatabaseName?: string;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Validate configuration before any test-only Ledger write is attempted. */
export function assertDisposableDatabaseTarget(input: DisposableDatabaseTargetInput): string {
  if (input.nodeEnvironment !== "test" || input.confirmation !== "true") {
    throw new Error("Ledger posting requires explicit test-environment confirmation.");
  }

  const expected = input.expectedDatabaseName?.trim() ?? "";
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(expected) || !/(^|_)test(_|$)/i.test(expected)) {
    throw new Error("The exact expected disposable Ledger test database name is required.");
  }
  if (!input.connectionString) {
    throw new Error("A PostgreSQL connection string is required for Ledger posting.");
  }

  let url: URL;
  try {
    url = new URL(input.connectionString);
  } catch {
    throw new Error("The Ledger database URL is invalid.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("Ledger posting requires a PostgreSQL connection.");
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error("Ledger test posting is restricted to a loopback PostgreSQL host.");
  }

  let actualFromUrl: string;
  try {
    actualFromUrl = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  } catch {
    throw new Error("The Ledger database name in the URL is invalid.");
  }
  if (actualFromUrl !== expected) {
    throw new Error("The PostgreSQL URL database does not match the expected disposable Ledger test database.");
  }
  return expected;
}