import { ObserverDesk } from "@/features/disputes/ObserverDesk";
import { APP_MODE } from "@/lib/app-runtime";
import { ObserverView } from "@/features/observer/ObserverView";
export const metadata = { title: "Quan sát phòng giao dịch" };
export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  if(APP_MODE==="api")return <ObserverDesk key={roomId} roomId={roomId} />;
  return <ObserverView roomId={roomId} />;
}
