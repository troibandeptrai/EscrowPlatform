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
  phoneNumber: z.string().trim().min(1).max(32),
  phoneShareConsent: z.boolean(),
  bankDestination: bankDestinationSchema,
});

export type CreateRoomDto = z.infer<typeof createRoomSchema>;