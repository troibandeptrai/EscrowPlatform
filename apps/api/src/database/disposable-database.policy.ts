import { isIP } from "node:net";

export interface DisposableDatabaseTargetInput {
  nodeEnvironment?: string;
  confirmation?: string;
  connectionString?: string;
  expectedDatabaseName?: string;
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/** Reject libpq URI parameters that can redirect the effective PostgreSQL target. */
export function assertNoPostgresHostOverrides(connectionString: string): URL {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("The PostgreSQL connection URL is invalid.");
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("A PostgreSQL connection URL is required.");
  }
  const forbidden = new Set(["host", "hostaddr", "service", "servicefile"]);
  for (const key of url.searchParams.keys()) {
    if (forbidden.has(key.toLowerCase())) {
      throw new Error("PostgreSQL connection-target override parameters are not allowed.");
    }
  }
  return url;
}

/** Check the effective host parsed by node-postgres for the checked-out connection. */
export function isLoopbackPostgresHost(host: unknown): boolean {
  if (typeof host !== "string") return false;
  const normalized = host.toLowerCase().replace(/^\[|\]$/g, "");
  return LOOPBACK_HOSTS.has(normalized);
}

/** Validate the actual PostgreSQL server address returned by the active backend connection. */
export function isLoopbackPostgresAddress(address: unknown): boolean {
  if (typeof address !== "string") return false;
  const normalized = address.trim();
  if (normalized === "::1") return true;
  if (isIP(normalized) !== 4) return false;
  return Number(normalized.split(".", 1)[0]) === 127;
}

/**
 * Pin the PostgreSQL backend identity observed on the same checked-out connection.
 * This supports a local TCP forwarder while refusing an unpinned/private remote target.
 */
export function assertExpectedPostgresBackend(input: {
  serverAddress: unknown;
  serverPort: unknown;
  expectedAddress?: string;
  expectedPort?: string;
}): void {
  const expectedAddress = input.expectedAddress?.trim() ?? "";
  const expectedPortText = input.expectedPort?.trim() ?? "";
  const expectedPort = Number(expectedPortText);
  const actualAddress = typeof input.serverAddress === "string"
    ? input.serverAddress.trim()
    : "";
  const actualPort = Number(input.serverPort);

  if (
    isIP(expectedAddress) === 0
    || !/^\d{1,5}$/.test(expectedPortText)
    || !Number.isInteger(expectedPort)
    || expectedPort < 1
    || expectedPort > 65535
  ) {
    throw new Error("An exact expected PostgreSQL backend IP address and port are required.");
  }

  if (actualAddress !== expectedAddress || actualPort !== expectedPort) {
    throw new Error("The active PostgreSQL backend does not match the pinned test server identity.");
  }
}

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
  assertNoPostgresHostOverrides(input.connectionString);
  if (!isLoopbackPostgresHost(url.hostname)) {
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