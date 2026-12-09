"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import SiteFooter from "@/components/site-footer";
import { hostels, rooms } from "@/data/hostels";

function getRoomStatus(bedSpaces, availableSpaces) {
  if (availableSpaces.length > 0) return "available";
  if (bedSpaces.every((bedSpace) => bedSpace.status === "paid")) return "paid";
  if (bedSpaces.every((bedSpace) => bedSpace.status === "reserved")) return "reserved";
  if (bedSpaces.some((bedSpace) => bedSpace.status === "maintenance")) return "maintenance";
  return "unavailable";
}

function getFallbackRoomListings(bedSpaces) {
  const groupedRooms = new Map();
  for (const bedSpace of bedSpaces) {
    const roomId = bedSpace.roomId ?? bedSpace.id;
    if (!groupedRooms.has(roomId)) groupedRooms.set(roomId, []);
    groupedRooms.get(roomId).push(bedSpace);
  }

  return Array.from(groupedRooms, ([roomId, roomBedSpaces]) => {
    const availableBedSpaces = roomBedSpaces.filter((bedSpace) => bedSpace.status === "available");
    const representativeBedSpace = availableBedSpaces[0] ?? roomBedSpaces[0];

    return {
      id: roomId,
      bedSpaceId: availableBedSpaces[0]?.id ?? null,
      hostelId: representativeBedSpace.hostelId,
      roomNumber: representativeBedSpace.roomNumber,
      capacity: representativeBedSpace.capacity ?? roomBedSpaces.length,
      availableSpaces: availableBedSpaces.length,
      status: getRoomStatus(roomBedSpaces, availableBedSpaces),
      price: representativeBedSpace.price,
      image: representativeBedSpace.image,
    };
  });
}

export default function RoomsPage() {
  const [liveRooms, setLiveRooms] = useState(null);

  useEffect(() => {
    let active = true;
    let refreshTimer;
    let isRefreshing = false;

    async function refreshRooms() {
      if (!active || isRefreshing) return;
      isRefreshing = true;
      try {
        const response = await fetch("/api/rooms", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok) return;
        if (!Array.isArray(result.rooms)) {
          throw new Error("The room availability response was invalid.");
        }
        if (active) {
          setLiveRooms(result.rooms);
          if (!refreshTimer) {
            refreshTimer = window.setInterval(() => {
              if (document.visibilityState === "visible") refreshRooms();
            }, 30000);
          }
        }
      } catch (error) {
        if (active) console.error("Could not refresh room availability:", error);
      } finally {
        isRefreshing = false;
      }
    }

    function refreshWhenVisible() {
      if (document.visibilityState === "visible") refreshRooms();
    }

    document.addEventListener("visibilitychange", refreshWhenVisible);
    refreshRooms();

    return () => {
      active = false;
      window.clearInterval(refreshTimer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  const roomList = liveRooms ?? getFallbackRoomListings(rooms);

  return (
    <>
    <main className="rooms-page">
      <section className="rooms-content">
        <Link href="/" className="rooms-home-link">← Home</Link>
        <div className="rooms-list">
            {roomList.map((room, index) => {
              const hostel = hostels.find((item) => item.id === room.hostelId);
              const hostelName = room.hostelName ?? hostel?.name ?? "Golden Heights";
              const statusLabel =
                room.status === "available"
                  ? "Available"
                  : room.status === "reserved"
                    ? "Reserved"
                    : room.status === "paid"
                      ? "Paid"
                      : room.status === "maintenance"
                        ? "Maintenance"
                        : "Unavailable";
              const capacity = room.capacity ?? 1;
              const availableSpaces = room.availableSpaces ?? (room.status === "available" ? 1 : 0);

              return (
                <article className="room-result" key={room.id}>
                  <div className="room-result-image">
                    <Image src={room.image} alt={`Room ${room.roomNumber} at ${hostelName}`} fill sizes="(max-width: 620px) 100vw, (max-width: 900px) 50vw, 25vw" loading={index < 2 ? "eager" : "lazy"} />
                    <span className={`room-status ${room.status}`}>{statusLabel}</span>
                  </div>
                  <div className="room-result-body">
                    <div className="room-title-row">
                      <h2>Room {room.roomNumber}</h2>
                      <strong className="room-card-price">GHS {room.price.toLocaleString()}</strong>
                    </div>
                    <p className="room-availability">
                      {availableSpaces} of {capacity} {capacity === 1 ? "spot" : "spots"} available
                    </p>
                    <details className="room-card-dropdown">
                      <summary>View details</summary>
                      <div className="room-card-dropdown-content">
                        {availableSpaces > 0 && room.bedSpaceId ? (
                          <div className="room-actions">
                            <Link href={`/book/${room.bedSpaceId}`} className="reserve-button">Reserve</Link>
                            <Link href={`/payment/${room.bedSpaceId}`} className="pay-button">Pay</Link>
                          </div>
                        ) : (
                          <button type="button" className="reserve-button room-unavailable" disabled>
                            {statusLabel}
                          </button>
                        )}
                      </div>
                    </details>
                  </div>
                </article>
              );
            })}
        </div>
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
