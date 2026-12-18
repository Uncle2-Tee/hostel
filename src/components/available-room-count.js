"use client";

import { useEffect, useState } from "react";
import {
  fetchRoomAvailability,
  getCachedRoomAvailability,
  shouldRefreshRoomAvailability,
} from "@/lib/room-availability";

function countAvailableRooms(rooms) {
  return rooms.filter((room) => room.availableSpaces > 0).length;
}

export default function AvailableRoomCount({ initialCount = null }) {
  const [count, setCount] = useState(initialCount);

  useEffect(() => {
    let active = true;
    let isRefreshing = false;

    async function refreshCount() {
      if (!active || isRefreshing) return;
      isRefreshing = true;
      try {
        const availability = await fetchRoomAvailability();
        if (active) setCount(countAvailableRooms(availability.rooms));
      } catch (error) {
        if (active) console.error("Could not refresh homepage room availability:", error);
      } finally {
        isRefreshing = false;
      }
    }

    const cachedAvailability = getCachedRoomAvailability();
    if (cachedAvailability) {
      Promise.resolve().then(() => {
        if (active) setCount(countAvailableRooms(cachedAvailability.rooms));
      });
    }
    if (shouldRefreshRoomAvailability(cachedAvailability)) refreshCount();

    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === "visible") refreshCount();
    }, 30000);
    function refreshWhenVisible() {
      if (document.visibilityState === "visible") refreshCount();
    }
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  return (
    <strong aria-live="polite">
      {count === null ? "Checking availability…" : `${count} ${count === 1 ? "room" : "rooms"} available`}
    </strong>
  );
}
