"use client";

import { useEffect, useState } from "react";
import {
  fetchRoomAvailabilityCount,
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
    let retryDelayMs = 30000;
    let retryAfter = 0;

    function backOffRefresh() {
      retryAfter = Date.now() + retryDelayMs;
      retryDelayMs = Math.min(retryDelayMs * 2, 5 * 60 * 1000);
    }

    async function refreshCount() {
      if (!active || isRefreshing || Date.now() < retryAfter) return;
      isRefreshing = true;
      try {
        const availability = await fetchRoomAvailabilityCount();
        if (active) {
          setCount(availability.availableRoomCount);
          if (availability.isStale) {
            backOffRefresh();
          } else {
            retryDelayMs = 30000;
            retryAfter = 0;
          }
        }
      } catch (error) {
        if (active) {
          backOffRefresh();
          console.error("Could not refresh homepage room availability:", error);
        }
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
