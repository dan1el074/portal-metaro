import {
  bookingError,
  isBrazilianNationalHoliday,
  localDate,
  scheduleDate,
  weekPosition,
  weekStart,
  withinBusinessHours,
  scheduleWorkingHours,
} from './schedule-utils';
describe('Schedule dates and conflicts', () => {
  it('initializes visual working hours inside the configured service period', () => {
    expect(scheduleWorkingHours({ openingTime: '06:00', closingTime: '22:00', version: 0 })).toEqual({
      workStartTime: '07:30',
      workEndTime: '18:00',
    });
    expect(scheduleWorkingHours({ openingTime: '09:00', closingTime: '17:00', version: 0 })).toEqual({
      workStartTime: '09:00',
      workEndTime: '17:00',
    });
    expect(scheduleWorkingHours({ openingTime: '19:00', closingTime: '22:00', version: 0 })).toEqual({
      workStartTime: '19:00',
      workEndTime: '22:00',
    });
  });
  it('enforces shared opening hours with inclusive limits and rejects cross-day intervals', () => {
    expect(withinBusinessHours('2026-12-25T06:00:00', '2026-12-25T22:00:00')).toBeTrue();
    expect(withinBusinessHours('2026-12-25T05:59:59', '2026-12-25T07:00:00')).toBeFalse();
    expect(withinBusinessHours('2026-12-25T21:00:00', '2026-12-25T22:00:01')).toBeFalse();
    expect(withinBusinessHours('2026-12-25T21:00:00', '2026-12-26T06:30:00')).toBeFalse();
    expect(
      withinBusinessHours('2026-12-25T07:15:00', '2026-12-25T20:30:00', {
        openingTime: '07:15',
        closingTime: '20:30',
        version: 1,
      }),
    ).toBeTrue();
    expect(
      bookingError(
        { id: null, title: 'Dia todo', resourceId: 1, start: '2026-12-25', end: '2026-12-26', allDay: true },
        [],
      ),
    ).toBe('');
  });
  it('identifies national holidays and recalculates Good Friday for each year', () => {
    for (const value of [
      '2026-01-01',
      '2026-04-03',
      '2026-04-21',
      '2026-05-01',
      '2026-09-07',
      '2026-10-12',
      '2026-11-02',
      '2026-11-15',
      '2026-11-20',
      '2026-12-25',
      '2025-04-18',
      '2027-03-26',
    ]) {
      expect(isBrazilianNationalHoliday(scheduleDate(value)))
        .withContext(value)
        .toBeTrue();
    }
    for (const value of ['2026-02-17', '2026-06-04', '2026-07-09', '2026-12-24', '2027-04-03', '2023-11-20']) {
      expect(isBrazilianNationalHoliday(scheduleDate(value)))
        .withContext(value)
        .toBeFalse();
    }
  });
  it('treats date-only strings as local midnight and starts weeks on Sunday across years', () => {
    expect(scheduleDate('2026-12-22').getHours()).toBe(0);
    expect(localDate(weekStart(new Date(2027, 0, 1)))).toBe('2026-12-27');
    expect(localDate(weekStart(new Date(2027, 0, 3)))).toBe('2027-01-03');
    expect(weekPosition('2026-12-27', new Date(2026, 11, 27))).toBe(0);
    expect(weekPosition('2027-01-03', new Date(2026, 11, 27))).toBe(100);
  });
  it('allows adjacent events while rejecting same-resource overlaps', () => {
    const first = {
      id: 1,
      title: 'Teste',
      resourceId: 11,
      start: '2026-12-22T08:00',
      end: '2026-12-22T09:00',
      allDay: false,
    };
    expect(bookingError({ ...first, id: 2, start: '2026-12-22T09:00', end: '2026-12-22T10:00' }, [first])).toBe('');
    expect(bookingError({ ...first, id: 2, start: '2026-12-22T08:30' }, [first])).toContain('já possui');
    expect(bookingError({ ...first, id: 2, resourceId: 12 }, [first])).toBe('');
  });
});
