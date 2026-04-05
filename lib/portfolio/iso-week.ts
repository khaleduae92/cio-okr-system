/** ISO 8601 week (local calendar). Monday week start. */

export type ISOWeek = { weekYear: number; week: number };

export function toISOWeekCalendar(d: Date): ISOWeek {
  const copy = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = copy.getDay() || 7;
  copy.setDate(copy.getDate() + 4 - day);
  const weekYear = copy.getFullYear();
  const jan4 = new Date(weekYear, 0, 4);
  const j4d = jan4.getDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setDate(jan4.getDate() - (j4d - 1));
  const diffDays = Math.round((copy.getTime() - week1Monday.getTime()) / 86_400_000);
  const week = Math.floor(diffDays / 7) + 1;
  return { weekYear, week };
}

/** Local midnight Monday of ISO week `week` in ISO week-year `weekYear`. */
export function isoWeekMonday(weekYear: number, week: number): Date {
  const jan4 = new Date(weekYear, 0, 4);
  const d = jan4.getDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setDate(jan4.getDate() - (d - 1));
  const out = new Date(week1Monday);
  out.setDate(week1Monday.getDate() + (week - 1) * 7);
  out.setHours(0, 0, 0, 0);
  return out;
}

/** Instant at start of day after this ISO week (exclusive upper bound for "as of week end"). */
export function isoWeekEndExclusive(weekYear: number, week: number): Date {
  const m = isoWeekMonday(weekYear, week);
  const e = new Date(m);
  e.setDate(m.getDate() + 7);
  e.setHours(0, 0, 0, 0);
  return e;
}

export function isoWeeksInYear(weekYear: number): number {
  const dec28 = new Date(weekYear, 11, 28);
  return toISOWeekCalendar(dec28).week;
}

export function addISOWeeks(wy: number, w: number, deltaWeeks: number): ISOWeek {
  const mon = isoWeekMonday(wy, w);
  mon.setDate(mon.getDate() + deltaWeeks * 7);
  return toISOWeekCalendar(mon);
}

export function subtractOneCalendarMonth(monday: Date): Date {
  const d = new Date(monday);
  d.setMonth(d.getMonth() - 1);
  return d;
}
