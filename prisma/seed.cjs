const { Prisma, PrismaClient } = require("@prisma/client");
const roomLayout = require("../src/data/room-layout.json");

const databaseUrl = new URL(process.env.DATABASE_URL);
if (!databaseUrl.searchParams.has("connection_limit")) {
  const defaultConnectionLimit =
    databaseUrl.searchParams.get("pgbouncer") === "true" ? "1" : "5";
  databaseUrl.searchParams.set("connection_limit", defaultConnectionLimit);
}
if (!databaseUrl.searchParams.has("pool_timeout")) {
  databaseUrl.searchParams.set("pool_timeout", "30");
}
if (!databaseUrl.searchParams.has("connect_timeout")) {
  databaseUrl.searchParams.set("connect_timeout", "15");
}

const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl.toString() } },
});
const roomImage =
  "https://images.unsplash.com/photo-1598928506311-c55ded91a20c?auto=format&fit=crop&w=1200&q=85";
const bedCodes = ["A", "B", "C"];
const blockIdsByKey = { a: "gh-main-block", b: "gh-block-b" };
const blockIds = Object.values(blockIdsByKey);

function getRoomNumbers(floor) {
  return Array.from({ length: floor.end - floor.start + 1 }, (_, index) =>
    String(floor.start + index).padStart(floor.padding ?? 0, "0")
  );
}

const roomSeed = roomLayout.blocks.flatMap((block) =>
  block.floors.flatMap((floor) =>
    getRoomNumbers(floor).map((number) => ({
      id: `gh-${block.key}-room-${number}`,
      blockKey: block.key,
      blockId: blockIdsByKey[block.key],
      floorNumber: floor.number,
      floorId: `gh-floor-${block.key}-${floor.number}`,
      number,
      capacity: roomLayout.capacity,
      image: roomImage,
      bedSpaces: bedCodes.map((code) => ({
        id: `gh-${block.key}-${number}-${code.toLowerCase()}`,
        code,
        status: "AVAILABLE",
        pricePaisa: Math.round(roomLayout.pricePerBedGhs * 100),
      })),
    }))
  )
);

function getDesiredRoom(block, room) {
  if (
    block.key === "a" &&
    room.floor.number === 1 &&
    /^\d+$/.test(room.number)
  ) {
    const legacyNumber = Number(room.number);
    if (legacyNumber >= 1 && legacyNumber <= 11) {
      return { floorNumber: 0, number: String(legacyNumber).padStart(2, "0") };
    }
    if (legacyNumber >= 12 && legacyNumber <= 20) {
      return { floorNumber: 1, number: String(100 + legacyNumber - 11) };
    }
  }

  const floor = block.floors.find(
    (candidate) =>
      candidate.number === room.floor.number &&
      getRoomNumbers(candidate).includes(room.number)
  );
  if (!floor) {
    throw new Error(
      `Room ${room.number} in ${block.name} is outside the configured room layout. Review it before reseeding.`
    );
  }
  return { floorNumber: floor.number, number: room.number };
}

