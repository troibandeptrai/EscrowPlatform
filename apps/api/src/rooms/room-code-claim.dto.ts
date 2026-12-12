import { z } from "zod";
import { bankDestinationSchema } from "./bank-destination.dto";

export const claimRoomCodeSchema = z.object({
  roomCode: z.string().regex(
    /^LP-[A-Za-z0-9]{5}$/,
    "Room Code không đúng định dạng.",
  ),
  displayName: z.string().trim().min(1).max(100),
  phoneNumber: z.string().trim().min(1).max(32).refine((value) => {
    const digits = value.replace(/\D/g, "");
    return digits.length >= 8 && digits.length <= 15;
  }, "Số điện thoại cần có từ 8 đến 15 chữ số."),
  phoneShareConsent: z.boolean(),
  termsAccepted: z.literal(true),
  bankDestination: bankDestinationSchema,
}).strict();

export type ClaimRoomCodeDto = z.infer<typeof claimRoomCodeSchema>;
