export const hostels = [
  {
    id: "golden-heights",
    name: "Golden Heights",
    location: "East Legon, Accra",
    city: "Accra",
    category: "Premium",
    rating: 4.9,
    reviews: 128,
    price: 2800,
    availableBeds: 18,
    image:
      "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=1400&q=85",
    amenities: ["Wi-Fi", "24/7 security", "Water heater", "Gym"],
  },
];

export const rooms = [
  {
    id: "gh-001",
    roomId: "gh-room-1",
    hostelId: "golden-heights",
    roomNumber: "1",
    bed: "A",
    capacity: 4,
    type: "Executive",
    status: "available",
    price: 2800,
    image:
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-005",
    roomId: "gh-room-1",
    hostelId: "golden-heights",
    roomNumber: "1",
    bed: "B",
    capacity: 4,
    type: "Executive",
    status: "available",
    price: 2800,
    image:
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-006",
    roomId: "gh-room-1",
    hostelId: "golden-heights",
    roomNumber: "1",
    bed: "C",
    capacity: 4,
    type: "Executive",
    status: "available",
    price: 2800,
    image:
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-007",
    roomId: "gh-room-1",
    hostelId: "golden-heights",
    roomNumber: "1",
    bed: "D",
    capacity: 4,
    type: "Executive",
    status: "available",
    price: 2800,
    image:
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-002",
    roomId: "gh-room-2",
    hostelId: "golden-heights",
    roomNumber: "2",
    bed: "B",
    capacity: 3,
    type: "Standard",
    status: "reserved",
    price: 2400,
    image:
      "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-008",
    roomId: "gh-room-2",
    hostelId: "golden-heights",
    roomNumber: "2",
    bed: "C",
    capacity: 3,
    type: "Standard",
    status: "available",
    price: 2400,
    image:
      "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-009",
    roomId: "gh-room-2",
    hostelId: "golden-heights",
    roomNumber: "2",
    bed: "D",
    capacity: 3,
    type: "Standard",
    status: "available",
    price: 2400,
    image:
      "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-003",
    roomId: "gh-room-3",
    hostelId: "golden-heights",
    roomNumber: "3",
    bed: "C",
    capacity: 1,
    type: "Deluxe",
    status: "available",
    price: 1900,
    image:
      "https://images.unsplash.com/photo-1560185007-c5ca9d2c014d?auto=format&fit=crop&w=1200&q=85",
  },
  {
    id: "gh-004",
    roomId: "gh-room-4",
    hostelId: "golden-heights",
    roomNumber: "4",
    bed: "D",
    capacity: 1,
    type: "Standard",
    status: "paid",
    price: 2400,
    image:
      "https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1200&q=85",
  },
  ...Array.from({ length: 16 }, (_, roomIndex) => {
    const roomNumber = String(roomIndex + 5);
    return ["A", "B", "C", "D"].map((bed, bedIndex) => ({
      id: `gh-fallback-${roomNumber}-${bed}`,
      roomId: `gh-room-${roomNumber}`,
      hostelId: "golden-heights",
      roomNumber,
      bed,
      capacity: 4,
      type: "Standard",
      status: "available",
      price: 2400,
      image:
        "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
    }));
  }).flat(),
];
