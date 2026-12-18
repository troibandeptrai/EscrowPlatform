import { createHash } from "node:crypto";
import { z } from "zod";

const proposalId = z.string().uuid().transform(value => value.toLowerCase());
export const commands = {
  proposal: z.object({ type: z.enum(["COMPLETION", "REFUND"]) }).strict(),
  respond: z.object({ proposalId, decision: z.enum(["ACCEPT", "DECLINE"]) }).strict(),
  cancel: z.object({ proposalId }).strict(),
};
export type Command = {
  [A in keyof typeof commands]: { action: A } & z.infer<(typeof commands)[A]>
}[keyof typeof commands];

export function hashIdempotencyKey(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function requestHash(command: Command) {
  return hashIdempotencyKey(JSON.stringify(command.action === "proposal"
    ? ["proposal", command.type]
    : [command.action, command.proposalId, command.action === "respond" ? command.decision : null]));
}

export function responseStatus(kind: "REFUND" | "COMPLETION", command: Exclude<Command, { action: "proposal" }>) {
  if (command.action === "cancel") return "CANCELLED";
  if (command.decision === "DECLINE") return "DECLINED";
  return kind === "REFUND" ? "REFUND_READY" : "COMPLETION_READY";
}
