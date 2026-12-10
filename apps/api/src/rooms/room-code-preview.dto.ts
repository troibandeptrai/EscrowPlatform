import { z } from "zod";

export const roomCodePreviewSchema = z.object({
  roomCode: z.string().regex(
    /^LP-[A-Za-z0-9]{5}$/,
    "Room Code không đúng định dạng.",
  ),
});

export type RoomCodePreviewDto = z.infer<typeof roomCodePreviewSchema>;