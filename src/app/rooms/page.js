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
      blockName: representativeBedSpace.blockName,
      floorNumber: representativeBedSpace.floorNumber,
      roomNumber: representativeBedSpace.roomNumber,
      capacity: representativeBedSpace.capacity ?? roomBedSpaces.length,
      availableSpaces: availableBedSpaces.length,
      status: getRoomStatus(roomBedSpaces, availableBedSpaces),
      price: representativeBedSpace.price,
      image: representativeBedSpace.image,
    };
  }).sort((left, right) => compareRoomNumbers(left.roomNumber, right.roomNumber));
}

function getRoomGroups(roomList) {
  const blocks = new Map();
  for (const room of roomList) {
    const blockName = room.blockName || "Block A";
    const floorNumber = Number.isInteger(room.floorNumber) ? room.floorNumber : 0;
    if (!blocks.has(blockName)) blocks.set(blockName, new Map());

    const floors = blocks.get(blockName);
    if (!floors.has(floorNumber)) floors.set(floorNumber, []);
    floors.get(floorNumber).push(room);
  }

  return Array.from(blocks, ([name, floors]) => ({
    name,
    floors: Array.from(floors, ([number, floorRooms]) => ({
      number,
      rooms: floorRooms.sort((left, right) =>
        compareRoomNumbers(left.roomNumber, right.roomNumber)
      ),
    })).sort((left, right) => left.number - right.number),
  })).sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true }));
}

function getFloorLabel(number) {
  if (number === 0) return "Ground floor";
  if (number === 1) return "First floor";
  if (number === 2) return "Second floor";
  return `Floor ${number}`;
}

function RoomCard({ room, index }) {
  const hostel = hostels.find((item) => item.id === room.hostelId);
  const hostelName = room.hostelName ?? hostel?.name ?? "Tripple Blessed Hostel";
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
    <article className="room-result">
      <div className="room-result-image">
        <Image src={image} alt={`Room ${room.roomNumber} at ${hostelName}`} fill sizes="(max-width: 620px) 100vw, (max-width: 900px) 50vw, 25vw" loading={index < 2 ? "eager" : "lazy"} />
        <span className={`room-status ${hasMyPaidBooking ? "paid" : hasMyReservation || hasMyPaymentHold ? "reserved" : room.status}`}>{statusLabel}</span>
      </div>
      <div className="room-result-body">
        <div className="room-title-row">
          <h4>Room {room.roomNumber}</h4>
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
  const roomGroups = getRoomGroups(roomList);

  return (
    <>
    <main className="rooms-page">
      <SiteHeader />
      <section className="rooms-content">
        <header className="rooms-page-heading">
          <span className="section-kicker">Tripple Blessed Hostel · Accra</span>
          <p>Browse available rooms by block and floor.</p>
        </header>
        {availabilityIsStale && (
          <p className="room-count" role="status">
            Showing recently saved availability. The server will recheck before confirming a reservation.
          </p>
        )}
        <div className="room-block-list">
          {roomGroups.map((block, blockIndex) => (
            <section className="room-block" key={block.name} aria-labelledby={`room-block-${blockIndex}`}>
              <header className="room-block-heading">
                <div>
                  <span className="section-kicker">Accommodation block</span>
                  <h2 id={`room-block-${blockIndex}`}>{block.name}</h2>
                </div>
                <span className="room-block-count">
                  {block.floors.reduce((total, floor) => total + floor.rooms.length, 0)} rooms
                </span>
              </header>
              {block.floors.map((floor, floorIndex) => (
                <section className="room-floor" key={floor.number} aria-labelledby={`room-floor-${blockIndex}-${floorIndex}`}>
                  <header className="room-floor-heading">
                    <h3 id={`room-floor-${blockIndex}-${floorIndex}`}>{getFloorLabel(floor.number)}</h3>
                    <span>{floor.rooms.length} rooms</span>
                  </header>
                  <div className="rooms-list">
                    {floor.rooms.map((room, index) => (
                      <RoomCard key={room.id} room={room} index={index} />
                    ))}
                  </div>
                </section>
              ))}
            </section>
          ))}
        </div>
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
