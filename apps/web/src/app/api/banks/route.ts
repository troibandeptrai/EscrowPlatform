import { connection } from "next/server";

const VIETQR_BANKS_URL = "https://api.vietqr.io/v3/banks";
const BANK_CATALOGUE_REVALIDATE_SECONDS = 86_400;

interface BankCatalogueItem {
  code: string;
  shortName: string;
  name: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBankList(payload: unknown): BankCatalogueItem[] {
  if (!isRecord(payload) || payload.code !== "00" || !Array.isArray(payload.data)) {
    throw new Error("Invalid bank catalogue response.");
  }

  const seen = new Set<string>();
  const banks: BankCatalogueItem[] = [];

  for (const item of payload.data) {
    if (!isRecord(item)) continue;

    const code = typeof item.code === "string" ? item.code.trim() : "";
    const shortName = typeof item.shortName === "string" ? item.shortName.trim() : "";
    const name = typeof item.name === "string" ? item.name.trim() : "";

    if (
      !/^[A-Za-z0-9._-]{2,32}$/.test(code)
      || !shortName
      || shortName.length > 80
      || !name
      || name.length > 160
      || seen.has(code)
    ) {
      continue;
    }

    seen.add(code);
    banks.push({ code, shortName, name });
  }

  if (banks.length === 0) {
    throw new Error("Bank catalogue contains no valid entries.");
  }

  return banks.sort((left, right) => left.shortName.localeCompare(right.shortName, "vi"));
}

// Wait for an actual request before loading the catalogue.

export async function GET() {
  await connection();
  try {
    const upstream = await fetch(VIETQR_BANKS_URL, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
      next: { revalidate: BANK_CATALOGUE_REVALIDATE_SECONDS },
    });

    if (!upstream.ok) {
      return Response.json(
        { message: "Bank catalogue provider is temporarily unavailable." },
        { status: 502 },
      );
    }

    const payload: unknown = await upstream.json();
    const banks = normalizeBankList(payload);

    return Response.json(
      { banks },
      {
        headers: {
          "Cache-Control": "public, max-age=0, s-maxage=86400, stale-while-revalidate=3600",
        },
      },
    );
  } catch {
    return Response.json(
      { message: "Unable to load the bank catalogue." },
      { status: 503 },
    );
  }
}
