import { BadRequestException, NotFoundException } from "@nestjs/common";

const ROOM_ID_PATTERN = /^room_([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i;

export function toPublicRoomId(databaseId: string): string {
  return `room_${databaseId}`;
}

export function parsePublicRoomId(value: string): string {
  const match = ROOM_ID_PATTERN.exec(value);
  if (!match) throw new NotFoundException("Không tìm thấy phòng hoặc bạn không có quyền truy cập.");
  return match[1];
}

export function assertRoomIdInput(value: string): string {
  try {
    return parsePublicRoomId(value);
  } catch {
    throw new BadRequestException("Room ID không hợp lệ.");
  }
}