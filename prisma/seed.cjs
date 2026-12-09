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
    status: "AVAILABLE",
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

  for (const room of roomSeed) {
    const categoryId = `gh-category-${room.type.toLowerCase()}`;
    await prisma.room.upsert({
      where: { id: room.roomId },
      update: { capacity: room.capacity },
      create: {
        id: room.roomId,
        floorId: "gh-floor-1",
        categoryId,
        number: room.number,
        capacity: room.capacity,
      },
    });

    await prisma.roomImage.upsert({
      where: { id: `${room.roomId}-image` },
      update: {},
      create: { id: `${room.roomId}-image`, roomId: room.roomId, url: room.image, position: 0 },
    });

    await prisma.bedSpace.upsert({
      where: { id: room.bedId },
      update: {},
      create: {
        id: room.bedId,
        roomId: room.roomId,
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
