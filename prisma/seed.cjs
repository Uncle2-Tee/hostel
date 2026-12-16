const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

const roomSeed = [
  {
    bedId: "gh-001",
    roomId: "gh-room-1",
    number: "1",
    bed: "A",
    capacity: 4,
    type: "Executive",
    status: "AVAILABLE",
    price: 280000,
    image: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-005",
    roomId: "gh-room-1",
    number: "1",
    bed: "B",
    capacity: 4,
    type: "Executive",
    status: "AVAILABLE",
    price: 280000,
    image: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-006",
    roomId: "gh-room-1",
    number: "1",
    bed: "C",
    capacity: 4,
    type: "Executive",
    status: "AVAILABLE",
    price: 280000,
    image: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-007",
    roomId: "gh-room-1",
    number: "1",
    bed: "D",
    capacity: 4,
    type: "Executive",
    status: "AVAILABLE",
    price: 280000,
    image: "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-002",
    roomId: "gh-room-2",
    number: "2",
    bed: "B",
    capacity: 3,
    type: "Standard",
    status: "RESERVED",
    price: 240000,
    image: "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-008",
    roomId: "gh-room-2",
    number: "2",
    bed: "C",
    capacity: 3,
    type: "Standard",
    status: "AVAILABLE",
    price: 240000,
    image: "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-009",
    roomId: "gh-room-2",
    number: "2",
    bed: "D",
    capacity: 3,
    type: "Standard",
    status: "AVAILABLE",
    price: 240000,
    image: "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-003",
    roomId: "gh-room-3",
    number: "3",
    bed: "C",
    capacity: 1,
    type: "Deluxe",
    status: "RESERVED",
    price: 190000,
    image: "https://images.unsplash.com/photo-1560185007-c5ca9d2c014d?auto=format&fit=crop&w=1200&q=85",
  },
  {
    bedId: "gh-004",
    roomId: "gh-room-4",
    number: "4",
    bed: "D",
    capacity: 1,
    type: "Standard",
    status: "PAID",
    price: 240000,
    image: "https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=1200&q=85",
  },
];

let nextBedNumber = 10;
for (let roomNumber = 5; roomNumber <= 20; roomNumber += 1) {
  for (const bed of ["A", "B", "C", "D"]) {
    roomSeed.push({
      bedId: `gh-${String(nextBedNumber).padStart(3, "0")}`,
      roomId: `gh-room-${roomNumber}`,
      number: String(roomNumber),
      bed,
      capacity: 4,
      type: "Standard",
      status: "AVAILABLE",
      price: 240000,
      image: "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85",
    });
    nextBedNumber += 1;
  }
}

async function main() {
  const organization = await prisma.organization.upsert({
    where: { code: "GOLDEN-HEIGHTS" },
    update: {},
    create: {
      id: "gh-organization",
      name: "Golden Heights",
      code: "GOLDEN-HEIGHTS",
      status: "APPROVED",
    },
  });

  await prisma.hostel.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: "GH" } },
    update: {},
    create: {
      id: "golden-heights",
      organizationId: organization.id,
      name: "Golden Heights",
      code: "GH",
      address: "East Legon",
      city: "Accra",
      description: "Student accommodation in East Legon, Accra.",
    },
  });

  await prisma.block.upsert({
    where: { id: "gh-main-block" },
    update: {},
    create: { id: "gh-main-block", hostelId: "golden-heights", name: "Main Block" },
  });

  await prisma.floor.upsert({
    where: { id: "gh-floor-1" },
    update: {},
    create: { id: "gh-floor-1", blockId: "gh-main-block", number: 1 },
  });

  const categories = ["Executive", "Standard", "Deluxe"];
  for (const name of categories) {
    await prisma.roomCategory.upsert({
      where: { hostelId_name: { hostelId: "golden-heights", name } },
      update: {},
      create: { id: `gh-category-${name.toLowerCase()}`, hostelId: "golden-heights", name },
    });
  }

  const uniqueRooms = new Map();
  for (const room of roomSeed) {
    if (!uniqueRooms.has(room.roomId)) {
      uniqueRooms.set(room.roomId, room);
    }
  }

  const roomIdsByNumber = new Map();
  for (const room of uniqueRooms.values()) {
    const categoryId = `gh-category-${room.type.toLowerCase()}`;
    const savedRoom = await prisma.room.upsert({
      where: { floorId_number: { floorId: "gh-floor-1", number: room.number } },
      update: { capacity: room.capacity, categoryId, operationalStatus: "ACTIVE" },
      create: {
        id: room.roomId,
        floorId: "gh-floor-1",
        categoryId,
        number: room.number,
        capacity: room.capacity,
      },
      select: { id: true },
    });
    roomIdsByNumber.set(room.number, savedRoom.id);
    await prisma.roomImage.upsert({
      where: { id: `${savedRoom.id}-image` },
      update: {},
      create: { id: `${savedRoom.id}-image`, roomId: savedRoom.id, url: room.image, position: 0 },
    });
  }

  for (const room of roomSeed) {
    const roomId = roomIdsByNumber.get(room.number);
    await prisma.bedSpace.upsert({
      where: { roomId_code: { roomId, code: room.bed } },
      update: { status: room.status, pricePaisa: room.price },
      create: {
        id: room.bedId,
        roomId,
        code: room.bed,
        status: room.status,
        pricePaisa: room.price,
      },
    });
  }

  await prisma.accommodationPeriod.upsert({
    where: { id: "gh-2026-27" },
    update: {},
    create: {
      id: "gh-2026-27",
      name: "2026/27 Academic Year",
      startsAt: new Date("2026-09-01T00:00:00.000Z"),
      endsAt: new Date("2027-08-31T23:59:59.999Z"),
      status: "ACTIVE",
    },
  });
}

main()
  .catch((error) => {
    console.error("HostelSync seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
