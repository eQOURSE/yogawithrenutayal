import { IstCalendar, IstDay } from './ist-calendar';

const cal = new IstCalendar();
const at = (iso: string): Date => new Date(iso);
const day = (value: string): IstDay => cal.parseIstDay(value);

describe('IstCalendar (foundation for FR-013, FR-021, FR-085, FR-086)', () => {
  describe('istDayOf', () => {
    it.each([
      ['2026-12-09T18:29:59.999Z', '2026-12-09'],
      ['2026-12-09T18:30:00.000Z', '2026-12-10'],
      ['2026-12-10T00:00:00.000Z', '2026-12-10'],
      ['2026-01-31T18:30:00.000Z', '2026-02-01'],
      ['2026-12-31T18:29:59.999Z', '2026-12-31'],
      ['2026-12-31T18:30:00.000Z', '2027-01-01'],
      ['2028-02-28T18:30:00.000Z', '2028-02-29'],
    ])('%s is IST day %s', (instant, expected) => {
      expect(cal.istDayOf(at(instant))).toBe(expected);
    });
  });

  describe('startOfIstDay', () => {
    it('is 18:30Z on the previous UTC date', () => {
      expect(cal.startOfIstDay(day('2026-12-10')).toISOString()).toBe('2026-12-09T18:30:00.000Z');
      expect(cal.startOfIstDay(day('2027-01-01')).toISOString()).toBe('2026-12-31T18:30:00.000Z');
    });

    it('round-trips with istDayOf', () => {
      const d = day('2026-03-01');
      expect(cal.istDayOf(cal.startOfIstDay(d))).toBe('2026-03-01');
    });
  });

  describe('nextIstMidnight', () => {
    it('returns the coming 00:00 IST', () => {
      expect(cal.nextIstMidnight(at('2026-12-09T18:29:59.999Z')).toISOString()).toBe(
        '2026-12-09T18:30:00.000Z',
      );
      expect(cal.nextIstMidnight(at('2026-12-10T06:00:00.000Z')).toISOString()).toBe(
        '2026-12-10T18:30:00.000Z',
      );
    });

    it('returns the following midnight when called exactly at midnight', () => {
      expect(cal.nextIstMidnight(at('2026-12-09T18:30:00.000Z')).toISOString()).toBe(
        '2026-12-10T18:30:00.000Z',
      );
    });
  });

  describe('atIstTime', () => {
    it('converts 6:00 AM IST (FR-085 premiere reminder)', () => {
      expect(cal.atIstTime(day('2026-12-10'), 6, 0).toISOString()).toBe('2026-12-10T00:30:00.000Z');
    });

    it('converts 6:00 PM IST (FR-086 evening reminder)', () => {
      expect(cal.atIstTime(day('2026-12-10'), 18, 0).toISOString()).toBe('2026-12-10T12:30:00.000Z');
    });

    it('converts 00:00 IST to the start of the day', () => {
      expect(cal.atIstTime(day('2026-12-10'), 0, 0)).toEqual(cal.startOfIstDay(day('2026-12-10')));
    });

    it.each([
      [24, 0],
      [-1, 0],
      [6, 60],
      [6.5, 0],
    ])('rejects hour %d minute %d', (hour, minute) => {
      expect(() => cal.atIstTime(day('2026-12-10'), hour, minute)).toThrow(RangeError);
    });
  });

  describe('addIstDays', () => {
    it.each([
      ['2026-12-31', 1, '2027-01-01'],
      ['2027-03-01', -1, '2027-02-28'],
      ['2028-02-28', 1, '2028-02-29'],
      ['2026-12-10', 30, '2027-01-09'],
      ['2026-12-10', 0, '2026-12-10'],
    ])('%s + %d = %s', (start, n, expected) => {
      expect(cal.addIstDays(day(start), n)).toBe(expected);
    });

    it('rejects fractional day counts', () => {
      expect(() => cal.addIstDays(day('2026-12-10'), 0.5)).toThrow(RangeError);
    });
  });

  describe('parseIstDay', () => {
    it.each(['2026-02-30', '2026-13-01', '2026-1-01', '26-01-01', '2026-01-01T00:00', ''])(
      'rejects %p',
      (value) => {
        expect(() => cal.parseIstDay(value)).toThrow(RangeError);
      },
    );

    it('accepts a valid calendar date', () => {
      expect(cal.parseIstDay('2028-02-29')).toBe('2028-02-29');
    });
  });
});
