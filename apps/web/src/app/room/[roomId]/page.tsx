import { RoomWorkspace } from "@/features/room/RoomWorkspace";
export const metadata = { title: "Phòng giao dịch" };
export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <RoomWorkspace roomId={roomId} />;
}
