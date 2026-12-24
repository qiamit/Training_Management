type DateInput = string | number | Date | null | undefined;

function format(
  value: DateInput,
  options: Intl.DateTimeFormatOptions,
  fallback: string,
) {
  if (value === null || value === undefined || value === "") return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? fallback
    : date.toLocaleString("en-IN", options);
}

/** One date style across the app: "28 Dec 2026". */
export function formatDate(value: DateInput, fallback = "—") {
  return format(
    value,
    { day: "numeric", month: "short", year: "numeric" },
    fallback,
  );
}

/** "28 Dec 2026, 2:22 pm"; a date without a time stays "28 Dec 2026". */
export function formatDateTime(value: DateInput, fallback = "—") {
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return formatDate(value, fallback);
  }
  return format(
    value,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    },
    fallback,
  );
}

/** "2:22 pm" */
export function formatTime(value: DateInput, fallback = "—") {
  return format(value, { hour: "numeric", minute: "2-digit" }, fallback);
}

/** Today where the person is, as date fields hold it: "2026-12-28". */
export function todayIso(): string {
  return new Date().toLocaleDateString("en-CA");
}
