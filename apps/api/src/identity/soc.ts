import { createHmac, randomBytes } from "node:crypto";
import { isIP } from "node:net";

// Pseudonyms are scoped to one process and one UTC day.
const key = randomBytes(32);
export function source(ip = "", agent = "", now = Date.now()) {
  const tag = isIP(ip) ? createHmac("sha256", key)
    .update(Math.floor(now / 86400000) + "|" + ip).digest("hex").slice(0,16) : null;
  const device = !agent ? "UNKNOWN" : /Mobile|Android|iPhone|iPad/i.test(agent)
    ? "MOBILE" : /Windows|Macintosh|X11|Linux/i.test(agent) ? "DESKTOP" : "UNKNOWN";
  return {tag,device};
}

export class Traffic {
  private buckets = new Map<number,{total:number; denied:number; errors:number}>();
  private prune(minute:number) {
    for (const n of this.buckets.keys()) {
      if (n <= minute - 15 || n > minute) this.buckets.delete(n);
    }
  }
  record(status:number, now = Date.now()) {
    const minute = Math.floor(now / 60000);
    this.prune(minute);
    const b = this.buckets.get(minute) ?? {total:0,denied:0,errors:0};
    b.total++;
    if (status === 401 || status === 403 || status === 429) b.denied++;
    if (status >= 500) b.errors++;
    this.buckets.set(minute,b);
  }
  snapshot(now = Date.now()) {
    this.prune(Math.floor(now / 60000));
    const sum = {total:0,denied:0,errors:0};
    for (const b of this.buckets.values()) {
      sum.total += b.total;
      sum.denied += b.denied;
      sum.errors += b.errors;
    }
    return sum;
  }
}
export const traffic = new Traffic();
