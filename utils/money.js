export function hasAtMostTwoDecimalPlaces(value) {
  return typeof value === "number" &&
    Number.isFinite(value) &&
    Number(value.toFixed(2)) === value;
}
