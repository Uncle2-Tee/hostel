"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import SiteFooter from "@/components/site-footer";
import SiteHeader from "@/components/site-header";
import { hostels, rooms } from "@/data/hostels";
import { compareRoomNumbers } from "@/lib/room-order";
import { fetchRoomAvailability, rememberRoomAvailability } from "@/lib/room-availability";

const fallbackRoomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";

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
  }).sort((left, right) => compareRoomNumbers(left.roomNumber, right.roomNumber));
}

export default function RoomsPage() {
  const [liveRooms, setLiveRooms] = useState(null);
  const [availabilityIsStale, setAvailabilityIsStale] = useState(false);

  useEffect(() => {
    let active = true;
    let refreshTimer;
    let isRefreshing = false;

    async function refreshRooms() {
      if (!active || isRefreshing) return;
      isRefreshing = true;
      try {
        const availability = await fetchRoomAvailability();
        if (active) {
          setLiveRooms(availability.rooms);
          setAvailabilityIsStale(availability.isStale);
          if (!availability.isStale) rememberRoomAvailability(availability.rooms);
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
      <SiteHeader />
      <section className="rooms-content">
        {availabilityIsStale && (
          <p className="room-count" role="status">
            Showing recently saved availability. The server will recheck before confirming a reservation.
          </p>
        )}
        <div className="rooms-list">
            {roomList.map((room, index) => {
              const hostel = hostels.find((item) => item.id === room.hostelId);
              const hostelName = room.hostelName ?? hostel?.name ?? "Golden Heights";
              const image =
                typeof room.image === "string" && room.image.trim() ? room.image : fallbackRoomImage;
              const hasMyReservation = Boolean(room.myReservedBedSpaceId);
              const hasMyPaymentHold = Boolean(room.myPendingPaymentBedSpaceId);
              const hasMyPaidBooking = Boolean(room.myPaidBedSpaceId);
              const reservedBedSpaceId =
                room.myReservedBedSpaceId ??
                room.myPendingPaymentBedSpaceId ??
                (room.status === "reserved"
                  ? room.bedSpaces?.find((bedSpace) => bedSpace.status === "reserved")?.id
                  : null);
              const paymentBedSpaceId =
                room.myReservedBedSpaceId ??
                room.myPendingPaymentBedSpaceId ??
                (room.status === "available" ? room.bedSpaceId : null);
              const statusLabel =
                hasMyPaidBooking
                  ? "Paid for you"
                  : hasMyPaymentHold
                    ? "Payment in progress"
                    : hasMyReservation
                      ? "Reserved for you"
                      : room.status === "available"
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
                    <Image src={image} alt={`Room ${room.roomNumber} at ${hostelName}`} fill sizes="(max-width: 620px) 100vw, (max-width: 900px) 50vw, 25vw" loading={index < 2 ? "eager" : "lazy"} />
                    <span className={`room-status ${hasMyPaidBooking ? "paid" : hasMyReservation || hasMyPaymentHold ? "reserved" : room.status}`}>{statusLabel}</span>
                  </div>
                  <div className="room-result-body">
                    <div className="room-title-row">
                      <h2>Room {room.roomNumber}</h2>
                      <strong className="room-card-price">GHS {room.price.toLocaleString()}</strong>
                    </div>
                    <p className="room-availability">
                      {availableSpaces} of {capacity} {capacity === 1 ? "spot" : "spots"} available
                    </p>
                    {room.description && <p className="room-description">{room.description}</p>}
                    <div className={`room-actions${room.status === "paid" || hasMyPaidBooking ? " room-actions-single" : ""}`}>
                      {room.status === "paid" || hasMyPaidBooking ? (
                        <button type="button" className="reserve-button room-unavailable" disabled>
                          Paid
                        </button>
                      ) : reservedBedSpaceId || room.status === "reserved" ? (
                        <button type="button" className="reserve-button room-unavailable" disabled>
                          Reserved
                        </button>
                      ) : availableSpaces > 0 && room.bedSpaceId ? (
                        <Link href={`/book/${room.bedSpaceId}`} className="reserve-button">Reserve</Link>
                      ) : (
                        <button type="button" className="reserve-button room-unavailable" disabled>
                          {statusLabel}
                        </button>
                      )}
                      {room.status !== "paid" && !hasMyPaidBooking &&
                        (reservedBedSpaceId || room.status === "reserved" || room.status === "available") && (
                          paymentBedSpaceId ? (
                            <Link href={`/payment/${paymentBedSpaceId}`} className="pay-button">Pay</Link>
                          ) : (
                            <button type="button" className="pay-button" disabled>Pay</button>
                          )
                        )}
                    </div>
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
