import { z } from "zod";

export const bankDestinationSchema = z.object({
  bankCode: z.string().trim().min(2).max(32).regex(/^[A-Za-z0-9._-]+$/),
  bankName: z.string().trim().min(2).max(120),
  accountNumber: z.string().regex(/^\d{6,20}$/),
  accountHolderName: z.string().trim().min(2).max(120).regex(/^[\p{L}\p{M} .'-]+$/u),
}).strict();

export type BankDestinationDto = z.infer<typeof bankDestinationSchema>;
