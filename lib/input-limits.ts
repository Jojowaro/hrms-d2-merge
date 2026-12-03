// Shared input limits for D3 forms that do not have their own *_LIMITS set.
// The database carries the same limits as CHECK constraints (see the
// d3_input_limits migration), so a request that skips the page is refused too.

// Search boxes and filters: they never reach the database, but an unbounded
// string still costs filtering time on every keystroke.
export const SEARCH_MAX_LENGTH = 100;

// Earliest date any D3 form or filter accepts.
export const EARLIEST_DATE = "2000-01-01";

export const ATTENDANCE_LIMITS = {
  correctionReasonMin: 10,
  correctionReasonMax: 1000,
  // d3_attendances.notes (overtime or incentive note sent with a correction).
  noteMax: 500,
  closingReasonMax: 500,
} as const;

// A new employee may be registered up to three months before the start date.
export const JOIN_DATE_MAX_DAYS_AHEAD = 90;

// Today in the user's local calendar as YYYY-MM-DD, for date input min/max.
export function localIsoDate(date = new Date()) {
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

export function shiftLocalIsoDate(days: number, from = new Date()) {
  const next = new Date(from);
  next.setDate(next.getDate() + days);
  return localIsoDate(next);
}

// Last day of the current month, for period pickers that may cover the
// running month.
export function endOfMonthIsoDate(from = new Date()) {
  return localIsoDate(new Date(from.getFullYear(), from.getMonth() + 1, 0));
}

export function isIsoDateWithin(value: string, min: string, max: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= min && value <= max;
}
