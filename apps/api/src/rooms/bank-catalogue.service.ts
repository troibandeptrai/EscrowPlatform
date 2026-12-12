import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { BankDestinationDto } from "./bank-destination.dto";

const VIETQR_BANKS_URL = "https://api.vietqr.io/v3/banks";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;

interface BankCatalogueEntry {
  code: string;
  shortName: string;
  name: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeBankName(value: string): string {
  return value.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

@Injectable()
export class BankCatalogueService {
  private cachedBanks: Map<string, BankCatalogueEntry> | null = null;
  private cacheExpiresAt = 0;
  private refreshInFlight: Promise<Map<string, BankCatalogueEntry>> | null = null;

  async validateDestination(input: BankDestinationDto): Promise<BankDestinationDto> {
    const banks = await this.getBanks();
    const bankCode = input.bankCode.trim();
    const bank = banks.get(bankCode);

    if (!bank) {
      throw new BadRequestException({
        code: "BANK_NOT_SUPPORTED",
        message: "Ngân hàng đã chọn không có trong danh mục được hỗ trợ. Vui lòng chọn lại.",
      });
    }

    if (normalizeBankName(input.bankName) !== normalizeBankName(bank.shortName)) {
      throw new BadRequestException({
        code: "BANK_NAME_MISMATCH",
        message: "Tên ngân hàng không khớp với danh mục. Vui lòng chọn lại ngân hàng.",
      });
    }

    // Persist only the canonical values returned by the catalogue provider.
    return {
      ...input,
      bankCode: bank.code,
      bankName: bank.shortName,
    };
  }

  private async getBanks(): Promise<Map<string, BankCatalogueEntry>> {
    if (this.cachedBanks && Date.now() < this.cacheExpiresAt) {
      return this.cachedBanks;
    }

    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const refresh = this.fetchBanks();
    this.refreshInFlight = refresh;

    try {
      const banks = await refresh;
      this.cachedBanks = banks;
      this.cacheExpiresAt = Date.now() + CACHE_TTL_MS;
      return banks;
    } finally {
      if (this.refreshInFlight === refresh) {
        this.refreshInFlight = null;
      }
    }
  }

  private async fetchBanks(): Promise<Map<string, BankCatalogueEntry>> {
    try {
      const response = await fetch(VIETQR_BANKS_URL, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        throw new Error("Bank catalogue provider returned a non-success status.");
      }

      const payload: unknown = await response.json();
      if (!isRecord(payload) || payload.code !== "00" || !Array.isArray(payload.data)) {
        throw new Error("Bank catalogue provider returned an invalid payload.");
      }

      const banks = new Map<string, BankCatalogueEntry>();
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
        ) {
          continue;
        }

        if (banks.has(code)) {
          throw new Error("Bank catalogue provider returned duplicate bank codes.");
        }

        banks.set(code, { code, shortName, name });
      }

      if (banks.size === 0) {
        throw new Error("Bank catalogue provider returned no usable banks.");
      }

      return banks;
    } catch {
      // Fail closed: never accept unverified client-supplied bank names/codes
      // when the authoritative catalogue cannot be refreshed.
      throw new ServiceUnavailableException({
        code: "BANK_CATALOGUE_UNAVAILABLE",
        message: "Hiện không thể xác thực danh mục ngân hàng. Vui lòng thử lại sau.",
      });
    }
  }
}
