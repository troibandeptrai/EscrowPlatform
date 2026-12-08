import type { DemoState } from "@/domain/models";

export interface AppRepository {
  load(): Promise<DemoState | null>;
  save(state: DemoState): Promise<void>;
  clear(): Promise<void>;
}
