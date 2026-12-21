"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ApiRoomDetail,
  ApiRoomSummary,
} from "@/domain/api-room";
import { ApiError } from "@/infrastructure/http/api-client";
import { roomsApi } from "@/infrastructure/http/room-api";

interface RoomListState {
  rooms: ApiRoomSummary[];
  loading: boolean;
  error: string | null;
}

interface RoomDetailState {
  roomId: string;
  room: ApiRoomDetail | null;
  loading: boolean;
  error: string | null;
}

function getErrorMessage(
  cause: unknown,
  fallback: string,
): string {
  return cause instanceof Error ? cause.message : fallback;
}

export function useApiRooms() {
  const [state, setState] = useState<RoomListState>({
    rooms: [],
    loading: true,
    error: null,
  });

  const requestSequence = useRef(0);

  // Initial request: the effect does not synchronously update React state.
  // State changes only after the HTTP Promise resolves or rejects.
  useEffect(() => {
    let active = true;
    const requestId = ++requestSequence.current;

    void roomsApi.listMine().then(
      (rooms) => {
        if (!active || requestSequence.current !== requestId) return;

        setState({
          rooms,
          loading: false,
          error: null,
        });
      },
      (cause: unknown) => {
        if (!active || requestSequence.current !== requestId) return;

        setState({
          rooms: [],
          loading: false,
          error: getErrorMessage(
            cause,
            "Không thể tải danh sách phòng.",
          ),
        });
      },
    );

    return () => {
      active = false;

      if (requestSequence.current === requestId) {
        requestSequence.current += 1;
      }
    };
  }, []);

  // Manual reload is triggered by a user action, not by an effect.
  const reload = useCallback(async () => {
    const requestId = ++requestSequence.current;

    setState((current) => ({
      ...current,
      loading: true,
      error: null,
    }));

    try {
      const rooms = await roomsApi.listMine();

      if (requestSequence.current !== requestId) return;

      setState({
        rooms,
        loading: false,
        error: null,
      });
    } catch (cause) {
      if (requestSequence.current !== requestId) return;

      setState((current) => ({
        ...current,
        loading: false,
        error: getErrorMessage(
          cause,
          "Không thể tải danh sách phòng.",
        ),
      }));
    }
  }, []);

  return {
    rooms: state.rooms,
    loading: state.loading,
    error: state.error,
    reload,
  };
}

export function useApiRoom(roomId: string) {
  const [state, setState] = useState<RoomDetailState>({
    roomId: "",
    room: null,
    loading: true,
    error: null,
  });

  const requestSequence = useRef(0);

  // A changed roomId starts a new asynchronous request.
  // The derived loading state handles the transition without a
  // synchronous setState call inside the effect.
  useEffect(() => {
    let active = true;
    let inFlight = false;

    const loadRoom = async () => {
      if (!active || inFlight || document.visibilityState !== "visible") return;

      inFlight = true;
      const requestId = ++requestSequence.current;

      try {
        const room = await roomsApi.getRoom(roomId);

        if (!active || requestSequence.current !== requestId) return;

        setState({
          roomId,
          room,
          loading: false,
          error: null,
        });
      } catch (cause) {
        if (!active || requestSequence.current !== requestId) return;

        const denied = cause instanceof ApiError && [401, 403, 404].includes(cause.status);
        setState((current) => !denied && current.roomId === roomId && current.room
          ? { ...current, loading: false, error: null }
          : {
              roomId,
              room: null,
              loading: false,
              error: getErrorMessage(
                cause,
                "Không thể tải chi tiết phòng.",
              ),
            });
      } finally {
        inFlight = false;
      }
    };

    void loadRoom();

    const pollTimer = window.setInterval(() => {
      void loadRoom();
    }, 5_000);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") void loadRoom();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("online", handleVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(pollTimer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("online", handleVisibilityChange);
      requestSequence.current += 1;
    };
  }, [roomId]);

  const reload = useCallback(async () => {
    const requestId = ++requestSequence.current;

    setState((current) => ({
      roomId,
      room: current.roomId === roomId ? current.room : null,
      loading: true,
      error: null,
    }));

    try {
      const room = await roomsApi.getRoom(roomId);

      if (requestSequence.current !== requestId) return;

      setState({
        roomId,
        room,
        loading: false,
        error: null,
      });
    } catch (cause) {
      if (requestSequence.current !== requestId) return;

      setState({
        roomId,
        room: null,
        loading: false,
        error: getErrorMessage(
          cause,
          "Không thể tải chi tiết phòng.",
        ),
      });
    }
  }, [roomId]);

  // If the route changes to another Room ID, the previous room's
  // data is not exposed while the new request is still pending.
  const currentState = state.roomId === roomId ? state : null;

  return {
    room: currentState?.room ?? null,
    loading: currentState?.loading ?? true,
    error: currentState?.error ?? null,
    reload,
  };
}