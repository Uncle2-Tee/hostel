function getInitial(name, fromEnd = false) {
  if (typeof name !== "string") return "";

  const nameParts = name.trim().split(/\s+/);
  const namePart = fromEnd ? nameParts[nameParts.length - 1] : nameParts[0];
  return (
    namePart
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .match(/[A-Z]/i)?.[0]
      ?.toUpperCase() ?? ""
  );
}

export async function createBookingReference(transaction, firstName, lastName) {
  const initials = `${getInitial(firstName)}${getInitial(lastName, true)}`;
  if (initials.length !== 2) {
    throw new Error("A student's first and last name are required for a booking reference.");
  }

  const [row] = await transaction.$queryRaw`
    SELECT nextval('"BookingReferenceSequence"') AS "value"
  `;
  const sequence = Number(row?.value);
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 999999) {
    throw new Error("The booking reference sequence is outside the supported range.");
  }

  return `${initials}${String(sequence).padStart(6, "0")}`;
}
