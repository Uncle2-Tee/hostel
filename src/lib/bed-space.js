import { rooms as configuredBedSpaces } from "@/data/hostels";

export async function resolveBedSpaceId(database, requestedId) {
  const configuredBedSpace = configuredBedSpaces.find((item) => item.id === requestedId);
  if (!configuredBedSpace) return requestedId;

  const exactBedSpace = await database.bedSpace.findUnique({
    where: { id: requestedId },
    select: { id: true },
  });
  if (exactBedSpace) return exactBedSpace.id;

  const matchingBedSpace = await database.bedSpace.findFirst({
    where: {
      code: configuredBedSpace.bed,
      room: {
        is: {
          number: configuredBedSpace.roomNumber,
          floor: {
            is: {
              number: configuredBedSpace.floorNumber,
              block: { is: { name: configuredBedSpace.blockName } },
            },
          },
        },
      },
    },
    select: { id: true },
  });
  return matchingBedSpace?.id ?? requestedId;
}
