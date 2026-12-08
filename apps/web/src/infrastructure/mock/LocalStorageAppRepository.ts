import type { AppRepository } from "@/application/ports/AppRepository";
import type { DemoState } from "@/domain/models";

const STORAGE_KEY = "escrow-platform.demo.v1";

export class LocalStorageAppRepository implements AppRepository {
  async load(): Promise<DemoState | null> {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed.schemaVersion !== 1 || !parsed.principal?.id || !Array.isArray(parsed.rooms)) return null;
      return parsed;
    } catch {
      return null;
    }
  }

  async save(state: DemoState): Promise<void> {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      throw new Error("Không thể lưu dữ liệu prototype trong localStorage.", { cause: error });
    }
  }

  async clear(): Promise<void> {
    if (typeof window === "undefined") return;
    window.localStorage.removeItem(STORAGE_KEY);
  }
}

export const appRepository = new LocalStorageAppRepository();
