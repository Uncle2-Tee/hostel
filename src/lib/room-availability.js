import { rooms as configuredBedSpaces } from "@/data/hostels";

const roomAvailabilityCacheKey = "hostelsync-room-availability";
const roomAvailabilityCacheMaxAge = 15 * 60 * 1000;
const roomAvailabilityFreshFor = 10 * 1000;
const roomAvailabilityTimeoutMs = 10000;
let roomAvailabilityRequest;

function roomNumbersMatch(left, right) {
  const leftNumber = String(left).trim();
  const rightNumber = String(right).trim();
  if (leftNumber === rightNumber) return true;
  return /^\d+$/.test(leftNumber) &&
    /^\d+$/.test(rightNumber) &&
    Number(leftNumber) === Number(rightNumber);
}

export function getConfiguredBedSpaceListing(requestedId) {
  const bedSpace = configuredBedSpaces.find((item) => item.id === requestedId);
  if (!bedSpace) return null;

  return {
    room: {
      blockName: bedSpace.blockName,
      floorNumber: bedSpace.floorNumber,
      roomNumber: bedSpace.roomNumber,
      hostelName: "Tripple Blessed Hostel",
      hostelLocation: "Accra",
      image: bedSpace.image,
      images: [bedSpace.image],
    },
    bedSpace: {
      id: bedSpace.id,
      code: bedSpace.bed,
      price: bedSpace.price,
      status: "available",
    },
  };
}

export function findRoomBedSpace(availableRooms, requestedId) {
  const exactRoom = availableRooms.find((room) =>
    room.bedSpaces?.some((bedSpace) => bedSpace.id === requestedId)
  );
  if (exactRoom) {
    return {
      room: exactRoom,
      bedSpace: exactRoom.bedSpaces.find((item) => item.id === requestedId),
    };
  }

  const configuredBedSpace = configuredBedSpaces.find((item) => item.id === requestedId);
  if (!configuredBedSpace) return null;

  const room = availableRooms.find((item) =>
    item.blockName === configuredBedSpace.blockName &&
    item.floorNumber === configuredBedSpace.floorNumber &&
    roomNumbersMatch(item.roomNumber, configuredBedSpace.roomNumber)
  );
  const bedSpace = room?.bedSpaces?.find(
    (item) => item.code.toLowerCase() === configuredBedSpace.bed.toLowerCase()
  );
  return room && bedSpace ? { room, bedSpace } : null;
}

export function rememberRoomAvailability(rooms) {
  try {
    window.sessionStorage.setItem(
      roomAvailabilityCacheKey,
      JSON.stringify({
        savedAt: Date.now(),
        rooms: rooms.map((room) => ({
          ...room,
          myReservedBedSpaceId: null,
          myPendingPaymentBedSpaceId: null,
          myPaidBedSpaceId: null,
        })),
      })
    );
  } catch (error) {
    console.warn("Could not cache room availability:", error);
  }
}

export function getCachedRoomAvailability() {
  try {
    const cached = JSON.parse(window.sessionStorage.getItem(roomAvailabilityCacheKey));
    const ageMs = typeof cached?.savedAt === "number" ? Date.now() - cached.savedAt : -1;
    if (
      !cached ||
      !Array.isArray(cached.rooms) ||
      ageMs < 0 ||
      ageMs > roomAvailabilityCacheMaxAge
    ) {
      return null;
    }
    return { rooms: cached.rooms, isStale: true, ageMs };
  } catch (error) {
    console.warn("Could not read cached room availability:", error);
    return null;
  }
}

function waitBeforeRetry(attempt, baseDelayMs = 150) {
  return new Promise((resolve) => window.setTimeout(resolve, baseDelayMs * (attempt + 1)));
}

async function requestRoomAvailability() {
  let lastError;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      roomAvailabilityTimeoutMs
    );
    try {
      const response = await fetch("/api/rooms", {
        cache: "no-store",
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) {
        const error = new Error(result.error || "Could not load live room availability.");
        if (attempt < 1 && response.status >= 500) {
          lastError = error;
          await waitBeforeRetry(attempt, 500);
          continue;
        }
        throw error;
      }
      if (!Array.isArray(result.rooms)) {
        throw new Error("The room availability response was invalid.");
      }

      rememberRoomAvailability(result.rooms);
      return { rooms: result.rooms, isStale: false };
    } catch (error) {
      lastError = error;
      if (
        attempt < 1 &&
        (error instanceof TypeError || error?.name === "AbortError")
      ) {
        await waitBeforeRetry(attempt);
        continue;
      }
      break;
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  const cachedAvailability = getCachedRoomAvailability();
  if (cachedAvailability) return cachedAvailability;
  throw lastError ?? new Error("Could not load live room availability.");
}

let roomAvailabilityCountRequest;

async function requestRoomAvailabilityCount() {
  let lastError;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch("/api/rooms/availability", { cache: "default" });
      const result = await response.json();
      if (!response.ok) {
        if (attempt < 1 && response.status >= 500) {
          await waitBeforeRetry(attempt, 1000);
          continue;
        }
        throw new Error(result.error || "Could not load live room availability.");
      }
      if (!Number.isInteger(result.availableRoomCount) || result.availableRoomCount < 0) {
        throw new Error("The room availability response was invalid.");
      }
      return { availableRoomCount: result.availableRoomCount, isStale: false };
    } catch (error) {
      lastError = error;
      if (attempt < 1 && error instanceof TypeError) {
        await waitBeforeRetry(attempt, 1000);
      } else {
        break;
      }
    }
  }

  const cachedAvailability = getCachedRoomAvailability();
  if (cachedAvailability) {
    return {
      availableRoomCount: cachedAvailability.rooms.filter((room) => room.availableSpaces > 0).length,
      isStale: true,
      ageMs: cachedAvailability.ageMs,
    };
  }
  throw lastError ?? new Error("Could not load live room availability.");
}

export function fetchRoomAvailabilityCount() {
  if (!roomAvailabilityCountRequest) {
    roomAvailabilityCountRequest = requestRoomAvailabilityCount().finally(() => {
      roomAvailabilityCountRequest = undefined;
    });
  }
  return roomAvailabilityCountRequest;
}

export function fetchRoomAvailability() {
  if (!roomAvailabilityRequest) {
    roomAvailabilityRequest = requestRoomAvailability().finally(() => {
      roomAvailabilityRequest = undefined;
    });
  }
  return roomAvailabilityRequest;
}

export function shouldRefreshRoomAvailability(availability) {
  return !availability || availability.ageMs > roomAvailabilityFreshFor;
}