async function syncRoomInventory(transaction, hostelId, standardCategoryId) {
  const blockA = await transaction.block.upsert({
    where: { id: blockIdsByKey.a },
    update: { name: "Block A" },
    create: { id: blockIdsByKey.a, hostelId, name: "Block A" },
  });
  const blockB = await transaction.block.upsert({
    where: { id: blockIdsByKey.b },
    update: { name: "Block B" },
    create: { id: blockIdsByKey.b, hostelId, name: "Block B" },
  });
  if (blockA.hostelId !== hostelId || blockB.hostelId !== hostelId) {
    throw new Error("The configured room blocks belong to a different hostel.");
  }

  const floorsByBlockAndNumber = new Map();
  for (const block of roomLayout.blocks) {
    const blockId = blockIdsByKey[block.key];
    for (const floor of block.floors) {
      const savedFloor = await transaction.floor.upsert({
        where: { blockId_number: { blockId, number: floor.number } },
        update: {},
        create: {
          id: `gh-floor-${block.key}-${floor.number}`,
          blockId,
          number: floor.number,
        },
        select: { id: true },
      });
      floorsByBlockAndNumber.set(`${block.key}:${floor.number}`, savedFloor.id);
    }
  }

  const blocksById = new Map([
    [blockA.id, roomLayout.blocks.find((block) => block.key === "a")],
    [blockB.id, roomLayout.blocks.find((block) => block.key === "b")],
  ]);
  const existingRooms = await transaction.room.findMany({
    where: { floor: { blockId: { in: blockIds } } },
    select: {
      id: true,
      number: true,
      capacity: true,
      floor: { select: { blockId: true, number: true } },
      bedSpaces: {
        select: {
          id: true,
          code: true,
          status: true,
          pricePaisa: true,
          _count: { select: { bookings: true, allocations: true } },
        },
      },
      images: { select: { id: true }, take: 1 },
    },
  });

  const existingByBlockAndNumber = new Map();
  const roomUpdates = [];
  const bedSpaceIdsToRemove = [];
  const bedSpacesToCreate = [];
  const roomImagesToCreate = [];
  for (const room of existingRooms) {
    const block = blocksById.get(room.floor.blockId);
    if (!block) throw new Error("A configured block has an unsupported identifier.");
    const desiredRoom = getDesiredRoom(block, room);
    const targetKey = `${block.key}:${desiredRoom.number}`;
    if (existingByBlockAndNumber.has(targetKey)) {
      throw new Error(
        `More than one existing room maps to ${block.name} room ${desiredRoom.number}. Review the duplicate before reseeding.`
      );
    }
    const floorId = floorsByBlockAndNumber.get(`${block.key}:${desiredRoom.floorNumber}`);
    roomUpdates.push({
      id: room.id,
      number: desiredRoom.number,
      floorId,
    });

    let remainingBedSpaces = room.bedSpaces;
    if (remainingBedSpaces.length > roomLayout.capacity) {
      const excessCount = remainingBedSpaces.length - roomLayout.capacity;
      const removable = remainingBedSpaces
        .filter(
          (bedSpace) =>
            bedSpace.status === "AVAILABLE" &&
            bedSpace._count.bookings === 0 &&
            bedSpace._count.allocations === 0
        )
        .sort((left, right) => right.code.localeCompare(left.code));
      if (removable.length < excessCount) {
        throw new Error(
          `Room ${room.number} has more than three bed spaces, and not enough unreferenced available beds can be removed safely.`
        );
      }
      const removedIds = removable.slice(0, excessCount).map((bedSpace) => bedSpace.id);
      bedSpaceIdsToRemove.push(...removedIds);
      remainingBedSpaces = remainingBedSpaces.filter(
        (bedSpace) => !removedIds.includes(bedSpace.id)
      );
    }

    if (remainingBedSpaces.length < roomLayout.capacity) {
      const existingCodes = new Set(remainingBedSpaces.map((bedSpace) => bedSpace.code));
      const pricePaisa =
        remainingBedSpaces[0]?.pricePaisa ?? Math.round(roomLayout.pricePerBedGhs * 100);
      const missingCodes = bedCodes
        .filter((code) => !existingCodes.has(code))
        .slice(0, roomLayout.capacity - remainingBedSpaces.length);
      bedSpacesToCreate.push(
        ...missingCodes.map((code) => ({
          roomId: room.id,
          code,
          status: "AVAILABLE",
          pricePaisa,
        }))
      );
    }

    if (room.images.length === 0) {
      roomImagesToCreate.push({
        id: `${room.id}-image`,
        roomId: room.id,
        url: roomImage,
        position: 0,
      });
    }
    existingByBlockAndNumber.set(targetKey, room);
  }

  const missingRooms = roomSeed.filter(
    (room) => !existingByBlockAndNumber.has(`${room.blockKey}:${room.number}`)
  );
  if (roomUpdates.length > 0) {
    const numberCases = Prisma.join(
      roomUpdates.map(({ id, number }) => Prisma.sql`WHEN ${id} THEN ${number}`),
      " "
    );
    const floorCases = Prisma.join(
      roomUpdates.map(({ id, floorId }) => Prisma.sql`WHEN ${id} THEN ${floorId}`),
      " "
    );
    const roomIds = Prisma.join(roomUpdates.map(({ id }) => Prisma.sql`${id}`));
    await transaction.$executeRaw(Prisma.sql`
      UPDATE "Room"
      SET "number" = CASE "id" ${numberCases} ELSE "number" END,
          "floorId" = CASE "id" ${floorCases} ELSE "floorId" END,
          "capacity" = ${roomLayout.capacity}
      WHERE "id" IN (${roomIds})
    `);
  }
  if (bedSpaceIdsToRemove.length > 0) {
    await transaction.bedSpace.deleteMany({ where: { id: { in: bedSpaceIdsToRemove } } });
  }

  if (missingRooms.length > 0) {
    await transaction.room.createMany({
      data: missingRooms.map((room) => ({
        id: room.id,
        floorId: floorsByBlockAndNumber.get(`${room.blockKey}:${room.floorNumber}`),
        categoryId: standardCategoryId,
        number: room.number,
        capacity: room.capacity,
      })),
    });
    roomImagesToCreate.push(
      ...missingRooms.map((room) => ({
        id: `${room.id}-image`,
        roomId: room.id,
        url: room.image,
        position: 0,
      }))
    );
    bedSpacesToCreate.push(
      ...missingRooms.flatMap((room) =>
        room.bedSpaces.map((bedSpace) => ({
          ...bedSpace,
          roomId: room.id,
        }))
      )
    );
  }
  if (roomImagesToCreate.length > 0) {
    await transaction.roomImage.createMany({ data: roomImagesToCreate });
  }
  if (bedSpacesToCreate.length > 0) {
    await transaction.bedSpace.createMany({ data: bedSpacesToCreate });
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

  const hostel = await prisma.hostel.upsert({
    where: { organizationId_code: { organizationId: organization.id, code: "GH" } },
    update: {},
    create: {
      id: "golden-heights",
      organizationId: organization.id,
      name: "Golden Heights",
      code: "GH",
      address: "Accra",
      city: "Accra",
      description: "Student accommodation in Accra.",
    },
  });

  const standardCategory = await prisma.roomCategory.upsert({
    where: { hostelId_name: { hostelId: hostel.id, name: "Standard" } },
    update: {},
    create: {
      id: "gh-category-standard",
      hostelId: hostel.id,
      name: "Standard",
    },
  });

  await prisma.$transaction(
    (transaction) => syncRoomInventory(transaction, hostel.id, standardCategory.id),
    { maxWait: 30000, timeout: 120000 }
  );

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
    console.error("Tripple Blessed Hostel seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
