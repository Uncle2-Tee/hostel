import roomLayout from "./room-layout.json";

const fallbackImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";
const bedCodes = ["A", "B", "C"];

function getRoomNumbers(floor) {
  return Array.from({ length: floor.end - floor.start + 1 }, (_, index) =>
    String(floor.start + index).padStart(floor.padding ?? 0, "0")
  );
}

export const hostels = [
  {
    id: "golden-heights",
    name: "Tripple Blessed Hostel",
    location: "Accra",
    city: "Accra",
    category: "Premium",
    rating: 4.9,
    reviews: 128,
    price: roomLayout.pricePerBedGhs,
    availableBeds: 147,
    image:
      "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1400&q=85",
    amenities: ["Wi-Fi", "24/7 security", "Water heater", "Gym"],
  },
];

export const rooms = roomLayout.blocks.flatMap((block) =>
  block.floors.flatMap((floor) =>
    getRoomNumbers(floor).flatMap((roomNumber) =>
      bedCodes.map((bed) => ({
        id: `gh-${block.key}-${roomNumber}-${bed.toLowerCase()}`,
        roomId: `gh-${block.key}-room-${roomNumber}`,
        hostelId: "golden-heights",
        blockName: block.name,
        floorNumber: floor.number,
        roomNumber,
        bed,
        capacity: roomLayout.capacity,
        type: "Standard",
        status: "available",
        price: roomLayout.pricePerBedGhs,
        image: fallbackImage,
      }))
    )
  )
);
