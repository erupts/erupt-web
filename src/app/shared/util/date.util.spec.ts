import {formatDate} from '@angular/common';
import {localDateTime, parseDate, quickDateRanges, toDate, WEEK_DATE_FNS, WEEK_DATE_PIPE} from './date.util';
import {deepClone} from './erupt.util';

describe('date.util', () => {
    it('toDate reads ISO text, a space separated date-time, millis and Date, null otherwise', () => {
        expect(localDateTime(toDate('2024-03-05T08:09:10'))).toBe('2024-03-05T08:09:10');
        expect(localDateTime(toDate('2024-03-05 08:09:10'))).toBe('2024-03-05T08:09:10');
        expect(localDateTime(toDate('2024-03-05'))).toBe('2024-03-05T00:00:00');
        const d = new Date(2024, 2, 5);
        expect(toDate(d)).toBe(d);
        expect(toDate(d.getTime()).getTime()).toBe(d.getTime());
        expect(toDate('')).toBeNull();
        expect(toDate(null)).toBeNull();
        expect(toDate('not a date')).toBeNull();
    });

    it('parseDate takes the first pattern matching the whole text', () => {
        const patterns = ['yyyy-MM-dd HH:mm:ss', 'yyyy-MM-dd', 'yyyyMMdd', 'HH:mm'];
        expect(localDateTime(parseDate('2024-03-05 08:09:10', patterns))).toBe('2024-03-05T08:09:10');
        expect(localDateTime(parseDate('20240305', patterns))).toBe('2024-03-05T00:00:00');
        expect(parseDate('2024-03-05 08:09', patterns)).toBeNull();
        expect(parseDate('2024-13-05', patterns)).toBeNull();
    });

    it('a week written by the DatePipe reads back as the same week, across year ends too', () => {
        for (const day of ['2026-11-02', '2026-11-08', '2025-12-29', '2026-01-01', '2026-12-31', '2027-01-01']) {
            const text = formatDate(new Date(day + 'T12:00:00'), WEEK_DATE_PIPE, 'en-US');
            const back = parseDate(text, WEEK_DATE_FNS);
            expect(formatDate(back, WEEK_DATE_PIPE, 'en-US')).toBe(text);
        }
        expect(formatDate(new Date('2025-12-29T12:00:00'), WEEK_DATE_PIPE, 'en-US')).toBe('2026-01');
        expect(formatDate(new Date('2026-11-02T12:00:00'), WEEK_DATE_PIPE, 'en-US')).toBe('2026-45');
    });

    it('quickDateRanges spans whole days', () => {
        const ranges = Object.values(quickDateRanges(k => k));
        expect(ranges.length).toBe(6);
        for (const [from, to] of ranges) {
            expect(from).toMatch(/T00:00:00$/);
            expect(to).toMatch(/T23:59:59$/);
            expect(from <= to).toBe(true);
        }
    });
});

describe('deepClone', () => {
    class Box {
        constructor(public v: any) {}
        get double() { return this.v * 2; }
    }

    it('copies nested data, keeps prototypes, functions and shared references', () => {
        const fn = () => 1;
        const shared = {a: 1};
        const src: any = {box: new Box(2), date: new Date(0), map: new Map([['k', {x: 1}]]), list: [shared, shared], fn};
        src.self = src;
        const copy = deepClone(src);
        expect(copy).not.toBe(src);
        expect(copy.box).toBeInstanceOf(Box);
        expect(copy.box.double).toBe(4);
        expect(copy.date).not.toBe(src.date);
        expect(copy.date.getTime()).toBe(0);
        expect(copy.map.get('k')).toEqual({x: 1});
        expect(copy.map.get('k')).not.toBe(src.map.get('k'));
        expect(copy.list[0]).toBe(copy.list[1]);
        expect(copy.list[0]).not.toBe(shared);
        expect(copy.fn).toBe(fn);
        expect(copy.self).toBe(copy);
    });
});
