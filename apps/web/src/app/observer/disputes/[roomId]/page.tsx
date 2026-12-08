import { ObserverView } from "@/features/observer/ObserverView";
export const metadata = { title: "Quan sát tranh chấp" };
export default async function Page({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  return <ObserverView roomId={roomId} />;
}
