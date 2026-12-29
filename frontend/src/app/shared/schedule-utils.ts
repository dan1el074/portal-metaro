import { DEFAULT_SCHEDULE_SETTINGS, ScheduleBooking, ScheduleSettings } from '../interface/schedule.interface';

export function bookingTooltip(booking: Pick<ScheduleBooking, 'title' | 'description'>): string {
  const description = booking.description?.trim();
  return description ? `${booking.title}\n\n${description}` : booking.title;
}

export function bookingKey(booking: Pick<ScheduleBooking, 'id' | 'occurrenceIndex'>): string {
  return booking.occurrenceIndex ? `${booking.id}:${booking.occurrenceIndex}` : String(booking.id);
}

export function scheduleDate(value: string): Date {
  return new Date(value.length === 10 ? value + 'T00:00:00' : value);
}

export function localDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export function weekStart(date: Date): Date {
  const result = addDays(date, -date.getDay());
  result.setHours(0, 0, 0, 0);
  return result;
}

const nationalHolidaysByYear = new Map<number, Set<number>>();

/** Brazilian national holidays, including Good Friday; optional and local observances are excluded. */
export function isBrazilianNationalHoliday(date: Date): boolean {
  const year = date.getFullYear();
  let holidays = nationalHolidaysByYear.get(year);
  if (!holidays) {
    holidays = new Set([101, 421, 501, 907, 1012, 1102, 1115, 1225]);
    if (year >= 2024) holidays.add(1120);

    // Gregorian Easter (Meeus/Jones/Butcher), with Good Friday two days earlier.
    const goldenNumber = year % 19;
    const century = Math.floor(year / 100);
    const yearInCentury = year % 100;
    const leapCenturies = Math.floor(century / 4);
    const centuryRemainder = century % 4;
    const correction = Math.floor((century + 8) / 25);
    const lunarCorrection = Math.floor((century - correction + 1) / 3);
    const epact = (19 * goldenNumber + century - leapCenturies - lunarCorrection + 15) % 30;
    const leapYears = Math.floor(yearInCentury / 4);
    const yearRemainder = yearInCentury % 4;
    const weekdayCorrection = (32 + 2 * centuryRemainder + 2 * leapYears - epact - yearRemainder) % 7;
    const adjustment = Math.floor((goldenNumber + 11 * epact + 22 * weekdayCorrection) / 451);
    const easter = epact + weekdayCorrection - 7 * adjustment + 114;
    const goodFriday = new Date(year, Math.floor(easter / 31) - 1, (easter % 31) - 1);
    holidays.add((goodFriday.getMonth() + 1) * 100 + goodFriday.getDate());
    nationalHolidaysByYear.set(year, holidays);
  }
  return holidays.has((date.getMonth() + 1) * 100 + date.getDate());
}

export function scheduleWorkingHours(settings: ScheduleSettings): { workStartTime: string; workEndTime: string } {
  const opening = settings.openingTime.slice(0, 5),
    closing = settings.closingTime.slice(0, 5);
  const start = (settings.workStartTime ?? '07:30').slice(0, 5);
  const end = (settings.workEndTime ?? '18:00').slice(0, 5);
  const begins = start < opening ? opening : start,
    ends = end > closing ? closing : end;
  return begins < ends
    ? { workStartTime: begins, workEndTime: ends }
    : { workStartTime: opening, workEndTime: closing };
}

export function withinBusinessHours(
  start: string,
  end: string,
  settings: ScheduleSettings = DEFAULT_SCHEDULE_SETTINGS,
): boolean {
  const begins = scheduleDate(start),
    ends = scheduleDate(end);
  if (
    !Number.isFinite(begins.getTime()) ||
    !Number.isFinite(ends.getTime()) ||
    ends <= begins ||
    localDate(begins) !== localDate(ends)
  )
    return false;
  const time = (date: Date) =>
    date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds() + date.getMilliseconds() / 1000;
  const boundary = (value: string) => Number(value.slice(0, 2)) * 3600 + Number(value.slice(3, 5)) * 60;
  return time(begins) >= boundary(settings.openingTime) && time(ends) <= boundary(settings.closingTime);
}

export function bookingError(
  booking: ScheduleBooking,
  bookings: ScheduleBooking[],
  settings: ScheduleSettings = DEFAULT_SCHEDULE_SETTINGS,
): string {
  const start = scheduleDate(booking.start).getTime();
  const end = scheduleDate(booking.end).getTime();
  if (!booking.title.trim() || !booking.resourceId) return 'Informe o título e o recurso da reserva.';
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start)
    return 'O término deve ser posterior ao início.';
  if (!booking.allDay && !withinBusinessHours(booking.start, booking.end, settings)) {
    return `As reservas devem respeitar o horário de atendimento: ${settings.openingTime.slice(0, 5)} às ${settings.closingTime.slice(0, 5)}.`;
  }
  if (
    bookings.some(
      other =>
        other.id !== booking.id &&
        other.resourceId === booking.resourceId &&
        start < scheduleDate(other.end).getTime() &&
        end > scheduleDate(other.start).getTime(),
    )
  ) {
    return 'Este recurso já possui uma reserva nesse período.';
  }
  return '';
}

/** Calendar-day coordinates keep the headers aligned even across daylight-saving changes. */
export function weekPosition(value: string | Date, start: Date): number {
  const date = typeof value === 'string' ? scheduleDate(value) : value;
  const day =
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) /
    86400000;
  return ((day + (date.getHours() * 60 + date.getMinutes()) / 1440) / 7) * 100;
}
export const SCHEDULE_ASSET_COLORS = [
  '#7953bd',
  '#d97706',
  '#059669',
  '#dc2626',
  '#db2777',
  '#0891b2',
  '#4f46e5',
  '#65a30d',
];

export function suggestedAssetColor(groups: { kind: string; color?: string }[]): string {
  const assets = groups.filter(group => group.kind === 'ASSET');
  return (
    SCHEDULE_ASSET_COLORS.find(color => !assets.some(group => group.color === color)) ??
    SCHEDULE_ASSET_COLORS[assets.length % SCHEDULE_ASSET_COLORS.length]
  );
}
