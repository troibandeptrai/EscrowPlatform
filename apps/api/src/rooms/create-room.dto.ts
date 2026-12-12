import { z } from "zod";
import { bankDestinationSchema } from "./bank-destination.dto";

export const createRoomSchema = z.object({
  role: z.enum(["BUYER", "SELLER"]),
  amount: z.number().int().positive().safe(),
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(5_000),
  deliveryConditions: z.string().trim().min(1).max(5_000),
  deliveryPeriodHours: z.number().int().min(1).max(24 * 90),
  inspectionPeriodHours: z.number().int().min(1).max(24 * 30),
  additionalTerms: z.string().trim().max(5_000),
  displayName: z.string().trim().min(1).max(100),
  phoneNumber: z.string().trim().min(1).max(32).refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }, "Số điện thoại cần có từ 8 đến 15 chữ số."),
  phoneShareConsent: z.boolean(),
  bankDestination: bankDestinationSchema,
}).strict();

export type CreateRoomDto = z.infer<typeof createRoomSchema>;
