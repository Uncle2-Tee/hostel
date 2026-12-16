export function compareRoomNumbers(left, right) {
  const leftValue = String(left ?? "").trim();
  const rightValue = String(right ?? "").trim();
  const leftParts = leftValue.match(/\d+|\D+/g) ?? [];
  const rightParts = rightValue.match(/\d+|\D+/g) ?? [];

  for (let index = 0; index < Math.max(leftParts.length, rightParts.length); index += 1) {
    const leftPart = leftParts[index] ?? "";
    const rightPart = rightParts[index] ?? "";

    if (/^\d+$/.test(leftPart) && /^\d+$/.test(rightPart)) {
      const difference = Number(leftPart) - Number(rightPart);
      if (difference !== 0) return difference;
      continue;
    }

    const difference = leftPart.localeCompare(rightPart, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (difference !== 0) return difference;
  }

  return leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: "base" });
}

